"""Exercise workspace authorization and immutable releases in the owned local DB.

Run through scripts/qualify-records.py --phase8. No hosted mutations or network
contract submissions are performed. Every rejected SQL operation is rolled back.
"""
import json
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import psycopg
from dotenv import dotenv_values


def run_checks(database):
    password = dotenv_values('.qualification/phase6-db.env')['POSTGRES_PASSWORD']
    def connect():
        return psycopg.connect(host='127.0.0.1', port=55432, dbname=database,
                               user='shipyard', password=password, sslmode='disable', connect_timeout=10)
    checks = []
    owner, editor, viewer, stranger = ['0x' + x * 40 for x in ['a', 'b', 'c', 'd']]

    def rejected(query, args, expected):
        try:
            with connect() as conn:
                conn.execute(query, args)
        except psycopg.Error as error:
            assert error.sqlstate == expected, (error.sqlstate, expected)
        else:
            raise AssertionError('An unauthorized or invalid operation was accepted')

    with connect() as conn:
        workspace = conn.execute('select public.create_wallet_workspace(%s,%s)', (owner, 'Release qualification')).fetchone()[0]
        other = conn.execute('select public.create_wallet_workspace(%s,%s)', (stranger, 'Private other workspace')).fetchone()[0]
        for wallet, role in [(editor, 'editor'), (viewer, 'viewer')]:
            conn.execute('select public.change_workspace_member(%s,%s,%s,%s)', (workspace, owner, wallet, role))
        assert conn.execute('select public.workspace_role(%s,%s)', (workspace, owner)).fetchone()[0] == 'owner'
        assert len(conn.execute('select public.list_wallet_workspaces(%s)', (owner,)).fetchone()[0]) == 1
        assert len(conn.execute('select public.list_wallet_workspaces(%s)', (viewer,)).fetchone()[0]) == 1
        application = conn.execute('select public.create_workspace_application(%s,%s,%s,%s)', (workspace, editor, 'Example app', 'Qualification')).fetchone()[0]
    checks.append('owner and current members can list only their own workspaces')
    for actor in [stranger, viewer]:
        rejected('select public.create_workspace_application(%s,%s,%s,%s)', (workspace, actor, 'Unauthorized', ''), '42501')
        rejected('select public.change_workspace_member(%s,%s,%s,%s)', (workspace, actor, stranger, 'editor'), '42501')
    rejected('select public.read_wallet_workspace(%s,%s)', (other, viewer), '42501')
    rejected('select public.change_workspace_member(%s,%s,%s,%s)', (workspace, owner, owner, 'remove'), '22023')
    checks.append('viewers and outsiders cannot edit or change membership; owner cannot be removed')

    # Source proof fixture was created through the existing qualified evidence functions.
    with connect() as conn:
        deployment = conn.execute("select id,deployer_wallet from public.contract_deployments where source_matched order by confirmed_at limit 1").fetchone()
        assert deployment
        if deployment[1] != owner:
            conn.execute('select public.change_workspace_member(%s,%s,%s,%s)', (workspace, owner, deployment[1], 'editor'))
    args = (workspace, editor, application, deployment[0], '1.0.0', 'First release', 'Use the named action.', None, '', 'genlayer-js@2.2.0')
    query = 'select public.publish_workspace_release(' + ','.join(['%s'] * 10) + ')'
    def publish():
        try:
            with connect() as conn:
                return str(conn.execute(query, args).fetchone()[0])
        except psycopg.errors.UniqueViolation:
            return 'duplicate'
    with ThreadPoolExecutor(max_workers=4) as pool:
        attempts = list(pool.map(lambda _: publish(), range(4)))
    assert attempts.count('duplicate') == 3
    release = next(x for x in attempts if x != 'duplicate')
    checks.append('concurrent release publishing creates exactly one immutable label and audit event')

    with connect() as conn:
        snapshot = conn.execute('select public.read_wallet_workspace(%s,%s)', (workspace, viewer)).fetchone()[0]
        entry = snapshot['releases'][0]
        assert entry['id'] == release
        assert entry['manifest']['sourceHash'] == entry['source_hash']
        assert entry['manifest']['deployment']['id'] == str(deployment[0])
        source = conn.execute('select public.read_workspace_release_source(%s,%s,%s)', (workspace,viewer,release)).fetchone()[0]
        import hashlib
        assert source['sourceHash']=='0x'+hashlib.sha256(source['source'].encode()).hexdigest()
        assert conn.execute('select count(*) from public.workspace_audit where action=%s and subject=%s', ('release.published', release)).fetchone()[0] == 1
    rejected('update public.release_manifests set release_notes=%s where release_id=%s', ('Rewrite evidence', release), 'P0001')
    rejected('delete from public.workspace_audit where workspace_id=%s', (workspace,), 'P0001')
    checks.append('manifest is bound to exact source and deployment; releases and audit events reject mutation')

    rejected(query, (workspace, viewer, *args[2:]), '42501')
    rejected(query, (other, stranger, *args[2:]), '42501')
    rejected('select public.read_workspace_release_source(%s,%s,%s)', (other,stranger,release),'42501')
    rejected(query, (*args[:4], '2.0.0', *args[5:7], release, '', args[-1]), '22023')
    with connect() as conn:
        next_release = conn.execute(query, (*args[:4], '2.0.0', *args[5:7], release,
                                           'Reviewed redeployment; no automatic state transfer.', args[-1])).fetchone()[0]
        assert next_release
        conn.execute('select public.change_workspace_member(%s,%s,%s,%s)', (workspace, owner, editor, 'remove'))
    rejected('select public.read_wallet_workspace(%s,%s)', (workspace, editor), '42501')
    rejected(query, (*args[:4], '3.0.0', *args[5:]), '42501')
    checks.append('cross-project releases, stale members, viewer publication, and undocumented promotion are rejected')

    functions = [
        'workspace_role(uuid,text)', 'create_wallet_workspace(text,text)',
        'change_workspace_member(uuid,text,text,text)', 'create_workspace_application(uuid,text,text,text)',
        'publish_workspace_release(uuid,text,uuid,uuid,text,text,text,uuid,text,text)',
        'list_wallet_workspaces(text)', 'read_wallet_workspace(uuid,text)', 'read_workspace_release_source(uuid,text,uuid)'
    ]
    with connect() as conn:
        for role in ['anon', 'authenticated']:
            for table in ['workspaces', 'workspace_members', 'application_records', 'application_releases', 'release_manifests', 'workspace_audit']:
                assert conn.execute('select relrowsecurity from pg_class where oid=%s::regclass', ('public.' + table,)).fetchone()[0]
                for privilege in ['select', 'insert', 'update', 'delete']:
                    assert not conn.execute('select has_table_privilege(%s,%s,%s)', (role, 'public.' + table, privilege)).fetchone()[0]
            for function in functions:
                assert not conn.execute('select has_function_privilege(%s,%s,%s)', (role, 'public.' + function, 'execute')).fetchone()[0]
    checks.append('every workspace table has RLS and browser roles cannot call privileged functions or read private records')
    import hashlib
    report = {'passed': checks, 'migrationSha256': hashlib.sha256(Path('supabase/migrations/20261211062133_phase8_workspaces_releases.sql').read_bytes()).hexdigest(), 'scope': 'Disposable local database; no hosted application writes or wallet submissions'}
    Path('.qualification/phase8-workspaces-database.json').write_text(json.dumps(report, indent=2))
    print(json.dumps(report))
