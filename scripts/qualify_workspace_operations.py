"""Exercise workspace incidents and stable history only in the owned local DB."""
import hashlib
import json
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import psycopg
from dotenv import dotenv_values


def run_checks(database):
    password=dotenv_values('.qualification/phase6-db.env')['POSTGRES_PASSWORD']
    def connect():
        return psycopg.connect(host='127.0.0.1',port=55432,dbname=database,user='shipyard',password=password,sslmode='disable',connect_timeout=10)
    def sql(query,args=(),role='service_role'):
        with connect() as conn:
            conn.execute('set role '+role)
            result=conn.execute(query,args)
            return result.fetchall() if result.description else []
    def reject(query,args=(),role='service_role',code=None):
        try: sql(query,args,role)
        except psycopg.Error as error:
            if code: assert error.sqlstate==code, (error.sqlstate,code)
            return
        raise AssertionError('Expected operation rejection')
    owner,editor,viewer,stranger=['0x'+c*40 for c in ['a','b','c','d']]
    workspace=sql("select id from public.workspaces where name='Release qualification'")[0][0]
    other=sql('select public.create_wallet_workspace(%s,%s)',(stranger,'Incident private fixture'))[0][0]
    release,application,environment,address=sql('select r.id,r.application_id,d.environment_id,d.address from public.application_releases r join public.application_records a on a.id=r.application_id join public.release_manifests m on m.release_id=r.id join public.contract_deployments d on d.id=m.deployment_id where a.workspace_id=%s order by r.created_at limit 1',(workspace,))[0]
    tx=sql('select tx_id from public.confirmed_transactions where environment_id=%s and address=%s and phase=%s limit 1',(environment,address,'failed'))[0][0]
    create='select public.create_workspace_incident('+','.join(['%s']*9)+')'
    args=(workspace,owner,application,release,'Recorded execution failed','Review the existing terminal observation.','high',owner,tx)
    for actor in [viewer,stranger]:reject(create,(workspace,actor,*args[2:]),code='42501')
    reject(create,(workspace,owner,application,release,'Title','Description','high',viewer,tx),code='22023')
    reject(create,(workspace,owner,None,None,'Title','Description','high',owner,tx),code='22023')
    reject(create,(workspace,owner,application,release,'Title','Description','high',owner,'0x'+'0'*64),code='22023')
    reject(create,(other,stranger,application,release,'Title','Description','high',stranger,tx),code='22023')
    incident=sql(create,args)[0][0]
    record=sql('select evidence,revision,status from public.workspace_incidents where id=%s',(incident,))[0]
    assert record[0]['environmentId']==environment and record[0]['transaction']['id']==tx and record[0]['transaction']['successful'] is False
    assert record[1:]==(1,'investigating')
    assert len(sql('select public.read_workspace_incidents(%s,%s)',(workspace,viewer))[0][0]['incidents'])==1
    reject('select public.read_workspace_incidents(%s,%s)',(workspace,stranger),code='42501')
    passed=['Incident creation enforces publisher/assignee roles, private boundaries and exact released transaction evidence']
    update='select public.update_workspace_incident('+','.join(['%s']*8)+')'
    def competing(_):
        try:return sql(update,(workspace,editor,incident,1,'identified','high',editor,'Cause identified from recorded evidence.'))[0][0]
        except psycopg.Error as error:return error.sqlstate
    with ThreadPoolExecutor(max_workers=4) as pool: results=list(pool.map(competing,range(4)))
    assert results.count(2)==1 and results.count('PT409')==3
    sql(update,(workspace,owner,incident,2,'monitoring','medium',owner,'Monitoring for a subsequent release.'))
    sql(update,(workspace,owner,incident,3,'resolved','low',owner,'Resolution recorded; no chain rollback claimed.'))
    reject(update,(workspace,owner,incident,4,'monitoring','low',owner,'Invalid reopening.'),code='22023')
    sql(update,(workspace,owner,incident,4,'investigating','high',owner,'Reopened after another report.'))
    assert sql('select resolved_at from public.workspace_incidents where id=%s',(incident,))[0][0] is None
    reject('update public.workspace_incident_updates set message=%s where incident_id=%s',('rewrite',incident),role='shipyard')
    reject('delete from public.workspace_incident_updates where incident_id=%s',(incident,),role='shipyard')
    passed.append('Concurrent revisions admit one update; lifecycle and reopening preserve immutable incident history')
    with connect() as conn:
        conn.execute('set role service_role')
        for revision in range(5,120):
            conn.execute(update,(workspace,owner,incident,revision,'investigating','high',owner,'Bounded export pagination fixture '+str(revision)))
    history='select public.read_workspace_history_page('+','.join(['%s']*7)+')'
    for section,subject in [('audit',None),('releases',None),('incident',incident)]:
        page=sql(history,(workspace,viewer,section,subject,None,None,17))[0][0]
        snapshot=page['snapshot'];seen=[]
        # A concurrent later incident update must not enter this captured view.
        current=sql('select revision from public.workspace_incidents where id=%s',(incident,))[0][0]
        sql(update,(workspace,owner,incident,current,'investigating','high',owner,'New update after '+section+' snapshot.'))
        while True:
            seen.extend(row['historyId'] for row in page['rows'])
            if not page['hasMore']:break
            assert page['nextBefore'] and int(page['nextBefore'])<=int(snapshot)
            page=sql(history,(workspace,viewer,section,subject,snapshot,page['nextBefore'],17))[0][0]
            assert page['snapshot']==snapshot
        assert seen and len(seen)==len(set(seen)) and all(int(key)<=int(snapshot) for key in seen)
        assert seen==sorted(seen,key=int,reverse=True)
        expected=sql("select count(*) from public.workspace_audit where workspace_id=%s and id<=%s and (%s='audit' or (%s='releases' and action='release.published') or (%s='incident' and subject=%s and action in ('incident.created','incident.updated')))",(workspace,snapshot,section,section,section,str(incident)))[0][0]
        assert len(seen)==expected,(section,len(seen),expected)
        if section in ['audit','incident']: assert len(seen)>100
    passed.append('Audit, release and incident pages preserve a high-water snapshot without omissions or duplicate rows during new writes')
    reject(history,(workspace,stranger,'audit',None,None,None,50),code='42501')
    reject(history,(workspace,viewer,'incident',str(other),None,None,50),code='22023')
    reject(history,(workspace,viewer,'audit',None,'9223372036854775807',None,50),code='22023')
    reject(history,(workspace,viewer,'audit',None,None,None,101),code='22023')
    sql('select public.change_workspace_member(%s,%s,%s,%s)',(workspace,owner,editor,'remove'))
    reject(update,(workspace,editor,incident,8,'resolved','low',owner,'Revoked editor cannot update.'),code='42501')
    reject(history,(workspace,editor,'audit',None,None,None,50),code='42501')
    for role in ['anon','authenticated']:
        for table in ['workspace_incidents','workspace_incident_updates']:
            reject('select * from public.'+table,role=role)
        reject(create,args,role=role)
        reject(history,(workspace,owner,'audit',None,None,None,50),role=role)
    passed.append('Every page rechecks membership; revoked editors, browser roles, invalid cursors and cross-incident access are rejected')
    digest=hashlib.sha256(Path('supabase/migrations/20261211100653_phase8_workspace_operations.sql').read_text(encoding='utf8').encode()).hexdigest()
    report={'passed':passed,'migrationSha256':digest,'scope':'Owned isolated database only; no hosted writes, network transactions or external notifications.'}
    Path('.qualification/phase8-operations-database.json').write_text(json.dumps(report,indent=2))
    report['migrationSha256']=hashlib.sha256(Path('supabase/migrations/20261211103354_phase8_incident_conflict_response.sql').read_text(encoding='utf8').encode()).hexdigest()
    Path('.qualification/phase8-incident-conflict-database.json').write_text(json.dumps(report,indent=2))
    print(json.dumps({'operationsChecksPassed':len(passed)}))
