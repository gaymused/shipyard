import json
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import hashlib
import psycopg
from psycopg.types.json import Jsonb
from dotenv import dotenv_values


def run_checks(database):
    password = dotenv_values('.qualification/phase6-db.env')['POSTGRES_PASSWORD']
    def connect():
        return psycopg.connect(host='127.0.0.1',port=55432,dbname=database,user='shipyard',password=password,sslmode='disable',connect_timeout=10)
    def sql(query,args=(),role='service_role'):
        with connect() as conn:
            conn.execute('set role '+role)
            result = conn.execute(query,args)
            return result.fetchall() if result.description else []
    def reject(query,args=(),role='service_role'):
        try: sql(query,args,role)
        except psycopg.Error: return
        raise AssertionError('Expected rejection')
    owner, editor, viewer, stranger = ['0x'+c*40 for c in ['a','b','c','d']]
    workspace = sql("select id from public.workspaces where name='Release qualification'")[0][0]
    # The preceding workspace checks deliberately revoke the editor. Restore it
    # only for this independent local fixture; no hosted record is modified.
    sql('select public.change_workspace_member(%s,%s,%s,%s)',(workspace,owner,editor,'editor'))
    manage = 'select public.manage_workspace_webhook('+','.join(['%s']*8)+')'
    create = (workspace,owner,'create',None,'Fixture receiver','https://receiver.example/webhook','v1.'+'x'*60,
        ['release.published','transaction.finalized','transaction.failed','transaction.cancelled'])
    for actor in [viewer,stranger]: reject(manage,(workspace,actor,*create[2:]))
    hook = sql(manage,create)[0][0]
    assert 'encrypted_secret' not in json.dumps(sql('select public.read_workspace_webhooks(%s,%s)',(workspace,viewer))[0][0])
    reject('select public.read_workspace_webhooks(%s,%s)',(workspace,stranger))
    passed = ['Owner/editor management and private member read omit signing secrets; outsiders/viewers cannot mutate']
    enqueue = 'select public.enqueue_workspace_webhook(%s,%s,%s,%s)'
    for _ in range(3): sql(enqueue,(workspace,'fixture:one','release.published',Jsonb({'releaseId':'fixture'})))
    assert sql('select count(*) from public.workspace_webhook_deliveries where webhook_id=%s',(hook,))[0][0]==1
    assert sql('select emitted from public.workspace_webhook_limits where workspace_id=%s',(workspace,))[0][0]==1
    claim = 'select id,lease_token,attempts from public.claim_workspace_webhook_deliveries(1)'
    with ThreadPoolExecutor(max_workers=6) as pool:
        claims = list(pool.map(lambda _:sql(claim), range(6)))
    assert sum(len(item) for item in claims)==1
    delivery, token, attempt = next(item[0] for item in claims if item)
    finish = 'select public.finish_workspace_webhook_delivery(%s,%s,%s,%s,%s)'
    assert not sql(finish,(delivery,'00000000-0000-4000-8000-000000000000','delivered',204,None))[0][0]
    assert sql(finish,(delivery,token,'http-retry',429,600))[0][0]
    state = sql('select state,attempts,next_attempt_at>=now()+interval \'590 seconds\' from public.workspace_webhook_deliveries where id=%s',(delivery,))[0]
    assert state==('retry',1,True)
    passed.append('Duplicate events do not consume quota; concurrent workers lease once; retry delay and token enforcement hold')
    sql('update public.workspace_webhook_deliveries set next_attempt_at=now() where id=%s',(delivery,))
    _, token2, attempt2 = sql(claim)[0]
    assert attempt2==2
    sql('update public.workspace_webhook_deliveries set lease_until=now()-interval \'1 second\' where id=%s',(delivery,))
    _, token3, attempt3 = sql(claim)[0]
    assert attempt3==3 and token3!=token2
    assert not sql(finish,(delivery,token2,'delivered',204,None))[0][0]
    assert sql(finish,(delivery,token3,'http-rejected',400,None))[0][0]
    assert sql('select outcome from public.workspace_webhook_attempts where delivery_id=%s and attempt=2',(delivery,))[0][0]=='lease-expired'
    sql(manage,(workspace,editor,'retry',delivery,None,None,None,None))
    for number in range(4,9):
        _, lease, count = sql(claim)[0]
        assert count==number
        sql(finish,(delivery,lease,'network-error',None,None))
        sql('update public.workspace_webhook_deliveries set next_attempt_at=now() where id=%s',(delivery,))
    assert sql('select state,attempts from public.workspace_webhook_deliveries where id=%s',(delivery,))[0]==('dead',8)
    reject(manage,(workspace,owner,'retry',delivery,None,None,None,None))
    passed.append('Expired leases recover without accepting stale completion; permanent failure is reviewable and eight attempts are enforced')
    sql(manage,(workspace,editor,'pause',hook,None,None,None,None))
    sql(enqueue,(workspace,'fixture:paused','release.published',Jsonb({})))
    assert not sql("select id from public.workspace_webhook_deliveries where event_key='fixture:paused'")
    sql(manage,(workspace,editor,'resume',hook,None,None,None,None))
    application = sql('select public.create_workspace_application(%s,%s,%s,%s)',(workspace,editor,'Webhook lifecycle fixture','Owned local check'))[0][0]
    deployment = sql("select d.id,d.environment_id,d.address from public.contract_deployments d where d.source_matched order by d.confirmed_at limit 1")[0]
    release = sql('select public.publish_workspace_release('+','.join(['%s']*10)+')',
        (workspace,editor,application,deployment[0],'webhook-v1','Fixture release','Use the fixture.',None,'','genlayer-js@2.2.0'))[0][0]
    assert sql('select count(*) from public.workspace_webhook_deliveries where event_key=%s',('release:'+str(release),))[0][0]==1
    tx = {'environment_id':deployment[1],'tx_id':'0x'+'f'*64,'sender':'0x'+'a'*40,'address':deployment[2],
        'kind':'write','method':'fixture','phase':'failed','successful':False,'execution_result':'FINISHED_WITH_ERROR'}
    for _ in range(2): sql('select public.record_write_observation(%s)',(Jsonb(tx),))
    assert sql("select count(*) from public.workspace_webhook_deliveries where topic='transaction.failed' and payload->'data'->>'transactionId'=%s",(tx['tx_id'],))[0][0]==1
    other = 'test:two' if deployment[1]=='test:one' else 'test:one'
    sql('select public.record_write_observation(%s)',(Jsonb({**tx,'environment_id':other}),))
    assert sql("select count(*) from public.workspace_webhook_deliveries where topic='transaction.failed'")[0][0]==1
    passed.append('Actual local release and terminal transaction triggers enqueue once, bind exact environments, and do not backfill paused events')
    sql('update public.workspace_webhook_limits set emitted=100 where workspace_id=%s',(workspace,))
    sql(enqueue,(workspace,'fixture:limited','release.published',Jsonb({})))
    assert sql('select suppressed from public.workspace_webhook_limits where workspace_id=%s',(workspace,))[0][0]==1
    sql(manage,(workspace,owner,'remove',hook,None,None,None,None))
    assert sql('select encrypted_secret,paused,removed_at is not null from public.workspace_webhooks where id=%s',(hook,))[0]==(None,True,True)
    assert not sql("select id from public.workspace_webhook_deliveries where webhook_id=%s and state in ('queued','retry','inflight')",(hook,))
    for role in ['anon','authenticated']:
        for table in ['workspace_webhooks','workspace_webhook_limits','workspace_webhook_deliveries','workspace_webhook_attempts']:
            reject('select * from public.'+table,role=role)
        reject(claim,role=role)
        reject(manage,create,role=role)
    sql('update public.workspace_webhook_deliveries set created_at=now()-interval \'31 days\' where webhook_id=%s',(hook,))
    assert sql('select public.prune_workspace_webhook_history()')[0][0]>0
    assert not sql('select * from public.workspace_webhook_attempts where delivery_id=%s',(delivery,))
    passed.append('Suppression is visible; removal clears encrypted secret and cancels queue; browser roles denied; retention prunes attempts with deliveries')
    body = Path('supabase/migrations/20261211085731_phase8_signed_webhooks.sql').read_text(encoding='utf8')
    Path('.qualification/phase8-webhooks-database.json').write_text(json.dumps({'passed':passed,'migrationSha256':hashlib.sha256(body.encode()).hexdigest()},indent=2))
    print(json.dumps({'webhookChecksPassed':len(passed)}))
