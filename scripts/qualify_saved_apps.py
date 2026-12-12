"""Authorization, environment isolation, and recorded-alert delivery qualification.

Run with scripts/qualify-records.py --phase8 --saved against the owned local DB.
This does not send messages, call webhooks, or submit blockchain transactions.
"""
import hashlib
import json
from pathlib import Path
import psycopg
from dotenv import dotenv_values


def run_checks(database):
    password = dotenv_values('.qualification/phase6-db.env')['POSTGRES_PASSWORD']
    def connect():
        return psycopg.connect(host='127.0.0.1',port=55432,dbname=database,user='shipyard',password=password,sslmode='disable',connect_timeout=10)
    actor, stranger = '0x'+'e'*40, '0x'+'f'*40
    checks = []
    def rejected(query,args,code):
        try:
            with connect() as conn: conn.execute(query,args)
        except psycopg.Error as error: assert error.sqlstate == code,(error.sqlstate,code)
        else: raise AssertionError('Rejected saved-app operation was accepted')
    with connect() as conn:
        deployment = conn.execute('select id,environment_id,address from public.contract_deployments order by confirmed_at limit 1').fetchone()
        assert deployment
        collection = conn.execute('select public.create_wallet_collection(%s,%s)',(actor,'Qualification watchlist')).fetchone()[0]
        other = conn.execute('select public.create_wallet_collection(%s,%s)',(stranger,'Other wallet')).fetchone()[0]
        conn.execute('select public.save_wallet_deployment(%s,%s,%s,true,false)',(actor,collection,deployment[0]))
        conn.execute('select public.save_wallet_deployment(%s,%s,%s,true,false)',(actor,collection,deployment[0]))
        snapshot=conn.execute('select public.read_wallet_saved_apps(%s)',(actor,)).fetchone()[0]
        assert len(snapshot['saved'])==1
        assert snapshot['saved'][0]['environment_id']==deployment[1]
        assert len(snapshot['alerts'])==0,'Starting a watch must not fabricate a past event'
        assert len(conn.execute('select public.read_wallet_saved_apps(%s)',(stranger,)).fetchone()[0]['saved'])==0
        default=conn.execute('select public.save_default_wallet_deployment(%s,%s)',(actor,deployment[0])).fetchone()[0]
        assert conn.execute('select public.save_default_wallet_deployment(%s,%s)',(actor,deployment[0])).fetchone()[0]==default
        assert conn.execute('select watch from public.saved_deployments where collection_id=%s and deployment_id=%s',(collection,deployment[0])).fetchone()[0]
    rejected('select public.save_wallet_deployment(%s,%s,%s,true,false)',(stranger,collection,deployment[0]),'42501')
    rejected('select public.save_wallet_deployment(%s,%s,%s,true,false)',(actor,other,deployment[0]),'42501')
    checks.append('wallet-private collections, idempotent saves, exact deployment identity, and no fabricated historical alert')

    def transaction(index,phase='submitted',environment=None):
        environment = environment or deployment[1]
        tx='0x'+format(900000+index,'064x')
        with connect() as conn:
            conn.execute("insert into public.confirmed_transactions(environment_id,tx_id,sender,kind,address,method,phase,successful,evidence) values(%s,%s,%s,'write',%s,'qualification',%s,%s,'{}') on conflict(environment_id,tx_id) do update set phase=excluded.phase,successful=excluded.successful,observed_at=now()",(environment,tx,actor,deployment[2],phase,phase=='finalized'))
        return tx
    tx=transaction(1)
    with connect() as conn: assert conn.execute('select count(*) from public.wallet_alerts where wallet=%s',(actor,)).fetchone()[0]==0
    transaction(1,'finalized')
    transaction(1,'finalized')
    with connect() as conn:
        snapshot=conn.execute('select public.read_wallet_saved_apps(%s)',(actor,)).fetchone()[0]
        assert len(snapshot['alerts'])==1 and snapshot['alerts'][0]['successful']
        alert=snapshot['alerts'][0]['id']
        conn.execute('select public.acknowledge_wallet_alert(%s,%s,false)',(actor,alert))
        assert conn.execute('select read_at is not null from public.wallet_alerts where id=%s',(alert,)).fetchone()[0]
    rejected('select public.acknowledge_wallet_alert(%s,%s,true)',(stranger,alert),'42501')
    checks.append('only observed terminal transitions create alerts; replay is deduplicated and other wallets cannot acknowledge them')
    with connect() as conn:
        other_environment=conn.execute('select identity from public.consensus_environments where identity<>%s limit 1',(deployment[1],)).fetchone()[0]
    transaction(2,'failed',other_environment)
    with connect() as conn:
        assert conn.execute('select count(*) from public.wallet_alerts where wallet=%s',(actor,)).fetchone()[0]==1
        conn.execute('select public.save_wallet_deployment(%s,%s,%s,false,false)',(actor,collection,deployment[0]))
    transaction(3,'failed')
    with connect() as conn:
        assert conn.execute('select count(*) from public.wallet_alerts where wallet=%s',(actor,)).fetchone()[0]==1
        conn.execute('select public.save_wallet_deployment(%s,%s,%s,true,false)',(actor,collection,deployment[0]))
    checks.append('same-address events in another environment do not alert; unsubscribing stops future delivery')
    for index in range(4,59): transaction(index,'failed')
    with connect() as conn:
        snapshot=conn.execute('select public.read_wallet_saved_apps(%s)',(actor,)).fetchone()[0]
        assert len(snapshot['alerts'])==50
        assert snapshot['suppressed']==6
        conn.execute('select public.acknowledge_wallet_alert(%s,%s,true)',(actor,alert))
        assert len(conn.execute('select public.read_wallet_saved_apps(%s)',(actor,)).fetchone()[0]['alerts'])==49
        conn.execute("update public.wallet_alerts set created_at=now()-interval '91 days' where id=%s",(alert,))
        assert conn.execute('select public.prune_wallet_alerts()').fetchone()[0]==1
    checks.append('hourly delivery bound is enforced, suppression is visible, dismissal is private, and scheduled retention removes expired alerts')

    with connect() as conn:
        for role in ['anon','authenticated']:
            for table in ['saved_deployments','wallet_alerts','wallet_alert_limits']:
                assert conn.execute('select relrowsecurity from pg_class where oid=%s::regclass',('public.'+table,)).fetchone()[0]
                for privilege in ['select','insert','update','delete']:
                    assert not conn.execute('select has_table_privilege(%s,%s,%s)',(role,'public.'+table,privilege)).fetchone()[0]
            for signature in ['create_wallet_collection(text,text)','save_wallet_deployment(text,uuid,uuid,boolean,boolean)','record_watched_transaction_alerts()','read_wallet_saved_apps(text)','acknowledge_wallet_alert(text,uuid,boolean)','prune_wallet_alerts()','save_default_wallet_deployment(text,uuid)']:
                assert not conn.execute('select has_function_privilege(%s,%s,%s)',(role,'public.'+signature,'execute')).fetchone()[0]
    checks.append('RLS and grants deny browser roles access to saved records, private alerts, and privileged functions')
    migration=Path('supabase/migrations/20261211074513_phase8_saved_apps_alerts.sql').read_bytes()
    report={'passed':checks,'migrationSha256':hashlib.sha256(migration).hexdigest(),'scope':'Owned disposable local database; no external notification or real network transaction'}
    Path('.qualification/phase8-saved-database.json').write_text(json.dumps(report,indent=2))
    print(json.dumps(report))
