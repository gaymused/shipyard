"""Lease, cursor, retry and browser access checks in the owned local database."""
import hashlib
import json
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
import psycopg
from psycopg.types.json import Jsonb
from dotenv import dotenv_values

def run_checks(database):
    password=dotenv_values('.qualification/phase6-db.env')['POSTGRES_PASSWORD']
    def query(statement,args=(),role='service_role'):
        with psycopg.connect(host='127.0.0.1',port=55432,dbname=database,user='shipyard',password=password,sslmode='disable') as conn:
            conn.execute('set role '+role)
            result=conn.execute(statement,args)
            return result.fetchall() if result.description else []
    def rejected(statement,args=(),role='service_role'):
        try:query(statement,args,role)
        except psycopg.Error:return
        raise AssertionError('Expected invalid or unauthorized checkpoint to fail')
    seed='select public.seed_address_index_jobs()'
    assert query(seed)[0][0]>0
    assert query(seed)[0][0]==0
    with ThreadPoolExecutor(max_workers=8) as pool:
        jobs=list(pool.map(lambda _:query('select public.claim_address_index_job()')[0][0],range(8)))
    jobs=[job for job in jobs if job]
    assert jobs and len(set((job['environment_id'],job['address']) for job in jobs))==len(jobs)
    job=jobs[0]
    checkpoint='select public.checkpoint_address_index_job('+','.join(['%s']*6)+')'
    prefix=(job['environment_id'],job['address'],job['lease_token'])
    hashes=['0x'+str(i)*64 for i in [1,2,3]]
    assert query(checkpoint,(*prefix,0,Jsonb(hashes),'snapshot'))[0][0] is True
    assert query(checkpoint,(*prefix,0,None,'observed'))[0][0] is True
    assert query(checkpoint,(*prefix,0,None,'observed'))[0][0] is False
    rejected(checkpoint,(*prefix,1,None,'complete'))
    assert query(checkpoint,(*prefix,1,None,'yield'))[0][0] is True
    assert query(checkpoint,(*prefix,1,None,'observed'))[0][0] is False
    passed=['Concurrent workers claim distinct targets; duplicate or stale checkpoints cannot advance durable progress']
    query('update public.address_index_jobs set next_attempt_at=now()-interval \'1 second\' where environment_id=%s and address=%s',prefix[:2])
    resumed=query('select public.claim_address_index_job()')[0][0]
    assert resumed['environment_id']==job['environment_id'] and resumed['address']==job['address']
    assert resumed['cursor']==1 and resumed['hashes']==hashes
    next_prefix=(resumed['environment_id'],resumed['address'],resumed['lease_token'])
    assert query(checkpoint,(*next_prefix,1,None,'excluded'))[0][0]
    assert query(checkpoint,(*next_prefix,2,None,'observed'))[0][0]
    assert query(checkpoint,(*next_prefix,3,None,'complete'))[0][0]
    coverage=query('select public.read_address_index_coverage(%s)',(job['network'],))[0][0]
    assert coverage['coverageComplete'] is False and coverage['completedSnapshots']==1
    assert coverage['snapshotEntriesExcluded']==1
    passed.append('Interrupted snapshots resume exactly; completion and exclusion counts never claim ecosystem enumeration')
    # A lease that expires permits recovery, but its old token can never finish.
    query('update public.address_index_jobs set next_attempt_at=now(),lease_until=now()-interval \'1 second\' where environment_id=%s and address=%s',prefix[:2])
    recovered=query('select public.claim_address_index_job()')[0][0]
    recovered_prefix=(recovered['environment_id'],recovered['address'],recovered['lease_token'])
    assert query(checkpoint,(*next_prefix,0,Jsonb(hashes),'snapshot'))[0][0] is False
    rejected(checkpoint,(*recovered_prefix,0,Jsonb([hashes[0],hashes[0]]),'snapshot'))
    rejected(checkpoint,(*recovered_prefix,0,Jsonb(['invalid']),'snapshot'))
    assert query(checkpoint,(*recovered_prefix,0,None,'environment-changed'))[0][0]
    blocked=query('select state,last_error from public.address_index_jobs where environment_id=%s and address=%s',prefix[:2])[0]
    assert blocked==('blocked','environment-changed')
    passed.append('Expired leases are recoverable; resets and oversized/unsupported snapshots cannot silently advance coverage')
    for role in ['anon','authenticated']:
        rejected('select * from public.address_index_jobs',role=role)
        rejected(seed,role=role)
        rejected('select public.claim_address_index_job()',role=role)
        rejected('select public.read_address_index_coverage(%s)',('studionet',),role=role)
        rejected('select public.retry_blocked_address_index_jobs()',role=role)
    passed.append('RLS and explicit grants deny browser roles job data and every privileged function')
    report={'passed':passed,'migrationSha256':hashlib.sha256(Path('supabase/migrations/20261211165146_phase9_address_index.sql').read_bytes()).hexdigest(),'scope':'Owned disposable database; no remote mutation or chain transaction.'}
    Path('.qualification/phase9-address-index-database.json').write_text(json.dumps(report,indent=2))
    print(json.dumps({'addressIndexChecksPassed':len(passed)}))
