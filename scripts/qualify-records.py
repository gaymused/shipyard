"""Qualify the additive records migration in a disposable local database.

Requires psycopg and python-dotenv. Uses only the labelled Shipyard qualification
container on 127.0.0.1:55432. It never reads the hosted database URL.
"""
import json
import subprocess
import uuid
import sys
import hashlib
from pathlib import Path
import psycopg
from psycopg import sql
from dotenv import dotenv_values

def main():
    if '--reports' in sys.argv and '--address-index' not in sys.argv:
        raise RuntimeError('Community reports qualification requires the preceding indexing migration.')
    if '--address-index' in sys.argv and '--release-actions' not in sys.argv:
        raise RuntimeError('Address indexing qualification requires all preceding migrations.')
    if '--release-actions' in sys.argv and '--operations' not in sys.argv:
        raise RuntimeError('Release action qualification requires the preceding operations migrations.')
    if '--operations' in sys.argv and '--webhooks' not in sys.argv:
        raise RuntimeError('Operations qualification requires all preceding migrations.')
    if '--webhooks' in sys.argv and not all(flag in sys.argv for flag in ['--phase8','--saved','--receipts']):
        raise RuntimeError('Webhook qualification requires the preceding additive migrations.')
    migration_fingerprints = {path: hashlib.sha256(path.read_bytes()).hexdigest()
        for path in Path('supabase/migrations').glob('*.sql')}
    container = json.loads(subprocess.check_output(['docker', 'inspect', 'shipyard-phase6-db'], text=True))[0]
    labels = container['Config'].get('Labels', {})
    ports = container['NetworkSettings']['Ports'].get('5432/tcp') or []
    if labels.get('shipyard.purpose') != 'qualification' or labels.get('shipyard.workspace') != 'Shipyard' or not any(p['HostIp']=='127.0.0.1' and p['HostPort']=='55432' for p in ports):
        raise RuntimeError('The isolated Shipyard qualification database was not verified.')
    password = dotenv_values('.qualification/phase6-db.env')['POSTGRES_PASSWORD']
    database = 'shipyard_qualification_' + uuid.uuid4().hex
    with psycopg.connect(host='127.0.0.1',port=55432,dbname='shipyard_test',user='shipyard',password=password,sslmode='disable',connect_timeout=10,autocommit=True) as admin:
        admin.execute(sql.SQL('create database {}').format(sql.Identifier(database)))
        try:
            with psycopg.connect(host='127.0.0.1',port=55432,dbname=database,user='shipyard',password=password,sslmode='disable',connect_timeout=10) as fresh:
                fresh.execute(Path('supabase/migrations/0001_init.sql').read_text(encoding='utf-8'))
                fresh.execute(Path('supabase/migrations/20261209192754_phase6_evidence_records.sql').read_text(encoding='utf-8'))
                # Reproduce the hosted project's inherited sequence grants.
                fresh.execute('grant usage,select on sequence public.deployment_submissions_id_seq to anon,authenticated')
                fresh.execute(Path('supabase/migrations/20261210023856_phase6_sequence_access.sql').read_text(encoding='utf-8'))
                fresh.execute(Path('supabase/migrations/20261210083640_phase6_write_observations.sql').read_text(encoding='utf-8'))
                fresh.execute(Path('supabase/migrations/20261210100632_phase6_deployment_receipt_index.sql').read_text(encoding='utf-8'))
                fresh.execute(Path('supabase/migrations/20261210151814_deployment_presentations.sql').read_text(encoding='utf-8'))
                if '--phase8' in sys.argv:
                    fresh.execute(Path('supabase/migrations/20261211062133_phase8_workspaces_releases.sql').read_text(encoding='utf-8'))
                    if '--saved' in sys.argv:
                        fresh.execute(Path('supabase/migrations/20261211074513_phase8_saved_apps_alerts.sql').read_text(encoding='utf-8'))
                        if '--receipts' in sys.argv:
                            fresh.execute(Path('supabase/migrations/20261211083010_phase8_decision_observations.sql').read_text(encoding='utf-8'))
                            if '--webhooks' in sys.argv:
                                fresh.execute(Path('supabase/migrations/20261211085731_phase8_signed_webhooks.sql').read_text(encoding='utf-8'))
                                if '--operations' in sys.argv:
                                    fresh.execute(Path('supabase/migrations/20261211100653_phase8_workspace_operations.sql').read_text(encoding='utf-8'))
                                    fresh.execute(Path('supabase/migrations/20261211103354_phase8_incident_conflict_response.sql').read_text(encoding='utf-8'))
                                    if '--release-actions' in sys.argv:
                                        fresh.execute(next(Path('supabase/migrations').glob('*_phase8_release_actions.sql')).read_text(encoding='utf-8'))
                                        if '--address-index' in sys.argv:
                                            fresh.execute(Path('supabase/migrations/20261211165146_phase9_address_index.sql').read_text(encoding='utf-8'))
                                            if '--reports' in sys.argv:
                                                fresh.execute(Path('supabase/migrations/20261211180018_phase9_community_reports.sql').read_text(encoding='utf-8'))
                index = fresh.execute("select indexdef from pg_indexes where schemaname='public' and indexname='contract_deployments_receipt_idx'").fetchone()
                assert index and '(environment_id, deploy_tx)' in index[0]
            run_checks(database)
            if '--phase8' in sys.argv:
                from qualify_workspaces import run_checks as check_workspaces
                check_workspaces(database)
                if '--saved' in sys.argv:
                    from qualify_saved_apps import run_checks as check_saved
                    check_saved(database)
                    if '--receipts' in sys.argv:
                        from qualify_receipts import run_checks as check_receipts
                        check_receipts(database)
                        if '--webhooks' in sys.argv:
                            from qualify_webhooks import run_checks as check_webhooks
                            check_webhooks(database)
                            if '--operations' in sys.argv:
                                from qualify_workspace_operations import run_checks as check_operations
                                check_operations(database)
                                if '--release-actions' in sys.argv:
                                    from qualify_release_actions import run_checks as check_release_actions
                                    check_release_actions(database)
                                    if '--address-index' in sys.argv:
                                        from qualify_address_index import run_checks as check_address_index
                                        check_address_index(database)
                                        if '--reports' in sys.argv:
                                            from qualify_community_reports import run_checks as check_reports
                                            check_reports(database)
            assert all(hashlib.sha256(path.read_bytes()).hexdigest() == digest
                for path, digest in migration_fingerprints.items()), 'Migration source changed during qualification.'
        finally:
            # The identifier was generated above and exists only in this owned container.
            admin.execute(sql.SQL('drop database {}').format(sql.Identifier(database)))

def run_checks(database):
    import json
    from concurrent.futures import ThreadPoolExecutor
    from pathlib import Path
    import psycopg
    from psycopg.types.json import Jsonb
    from dotenv import dotenv_values

    password=dotenv_values('.qualification/phase6-db.env')['POSTGRES_PASSWORD']
    def connect():
        return psycopg.connect(host='127.0.0.1',port=55432,dbname=database,user='shipyard',password=password,sslmode='disable',connect_timeout=10,autocommit=True)
    sender='0x'+'ab'*20
    source='class Example:\n    text = """hello \nworld"""\n'
    evidence={'environment_id':'test:one','address':'0x'+'2'*40,'tx_id':'0x'+'3'*64,'sender':sender,'phase':'finalized','successful':True,'kind':'deploy','execution_result':'FINISHED_WITH_RETURN','source':source,'schema':{'ctor':{'params':[],'kwparams':{}},'methods':{}}}
    checks=[]
    with connect() as conn, conn.cursor() as cur:
        cur.execute("insert into public.consensus_environments(identity,network,chain_id,genesis_hash,consensus_fingerprint,resets_expected) values('test:one','studionet',61999,%s,'fixture',true),('test:two','studio-dev',61997,%s,'fixture',true) on conflict do nothing",('0x'+'a'*64,'0x'+'b'*64))
        cur.execute("insert into public.builder_profiles(wallet_address,reputation_score,contracts_verified) values(%s,999999,999999),(%s,999999,999999) on conflict do nothing",(sender,'0x'+sender[2:].upper()))
        cur.execute('select count(*) from public.confirmed_builder_reputation')
        assert cur.fetchone()[0]==0, 'Legacy counters must not create evidence-backed reputation'
        checks.append('legacy counters are not proof')

    def confirm(value=evidence):
        with connect() as conn, conn.cursor() as cur:
            cur.execute('select public.record_deployment_evidence(%s)',(Jsonb(value),))
            return str(cur.fetchone()[0])
    with ThreadPoolExecutor(max_workers=8) as pool:
        identities=list(pool.map(lambda _:confirm(),range(16)))
    assert len(set(identities))==1
    deployment=identities[0]
    checks.append('16 concurrent confirmations yield one deployment')
    with connect() as conn, conn.cursor() as cur:
        cur.execute('select contracts_deployed,contracts_verified,reputation_score from public.confirmed_builder_reputation where wallet_address=%s',(sender,))
        assert cur.fetchone()==(1,0,0)
        cur.execute('select count(*) from public.provenance_links where deployment_id=%s',(deployment,))
        assert cur.fetchone()[0]==1
    checks.append('case-variant legacy profiles cannot multiply credit')

    def match():
        with connect() as conn, conn.cursor() as cur:
            cur.execute('select public.match_deployed_source(%s,%s)',(deployment,source))
            assert cur.fetchone()[0]
    with ThreadPoolExecutor(max_workers=8) as pool:
        list(pool.map(lambda _:match(),range(16)))
    with connect() as conn, conn.cursor() as cur:
        cur.execute('select contracts_deployed,contracts_verified,reputation_score from public.confirmed_builder_reputation where wallet_address=%s',(sender,))
        assert cur.fetchone()==(1,1,3)
    checks.append('concurrent source matching is idempotent')

    def rejects(sql,args,role=None):
        try:
            with connect() as conn, conn.cursor() as cur:
                if role: cur.execute('set role '+role)
                cur.execute(sql,args)
        except psycopg.Error:
            return
        raise AssertionError('Unproven or unauthorized SQL was accepted')

    rejects('select public.match_deployed_source(%s,%s)',(deployment,source.replace('hello \n','hello\n')))
    checks.append('meaningful Python string whitespace cannot match')
    for change in [{'successful':False},{'execution_result':'FINISHED_WITH_ERROR'},{'phase':'decided'},{'kind':None},{'address':'0x'+'4'*40}]:
        rejects('select public.record_deployment_evidence(%s)',(Jsonb({**evidence,**change}),))
    checks.append('failed, undecided, missing, and conflicting identities rejected')

    second=confirm({**evidence,'environment_id':'test:two'})
    assert second!=deployment
    checks.append('same address and transaction hash in different environments remain distinct')
    rejects('select * from public.contract_deployments',(),role='anon')
    rejects('select public.record_deployment_evidence(%s)',(Jsonb(evidence),),role='authenticated')
    checks.append('browser roles cannot read private records or forge evidence RPCs')
    rejects('update public.source_releases set source=source||%s',('\n',))
    checks.append('source releases are immutable')
    with connect() as conn, conn.cursor() as cur:
        cur.execute("insert into public.analytics_events(event_name,wallet_hash,contract_address,metadata) values('deployment_succeeded','fabricated',%s,%s)",('0x'+'9'*40,Jsonb({'success':True})))
        cur.execute('select count(*) from public.contract_deployments')
        assert cur.fetchone()[0]==2
        cur.execute("select count(*) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind='r' and not c.relrowsecurity")
        assert cur.fetchone()[0]==0
    checks.append('fabricated analytics cannot create a deployment')
    checks.append('RLS remains enabled on every public table')

    with connect() as conn, conn.cursor() as cur:
        cur.execute("insert into public.deployment_submissions(network,address,deploy_tx) values('studionet',%s,%s) returning id",(evidence['address'],evidence['tx_id']))
        submission=cur.fetchone()[0]
        cur.execute("select public.finish_deployment_submission(%s,'confirmed',null)",(submission,))
        assert cur.fetchone()[0]
        cur.execute("select public.finish_deployment_submission(%s,'pending','late retry')",(submission,))
        assert not cur.fetchone()[0]
        cur.execute('select status from public.deployment_submissions where id=%s',(submission,))
        assert cur.fetchone()[0]=='confirmed'
        cur.execute("insert into public.deployment_submissions(network,address,deploy_tx) values('studionet',%s,%s) returning id",('0x'+'9'*40,'0x'+'9'*64))
        missing=cur.fetchone()[0]
    rejects("select public.finish_deployment_submission(%s,'confirmed',null)",(missing,))
    rejects('select * from public.catalog_deployments',(),role='anon')
    rejects("select nextval('public.deployment_submissions_id_seq')",(),role='anon')
    rejects("select nextval('public.deployment_submissions_id_seq')",(),role='authenticated')
    rejects('select * from public.confirmed_builder_reputation',(),role='authenticated')
    with connect() as conn, conn.cursor() as cur:
        cur.execute('set role service_role')
        cur.execute('select count(*) from public.catalog_deployments')
        assert cur.fetchone()[0]==2
    checks.append('submission confirmation requires evidence and cannot be downgraded')
    checks.append('catalog and reputation views deny browser roles and permit the server role')
    write={'environment_id':'test:one','tx_id':'0x'+'7'*64,'sender':sender,'kind':'write','address':'0x'+'2'*40,'method':'set_value','phase':'submitted','successful':False,'execution_result':None,'chain_created_at':None}
    def observe(value):
        with connect() as conn,conn.cursor() as cur:
            cur.execute('select public.record_write_observation(%s)',(Jsonb(value),))
            assert cur.fetchone()[0]
    observe(write)
    final={**write,'phase':'finalized','successful':True,'execution_result':'FINISHED_WITH_RETURN'}
    with ThreadPoolExecutor(max_workers=8) as pool:
        list(pool.map(lambda index:observe(final if index%2 else write),range(16)))
    observe(write)
    with connect() as conn,conn.cursor() as cur:
        cur.execute('select phase,successful from public.confirmed_transactions where tx_id=%s',(write['tx_id'],))
        assert cur.fetchone()==('finalized',True)
    for change in [{'sender':'0x'+'8'*40},{'address':'0x'+'8'*40},{'method':'other'},{'phase':'failed','successful':False,'execution_result':'FINISHED_WITH_ERROR'}]:
        rejects('select public.record_write_observation(%s)',(Jsonb({**final,**change}),))
    rejects('select public.record_write_observation(%s)',(Jsonb({**write,'tx_id':'0x'+'8'*64,'successful':True}),))
    rejects('select public.record_write_observation(%s)',(Jsonb(write),),role='authenticated')
    checks.append('concurrent write observations preserve terminal outcomes and immutable identity')

    presentation={'name':'Fixture Notes','purpose':'A public note with owner-only updates.','category':'Notes','maintenance':'active','maintenanceNote':'','actions':[]}
    def publish(expected=0,owner=sender):
        with connect() as conn,conn.cursor() as cur:
            cur.execute('set role service_role')
            cur.execute('select public.publish_deployment_presentation(%s,%s,%s,%s)',(deployment,owner,expected,Jsonb(presentation)))
            return cur.fetchone()[0]
    assert publish()==1
    with connect() as conn,conn.cursor() as cur:
        cur.execute('select clock_timestamp()')
        presentation_snapshot=cur.fetchone()[0]
    rejects('select public.publish_deployment_presentation(%s,%s,1,%s)',(deployment,'0x'+'9'*40,Jsonb(presentation)))
    rejects('select public.publish_deployment_presentation(%s,%s,0,%s)',(deployment,sender,Jsonb(presentation)))
    with ThreadPoolExecutor(max_workers=2) as pool:
        def competing(_):
            try:return publish(1)
            except psycopg.Error:return 'conflict'
        outcomes=list(pool.map(competing,range(2)))
    assert sorted(str(value) for value in outcomes)==['2','conflict']
    rejects('update public.deployment_presentations set presentation=%s where deployment_id=%s',(Jsonb(presentation),deployment))
    rejects('delete from public.deployment_presentations where deployment_id=%s',(deployment,))
    rejects('select * from public.deployment_presentations',(),role='anon')
    rejects('select public.publish_deployment_presentation(%s,%s,2,%s)',(deployment,sender,Jsonb(presentation)),role='authenticated')
    with connect() as conn,conn.cursor() as cur:
        cur.execute('set role service_role')
        cur.execute('select application_name,presentation_revision from public.catalog_deployments where id=%s',(deployment,))
        assert cur.fetchone()==('Fixture Notes',2)
        cur.execute('select presentation_revision from public.catalog_deployments_at_time(%s) where id=%s',(presentation_snapshot,deployment))
        assert cur.fetchone()[0]==1
    rejects('select * from public.catalog_deployments_at_time(now())',(),role='anon')
    checks.append('application publishing enforces recorded deployer and optimistic revision under concurrent saves')
    checks.append('presentation history is immutable, browser roles denied, and server catalog reads latest revision')
    checks.append('catalog snapshot preserves presentation revision during name-ordered pagination')

    Path('.qualification/phase6-database-check.json').write_text(json.dumps({'passed':checks},indent=2))
    print(json.dumps({'passed':len(checks),'checks':checks}))

if __name__ == '__main__':
    main()
