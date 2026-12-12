"""Restore a consistent hosted public-schema snapshot into an isolated local DB.

The hosted database is read only. Requires the labelled Shipyard Postgres 17
qualification container, psycopg, python-dotenv, and ignored local credentials.
The dump contains application data and stays in ignored qualification storage.
Only a newly generated local database can be dropped. No production restore runs.
"""
import json
import os
import subprocess
import uuid
from pathlib import Path
import psycopg
from psycopg import sql
from psycopg.conninfo import conninfo_to_dict
from dotenv import dotenv_values

ROOT = Path(__file__).resolve().parents[1]
os.chdir(ROOT)
OUT = ROOT / '.qualification' / 'restore'
OUT.mkdir(parents=True, exist_ok=True)
CONTAINER = 'shipyard-phase6-db'


def table_digests(conn):
    tables = [row[0] for row in conn.execute("select tablename from pg_tables where schemaname='public' order by tablename")]
    result = {}
    for table in tables:
        query = sql.SQL("select count(*),md5(coalesce(string_agg(md5(to_jsonb(t)::text),'' order by md5(to_jsonb(t)::text)),'')) from public.{} t").format(sql.Identifier(table))
        count, digest = conn.execute(query).fetchone()
        result[table] = {'rows': count, 'rowDigest': digest}
    return result


def browser_privileges(conn):
    return {role: conn.execute("select c.relname,has_table_privilege(%s,c.oid,'select'),has_table_privilege(%s,c.oid,'insert'),has_table_privilege(%s,c.oid,'update'),has_table_privilege(%s,c.oid,'delete') from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind in ('r','v') order by c.relname", (role, role, role, role)).fetchall() for role in ['anon', 'authenticated']}


def main():
    info = json.loads(subprocess.check_output(['docker', 'inspect', CONTAINER], text=True))[0]
    labels = info['Config'].get('Labels', {})
    ports = info['NetworkSettings']['Ports'].get('5432/tcp') or []
    if labels.get('shipyard.purpose') != 'qualification' or labels.get('shipyard.workspace') != 'Shipyard':
        raise RuntimeError('Qualification container ownership was not verified')
    if not any(p['HostIp'] == '127.0.0.1' and p['HostPort'] == '55432' for p in ports):
        raise RuntimeError('Qualification database endpoint was not verified')
    local_password = dotenv_values('.qualification/phase6-db.env')['POSTGRES_PASSWORD']
    remote_dsn = dotenv_values('.env.local')['SUPABASE_DB_URL']
    settings = conninfo_to_dict(remote_dsn)
    env = dict(os.environ)
    for key, value in {'PGHOST': settings.get('host'), 'PGPORT': settings.get('port', '5432'),
                       'PGUSER': settings.get('user'), 'PGPASSWORD': settings.get('password'),
                       'PGDATABASE': settings.get('dbname'), 'PGSSLMODE': 'require',
                       'PGCONNECT_TIMEOUT': '12'}.items():
        if value: env[key] = value
    forwarded = [part for key in ['PGHOST', 'PGPORT', 'PGUSER', 'PGPASSWORD', 'PGDATABASE', 'PGSSLMODE', 'PGCONNECT_TIMEOUT'] for part in ['-e', key]]
    dump = OUT / 'public-schema.dump'
    with psycopg.connect(remote_dsn, sslmode='require', connect_timeout=12) as remote:
        remote.execute('set transaction isolation level repeatable read read only')
        remote.execute("set local timezone='UTC'")
        remote.execute("set local statement_timeout='60s'")
        snapshot = remote.execute('select pg_export_snapshot()').fetchone()[0]
        before = table_digests(remote)
        before_privileges = browser_privileges(remote)
        # ACL owners belong to the provider's role setup rather than the public
        # schema dump. Capture referenced owner names, never passwords or powers.
        acl_owners = [row[0] for row in remote.execute("select distinct pg_get_userbyid(defaclrole) from pg_default_acl d join pg_namespace n on n.oid=d.defaclnamespace where n.nspname='public'")]
        with dump.open('wb') as output:
            result = subprocess.run(['docker', 'exec', *forwarded, CONTAINER, 'pg_dump', '--format=custom',
                                     '--schema=public', '--no-owner', '--snapshot=' + snapshot],
                                    env=env, stdout=output, stderr=subprocess.PIPE, timeout=180)
        # pg_dump diagnostics can include connection details. Keep only a
        # redacted local diagnostic and never emit credentials to command output.
        diagnostic = result.stderr.decode('utf-8', errors='replace').replace(remote_dsn, '[database connection]')
        if settings.get('password'): diagnostic = diagnostic.replace(settings['password'], '[redacted]')
        (OUT / 'dump-errors.log').write_text(diagnostic)
        assert result.returncode == 0, 'Hosted read-only dump did not complete'
    assert dump.stat().st_size < 268_435_456, 'Snapshot exceeds the reviewed 256 MiB restore limit'
    database = 'shipyard_restore_' + uuid.uuid4().hex
    with psycopg.connect(host='127.0.0.1', port=55432, dbname='shipyard_test', user='shipyard',
                         password=local_password, sslmode='disable', autocommit=True) as local_admin:
        # The hosted dump retains ACL references to its postgres owner. The
        # isolated container uses shipyard as its administrator. Reproduce only
        # the referenced role name as NOLOGIN, without hosted credentials or power.
        for role_name in sorted(set(['postgres', *acl_owners])):
            if not local_admin.execute('select 1 from pg_roles where rolname=%s', (role_name,)).fetchone():
                local_admin.execute(sql.SQL('create role {} nologin nosuperuser nobypassrls').format(sql.Identifier(role_name)))
        local_admin.execute(sql.SQL('create database {}').format(sql.Identifier(database)))
        try:
            # pg_dump includes CREATE SCHEMA public. Remove only the empty default
            # schema in this newly created, uniquely named local database.
            with psycopg.connect(host='127.0.0.1', port=55432, dbname=database, user='shipyard',
                                 password=local_password, sslmode='disable') as empty:
                if empty.execute("select current_database(),count(*) from pg_tables where schemaname='public'").fetchone() != (database, 0):
                    raise RuntimeError('The disposable restore target was not empty')
                empty.execute('drop schema public')
            restore_env = dict(os.environ, PGPASSWORD=local_password)
            with dump.open('rb') as source:
                result = subprocess.run(['docker', 'exec', '-i', '-e', 'PGPASSWORD', CONTAINER,
                                         'pg_restore', '--exit-on-error', '--no-owner', '--username=shipyard',
                                         '--dbname=' + database], env=restore_env, stdin=source,
                                        stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=180)
            (OUT / 'restore-errors.log').write_text(result.stderr.decode('utf-8', errors='replace'))
            assert result.returncode == 0, 'Isolated local restore did not complete'
            with psycopg.connect(host='127.0.0.1', port=55432, dbname=database, user='shipyard',
                                 password=local_password, sslmode='disable') as restored:
                restored.execute("set local timezone='UTC'")
                after = table_digests(restored)
                assert before == after, 'Restored row counts or digests differ from the exported snapshot'
                rls = restored.execute("select tablename,rowsecurity from pg_tables where schemaname='public' order by tablename").fetchall()
                assert all(row[1] for row in rls), 'Restored public-table RLS differs'
                after_privileges = browser_privileges(restored)
                assert before_privileges == after_privileges, 'Restored browser-role grants differ from the exported snapshot'
                for role, permissions in after_privileges.items():
                    restored.execute(sql.SQL('set local role {}').format(sql.Identifier(role)))
                    for table, can_select, *_ in permissions:
                        if can_select:
                            rows = restored.execute(sql.SQL('select count(*) from public.{}').format(sql.Identifier(table))).fetchone()[0]
                            assert rows == 0, 'Restored browser-role RLS allowed application rows'
                    restored.execute('reset role')
            report = {'hostedAccess': 'read-only exported snapshot',
                      'restoreTarget': 'disposable local Postgres 17', 'tables': before,
                      'exactRowDigestsMatched': True, 'rlsAndBrowserSelectVerified': True,
                      'browserGrantsMatchedSnapshot': True,
                      'dumpBytes': dump.stat().st_size, 'productionRestore': False,
                      'scope': 'public application schema and data; excludes managed auth/storage, provider configuration, and credentials'}
            from datetime import datetime, timezone
            report['checkedAt'] = datetime.now(timezone.utc).isoformat()
            (OUT / 'report.json').write_text(json.dumps(report, indent=2))
            print(json.dumps({'status': 'passed', 'tables': len(before), 'rows': sum(t['rows'] for t in before.values()), 'dumpBytes': dump.stat().st_size}))
        finally:
            if not database.startswith('shipyard_restore_') or len(database) != len('shipyard_restore_') + 32:
                raise RuntimeError('Disposable restore database identity was not verified')
            local_admin.execute(sql.SQL('drop database {}').format(sql.Identifier(database)))


if __name__ == '__main__':
    try:
        main()
    except Exception as error:
        print(json.dumps({'status': 'not-confirmed', 'errorType': type(error).__name__, 'sqlstate': getattr(error, 'sqlstate', None), 'check': str(error) if isinstance(error, AssertionError) else None}))
        raise SystemExit(1)
