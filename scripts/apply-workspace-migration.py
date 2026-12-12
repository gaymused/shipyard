"""Apply the locally qualified additive workspace migration to the configured DB.

Requires explicit --apply-hosted. Reports contain no credentials or private rows.
The migration is atomic, guarded against drift, and preserves existing records.
"""
import json
import sys
from pathlib import Path
import psycopg
from dotenv import dotenv_values


def main():
    saved = '--saved' in sys.argv
    receipts = '--receipts' in sys.argv
    webhooks = '--webhooks' in sys.argv
    operations = '--operations' in sys.argv
    incident_conflict = '--incident-conflict' in sys.argv
    reports = '--reports' in sys.argv
    address_index = '--address-index' in sys.argv or reports
    release_actions = '--release-actions' in sys.argv or address_index
    if release_actions: incident_conflict = True
    if incident_conflict: operations = True
    if sys.argv[1:] not in [['--apply-hosted'],['--apply-hosted','--saved'],['--apply-hosted','--receipts'],['--apply-hosted','--webhooks'],['--apply-hosted','--operations'],['--apply-hosted','--incident-conflict'],['--apply-hosted','--release-actions'],['--apply-hosted','--address-index'],['--apply-hosted','--reports']]:
        raise RuntimeError('Use --apply-hosted only for the authorized configured environment.')
    report = json.loads(Path('.qualification/phase9-community-reports-database.json' if reports else '.qualification/phase9-address-index-database.json' if address_index else '.qualification/phase8-release-actions-database.json' if release_actions else '.qualification/phase8-incident-conflict-database.json' if incident_conflict else '.qualification/phase8-operations-database.json' if operations else '.qualification/phase8-webhooks-database.json' if webhooks else '.qualification/phase8-receipts-database.json' if receipts else '.qualification/phase8-saved-database.json' if saved else '.qualification/phase8-workspaces-database.json').read_text())
    assert len(report['passed']) >= (4 if operations else 5 if webhooks else 4 if receipts else 5 if saved else 6), 'Run current isolated qualification first.'
    version, name = ('20261211074513','phase8_saved_apps_alerts') if saved else ('20261211062133', 'phase8_workspaces_releases')
    if receipts: version, name = '20261211083010', 'phase8_decision_observations'
    if webhooks: version, name = '20261211085731', 'phase8_signed_webhooks'
    if operations: version, name = '20261211100653', 'phase8_workspace_operations'
    if incident_conflict: version, name = '20261211103354', 'phase8_incident_conflict_response'
    if release_actions: version, name = '20261211111347', 'phase8_release_actions'
    if address_index: version, name = '20261211165146', 'phase9_address_index'
    if reports: version, name = '20261211180018', 'phase9_community_reports'
    migration = Path(f'supabase/migrations/{version}_{name}.sql').read_text(encoding='utf-8')
    import hashlib
    digest = hashlib.sha256(migration.encode()).hexdigest()
    assert report['migrationSha256'] == digest, 'The qualified migration changed.'
    expected = ['0001', '20261209192754', '20261210023856', '20261210083640', '20261210100632', '20261210151814']
    if saved or receipts or webhooks or operations: expected.append('20261211062133')
    if receipts or webhooks or operations: expected.append('20261211074513')
    if webhooks or operations: expected.append('20261211083010')
    if operations: expected.append('20261211085731')
    if incident_conflict: expected.append('20261211100653')
    if release_actions: expected.append('20261211103354')
    if address_index: expected.append('20261211111347')
    if reports: expected.append('20261211165146')
    with psycopg.connect(dotenv_values('.env.local')['SUPABASE_DB_URL'], sslmode='require', connect_timeout=12) as conn:
        conn.execute("set local statement_timeout='30s'")
        conn.execute("set local lock_timeout='3s'")
        conn.execute('select pg_advisory_xact_lock(736819245)')
        history = [row[0] for row in conn.execute('select version from supabase_migrations.schema_migrations order by version')]
        if history == expected + [version]:
            statements = conn.execute('select statements from supabase_migrations.schema_migrations where version=%s', (version,)).fetchone()[0]
            assert statements == [migration], 'Applied migration differs from this file.'
            print(json.dumps({'status': 'already-applied', 'migrationSha256': digest}))
            return
        assert history == expected, 'Migration history changed. Inspect before applying.'
        before = conn.execute('select (select count(*) from public.contract_deployments),(select count(*) from public.confirmed_transactions),(select count(*) from public.workspaces),(select count(*) from public.workspace_members),(select count(*) from public.application_releases)').fetchone()
        conn.execute(migration)
        after = conn.execute('select (select count(*) from public.contract_deployments),(select count(*) from public.confirmed_transactions),(select count(*) from public.workspaces),(select count(*) from public.workspace_members),(select count(*) from public.application_releases)').fetchone()
        assert before == after, 'Existing record counts changed.'
        for table in (['application_reports','application_report_updates','community_moderators'] if reports else ['address_index_jobs'] if address_index else ['workspace_incidents','workspace_incident_updates'] if operations else ['workspace_webhooks','workspace_webhook_limits','workspace_webhook_deliveries','workspace_webhook_attempts'] if webhooks else ['transaction_receipt_observations'] if receipts else ['saved_deployments','wallet_alerts','wallet_alert_limits','collections'] if saved else ['workspace_audit','release_manifests','workspaces','workspace_members']):
            assert conn.execute('select relrowsecurity from pg_class where oid=%s::regclass', ('public.'+table,)).fetchone()[0]
            for role in ['anon','authenticated']:
                assert not conn.execute('select has_table_privilege(%s,%s,%s)', (role,'public.'+table,'select')).fetchone()[0]
        conn.execute('insert into supabase_migrations.schema_migrations(version,name,statements) values(%s,%s,%s)', (version,name,[migration]))
    result = {'status':'applied','version':version,'migrationSha256':digest,'existingRecordCountsUnchanged':True,'browserRolesDenied':True,'rlsEnabled':True}
    Path('.qualification/phase9-community-reports-migration-applied.json' if reports else '.qualification/phase9-address-index-migration-applied.json' if address_index else '.qualification/phase8-release-actions-migration-applied.json' if release_actions else '.qualification/phase8-incident-conflict-migration-applied.json' if incident_conflict else '.qualification/phase8-operations-migration-applied.json' if operations else '.qualification/phase8-webhooks-migration-applied.json' if webhooks else '.qualification/phase8-receipts-migration-applied.json' if receipts else '.qualification/phase8-saved-migration-applied.json' if saved else '.qualification/phase8-migration-applied.json').write_text(json.dumps(result,indent=2))
    print(json.dumps(result))


if __name__ == '__main__':
    try:
        main()
    except Exception as error:
        print(json.dumps({'status':'not-confirmed','errorType':type(error).__name__,'sqlstate':getattr(error,'sqlstate',None)}))
        raise SystemExit(1)
