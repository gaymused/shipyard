"""Exercise immutable receipt snapshots only in the verified local test DB."""
import hashlib
import json
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import psycopg
from psycopg.types.json import Jsonb
from dotenv import dotenv_values


def run_checks(database):
    password = dotenv_values('.qualification/phase6-db.env')['POSTGRES_PASSWORD']
    def connect():
        return psycopg.connect(host='127.0.0.1', port=55432, dbname=database, user='shipyard', password=password, sslmode='disable')
    evidence = {'environment_id': 'test:one', 'tx_id': '0x'+'d'*64, 'sender': '0x'+'2'*40,
        'address': '0x'+'3'*40, 'kind': 'write', 'method': 'record_receipt', 'phase': 'finalized',
        'successful': True, 'execution_result': 'FINISHED_WITH_RETURN'}
    details = {'version': 1, 'inputs': None, 'result': None, 'fees': None, 'transferredValue': None}
    def save(value=details, tx=evidence):
        with connect() as conn:
            conn.execute('set role service_role')
            return conn.execute('select public.record_write_receipt_observation(%s,%s)', (Jsonb(tx), Jsonb(value))).fetchone()[0]
    def reject(query, params=(), role=None):
        try:
            with connect() as conn:
                if role: conn.execute('set role '+role)
                conn.execute(query, params)
        except psycopg.Error:
            return
        raise AssertionError('Expected rejection')
    with ThreadPoolExecutor(max_workers=6) as pool:
        assert all(pool.map(lambda _: save(), range(12)))
    with connect() as conn:
        assert conn.execute('select count(*) from public.transaction_receipt_observations where tx_id=%s', (evidence['tx_id'],)).fetchone()[0] == 1
        original = conn.execute('select evidence from public.confirmed_transactions where environment_id=%s and tx_id=%s', (evidence['environment_id'], evidence['tx_id'])).fetchone()[0]
    passed = ['12 concurrent observations produce one immutable snapshot']
    for i in range(1, 8):
        assert save({**details, 'transferredValue': str(i)})
    assert not save({**details, 'transferredValue': '8'})
    assert save()
    with connect() as conn:
        assert conn.execute('select evidence from public.confirmed_transactions where environment_id=%s and tx_id=%s', (evidence['environment_id'], evidence['tx_id'])).fetchone()[0] == original
    passed.append('Eight-snapshot cap, duplicate idempotency and original evidence preserved')
    for role in ['anon', 'authenticated']:
        reject('select * from public.transaction_receipt_observations', role=role)
        reject('select public.record_write_receipt_observation(%s,%s)', (Jsonb(evidence), Jsonb(details)), role)
    reject('update public.transaction_receipt_observations set details=details')
    reject('delete from public.transaction_receipt_observations')
    reject('insert into public.transaction_receipt_observations(environment_id,tx_id,digest,phase,details) values(%s,%s,%s,%s,%s)',
        (evidence['environment_id'], evidence['tx_id'], '0x'+'0'*64, 'finalized', Jsonb(details)))
    passed.append('Browser roles denied; snapshots and content hashes immutable')
    for change in [{'sender': '0x'+'9'*40}, {'address': '0x'+'9'*40}, {'phase': 'failed', 'successful': False, 'execution_result': 'FINISHED_WITH_ERROR'}]:
        reject('select public.record_write_receipt_observation(%s,%s)', (Jsonb({**evidence, **change}), Jsonb(details)))
    for invalid in [{**details, 'version': 2}, {**details, 'privateReasoning': 'x'}, {**details, 'inputs': 'x'*33000}]:
        reject('select public.record_write_receipt_observation(%s,%s)', (Jsonb(evidence), Jsonb(invalid)))
    assert not save(tx={**evidence, 'tx_id': '0x'+'e'*64, 'phase': 'executing', 'successful': False, 'execution_result': None})
    passed.append('Identity conflicts, oversized fields and unsupported versions rejected; nonterminal snapshots excluded')
    migration = Path('supabase/migrations/20261211083010_phase8_decision_observations.sql').read_text(encoding='utf-8')
    report = {'passed': passed, 'migrationSha256': hashlib.sha256(migration.encode()).hexdigest()}
    Path('.qualification/phase8-receipts-database.json').write_text(json.dumps(report, indent=2))
    print(json.dumps({'receiptChecksPassed': len(passed)}))
