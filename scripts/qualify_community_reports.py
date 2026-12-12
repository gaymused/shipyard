"""Role, privacy, concurrency and spam limits in the owned disposable database."""
import hashlib
import json
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import psycopg
from dotenv import dotenv_values

def run_checks(database):
    password=dotenv_values('.qualification/phase6-db.env')['POSTGRES_PASSWORD']
    def query(statement,args=(),role='service_role'):
        with psycopg.connect(host='127.0.0.1',port=55432,dbname=database,user='shipyard',password=password,sslmode='disable') as conn:
            conn.execute('set role '+role)
            result=conn.execute(statement,args)
            return result.fetchall() if result.description else []
    def reject(statement,args=(),code=None,role='service_role'):
        try:query(statement,args,role)
        except psycopg.Error as error:
            if code:assert error.sqlstate==code,(error.sqlstate,code)
            return
        raise AssertionError('An unauthorized or invalid report operation succeeded')
    owner='0x'+'a'*40;reporter='0x'+'e'*40;moderator='0x'+'f'*40;stranger='0x'+'d'*40
    deployment=query("select id from public.contract_deployments where address=%s and environment_id='test:one'",('0x'+'4'*40,))[0][0]
    file='select public.file_application_report(%s,%s,%s,%s,%s)'
    args=(deployment,reporter,'misleading-description','The description differs from the documented test behavior.',61999)
    reject(file,(*args[:4],1),'42501')
    reject(file,(*args[:2],'invented-category',*args[3:]),'22023')
    def competing(_):
        try:return str(query(file,args)[0][0])
        except psycopg.Error as error:return error.sqlstate
    with ThreadPoolExecutor(max_workers=4) as pool:results=list(pool.map(competing,range(4)))
    assert results.count('23505')==3,results
    report=next(item for item in results if item!='23505')
    read='select public.read_application_reports(%s,%s,%s)'
    assert len(query(read,(deployment,reporter,None))[0][0]['reports'])==1
    assert len(query(read,(deployment,stranger,None))[0][0]['reports'])==0
    assert len(query(read,(deployment,owner,None))[0][0]['reports'])==1
    assert query('select count(*) from public.community_moderators')[0][0]==0
    passed=['Concurrent submissions preserve one active report; exact deployment, session chain and reporter/publisher privacy are enforced']
    update='select public.update_application_report(%s,%s,%s,%s,%s,%s)'
    reject(update,(report,stranger,1,'respond','I cannot speak for this publisher.',None),'42501')
    reject(update,(report,owner,1,'resolve','Publisher cannot appoint themselves moderator.',None),'42501')
    assert query(update,(report,owner,1,'respond','Publisher response is a statement, not verified proof.',None))[0][0]==2
    reject(update,(report,owner,1,'respond','Stale publisher response.',None),'PT409')
    reject(update,(report,reporter,2,'dismiss','Reporter cannot dismiss a review.',None),'42501')
    query('insert into public.community_moderators(wallet) values(%s)',(moderator,))
    assert query(update,(report,moderator,2,'dismiss','Local moderation fixture: no finding established.',None))[0][0]==3
    history=query(read,(deployment,reporter,None))[0][0]['reports'][0]
    assert history['status']=='dismissed' and len(history['updates'])==3
    reject(update,(report,reporter,3,'withdraw','Cannot rewrite a closed decision.',None),'22023')
    reject('update public.application_report_updates set message=%s where report_id=%s',('Rewrite history',report),role='shipyard')
    reject('delete from public.application_report_updates where report_id=%s',(report,),role='shipyard')
    passed.append('Publisher replies cannot resolve reports; appointed moderation and optimistic revisions preserve immutable history')
    query('delete from public.community_moderators where wallet=%s',(moderator,))
    for count in [2,3]:
        current=query(file,args)[0][0]
        assert query(update,(current,reporter,1,'withdraw','Withdraw this local qualification report.',None))[0][0]==2
    reject(file,args,'22023')
    assert query('select count(*) from public.application_reports where reporter_wallet=%s',(reporter,))[0][0]==3
    passed.append('Withdrawals preserve history and do not reset the three-per-hour reporter spam bound')
    from psycopg.types.json import Jsonb
    evidence={'environment_id':'test:one','tx_id':'0x'+'ab'*32,'sender':owner,'kind':'write','address':'0x'+'4'*40,'method':'set_value','phase':'finalized','successful':True,'execution_result':'FINISHED_WITH_RETURN','chain_created_at':None}
    query('select public.record_write_observation(%s)',(Jsonb(evidence),))
    query('select public.record_write_observation(%s)',(Jsonb({**evidence,'environment_id':'test:two'}),))
    usage=query('select public.read_recorded_application_usage(%s)',([deployment],))[0][0]
    assert len(usage)==1 and usage[0]['successful_writes']=='1' and usage[0]['submitting_wallets']=='1'
    reject('select public.read_recorded_application_usage(%s)',([deployment]*51,),code='22023')
    passed.append('Recorded usage counts only successful writes for the exact environment and target; same-address history elsewhere cannot inflate it')
    for role in ['anon','authenticated']:
        for table in ['application_reports','application_report_updates','community_moderators']:
            reject('select * from public.'+table,role=role)
        reject(file,args,role=role)
        reject(read,(deployment,reporter,None),role=role)
        reject(update,(report,moderator,3,'resolve','Forged moderator.',None),role=role)
        reject('select public.read_recorded_application_usage(%s)',([deployment],),role=role)
    passed.append('Browser database roles cannot read report text, appoint moderators or call privileged report functions')
    report={'passed':passed,'migrationSha256':hashlib.sha256(Path('supabase/migrations/20261211180018_phase9_community_reports.sql').read_bytes()).hexdigest(),'scope':'Owned local fixtures only; moderator fixture is not an assignment in the hosted service.'}
    Path('.qualification/phase9-community-reports-database.json').write_text(json.dumps(report,indent=2))
    print(json.dumps({'communityReportChecksPassed':len(passed)}))
