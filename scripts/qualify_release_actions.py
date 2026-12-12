"""Qualify release configuration snapshots in the owned disposable database."""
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
        return psycopg.connect(host='127.0.0.1', port=55432, dbname=database,
            user='shipyard', password=password, sslmode='disable', connect_timeout=10)
    def sql(query, args=(), role='service_role'):
        with connect() as conn:
            conn.execute('set role ' + role)
            cursor = conn.execute(query, args)
            return cursor.fetchall() if cursor.description else []
    def rejected(query, args=(), code=None, role='service_role'):
        try: sql(query, args, role)
        except psycopg.Error as error:
            if code: assert error.sqlstate == code, (error.sqlstate, code)
            return
        raise AssertionError('Expected invalid or unauthorized publication to fail')
    owner, editor, viewer, stranger = ['0x' + letter * 40 for letter in ['a', 'b', 'c', 'd']]
    workspace = sql('select public.create_wallet_workspace(%s,%s)', (owner, 'Pinned configuration qualification'))[0][0]
    for actor, role in [(editor, 'editor'), (viewer, 'viewer')]:
        sql('select public.change_workspace_member(%s,%s,%s,%s)', (workspace, owner, actor, role))
    application = sql('select public.create_workspace_application(%s,%s,%s,%s)', (workspace, owner, 'Pinned value app', 'Owned SQL fixture'))[0][0]
    source = sql('select source from public.source_releases order by source_hash limit 1')[0][0]
    def deployment(environment, digit):
        evidence = {'environment_id': environment, 'address': '0x' + digit * 40,
            'tx_id': '0x' + digit * 64, 'sender': owner, 'phase': 'finalized',
            'successful': True, 'kind': 'deploy', 'execution_result': 'FINISHED_WITH_RETURN',
            'source': source, 'schema': {'ctor': {'params': [], 'kwparams': {}},
                'methods': {'get_value': {'params': [['key', 'string']], 'kwparams': {}, 'readonly': True}}}}
        result = sql('select public.record_deployment_evidence(%s)', (Jsonb(evidence),))[0][0]
        assert sql('select public.match_deployed_source(%s,%s)', (result, source))[0][0]
        return result
    first = deployment('test:one', '4')
    second = deployment('test:two', '5')
    presentation = {'name': 'Value lookup', 'purpose': 'Read a named value.', 'category': 'Utilities',
        'maintenance': 'active', 'maintenanceNote': '', 'actions': [{'method': 'get_value',
            'label': 'Read a value', 'description': 'Read without submitting a transaction.',
            'readonly': True, 'inputs': [{'name': 'key', 'label': 'Value name', 'help': 'Choose a key.', 'example': 'counter'}]}]}
    for record in [first, second]:
        sql('select public.publish_deployment_presentation(%s,%s,%s,%s)', (record, owner, 0, Jsonb(presentation)))
    context = 'select public.read_workspace_publishing_context(%s,%s,%s)'
    assert sql(context, (workspace, editor, first))[0][0]['presentation']['revision'] == 1
    for actor in [viewer, stranger]: rejected(context, (workspace, actor, first), '42501')
    publish = 'select public.publish_configured_workspace_release(' + ','.join(['%s'] * 12) + ')'
    now = sql('select now()')[0][0]
    args = (workspace, editor, application, first, '1.0.0', 'First pinned configuration.',
        'Use the read action.', None, '', 'genlayer-js@2.2.0', 1, now)
    for actor in [viewer, stranger]: rejected(publish, (workspace, actor, *args[2:]), '42501')
    rejected(publish, (*args[:10], 99, now), '22023')
    rejected(publish, (*args[:11], None), '22023')
    import datetime
    rejected(publish, (*args[:11], now - datetime.timedelta(minutes=6)), '22023')
    passed = ['Private preparation and publication require current publishers, exact deployment configuration and bounded server check time']
    def competing(_):
        try: return str(sql(publish, args)[0][0])
        except psycopg.errors.UniqueViolation: return 'duplicate'
    with ThreadPoolExecutor(max_workers=4) as pool: results = list(pool.map(competing, range(4)))
    assert results.count('duplicate') == 3
    release = next(item for item in results if item != 'duplicate')
    read = 'select public.read_workspace_release_experience(%s,%s,%s)'
    snapshot = sql(read, (workspace, viewer, release))[0][0]
    assert snapshot['release']['manifest']['version'] == 2
    assert snapshot['presentation']['presentation'] == presentation
    assert snapshot['release']['manifest']['application']['name'] == 'Pinned value app'
    assert sql('select count(*) from public.workspace_audit where subject=%s and action=%s', (release, 'release.published'))[0][0] == 1
    changed = {**presentation, 'actions': [{**presentation['actions'][0], 'label': 'New label'}]}
    sql('select public.publish_deployment_presentation(%s,%s,%s,%s)', (first, owner, 1, Jsonb(changed)))
    assert sql(read, (workspace, viewer, release))[0][0] == snapshot
    rejected('update public.release_manifests set manifest=%s where release_id=%s', (Jsonb({}), release), role='shipyard')
    passed.append('Concurrent publication creates one label and audit event; later action/example edits cannot rewrite the release snapshot')
    promotion = (*args[:3], second, '2.0.0', *args[5:7], release,
        'Reviewed distinct environment; separate deployment. No automatic state copy or rollback.', *args[9:])
    promoted = sql(publish, promotion)[0][0]
    comparison = sql(read, (workspace, viewer, promoted))[0][0]['release']['manifest']['previousRelease']
    assert comparison['environmentChanged'] is True and comparison['sourceChanged'] is False
    rejected(publish, (*promotion[:4], '3.0.0', *promotion[5:8], '', *promotion[9:]), '22023')
    passed.append('Isolated cross-environment publication preserves separate deployments and requires a reviewed migration explanation; no state migration is claimed')
    rejected(read, (workspace, stranger, release), '42501')
    sql('select public.change_workspace_member(%s,%s,%s,%s)', (workspace, owner, editor, 'remove'))
    rejected(publish, (*args[:4], 'revoked', *args[5:]), '42501')
    rejected(read, (workspace, editor, release), '42501')
    for role in ['anon', 'authenticated']:
        rejected(read, (workspace, owner, release), role=role)
        rejected(context, (workspace, owner, first), role=role)
        rejected(publish, args, role=role)
    passed.append('Private release reads, revoked membership and browser-role execution remain denied')
    migration = next(Path('supabase/migrations').glob('*_phase8_release_actions.sql'))
    report = {'passed': passed, 'migrationSha256': hashlib.sha256(migration.read_bytes()).hexdigest(),
        'scope': 'Owned disposable SQL database only. Runtime matching is separately qualified at the server boundary. No hosted writes, chain transactions or real promotion acceptance.'}
    Path('.qualification/phase8-release-actions-database.json').write_text(json.dumps(report, indent=2))
    print(json.dumps({'releaseActionChecksPassed': len(passed)}))
