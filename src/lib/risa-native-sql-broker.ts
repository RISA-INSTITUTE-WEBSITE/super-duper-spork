// This fixed program runs inside a disposable database microVM only.
// User SQL travels through a local socket, never through a shell parser.
export const nativeSqlBroker = `import json
import os
import socket
import subprocess
import base64
import sys
import uuid
import time
import gzip
from pathlib import Path

root = Path.home() / ".local/risa-sql"
sock_path = str(root / "query.sock")
limit = 16000

def connect(engine, database="practice", user="risa"):
    if engine == "postgresql":
        import psycopg2
        db = psycopg2.connect(host=str(root / "pg"), dbname=database, user=user,
                              connect_timeout=3, options="-c statement_timeout=5000 -c lock_timeout=3000")
        db.autocommit = True
        return db
    import pymysql
    from pymysql.constants import CLIENT
    db = pymysql.connect(unix_socket=str(root / "mysql/mysql.sock"), user=user,
                         database=database, autocommit=True, local_infile=False,
                         connect_timeout=3, read_timeout=6, write_timeout=3,
                         client_flag=CLIENT.MULTI_STATEMENTS)
    with db.cursor() as cur:
        cur.execute("SET SESSION innodb_lock_wait_timeout=3, SESSION max_execution_time=5000")
    return db

def cell(value):
    if value is None:
        return "NULL"
    if isinstance(value, bytes):
        return "<binary: %d bytes>" % len(value)
    return str(value).replace(chr(10), " ").replace(chr(13), " ")[:160]

def execute(db, query, engine):
    lines = []
    with db.cursor() as cur:
        cur.execute(query)
        while True:
            if cur.description:
                lines.append(" | ".join(cell(col[0]) for col in cur.description))
                rows = cur.fetchmany(51)
                lines.extend(" | ".join(cell(v) for v in row)[:2000] for row in rows[:50])
                lines.append("50+ rows (limited)" if len(rows) > 50 else str(len(rows)) + " rows")
            else:
                lines.append(str(cur.statusmessage) if engine == "postgresql" else str(cur.rowcount) + " rows affected")
            if engine != "mysql" or not cur.nextset():
                break
            if sum(map(len, lines)) > limit:
                lines = ["Output limited; additional result sets omitted."]
                while cur.nextset():
                    pass
                break
    return chr(10).join(lines)[:limit]

def transaction_state(db, engine):
    if engine == "postgresql":
        return {0: "idle", 2: "active", 3: "failed"}.get(db.get_transaction_status(), "unknown")
    return "active" if db.server_status & 1 else "idle"

def inspect_schema(db, engine):
    scope = "current_schema()" if engine == "postgresql" else "DATABASE()"
    with db.cursor() as cur:
        cur.execute("SELECT table_name, table_type FROM information_schema.tables WHERE table_schema=" + scope + " ORDER BY table_name LIMIT 24")
        tables = cur.fetchall()
        result = []
        for name, kind in tables:
            cur.execute("SELECT column_name, data_type FROM information_schema.columns WHERE table_schema=" + scope + " AND table_name=%s ORDER BY ordinal_position LIMIT 32", (name,))
            columns = cur.fetchall()
            cur.execute("SELECT k.column_name FROM information_schema.table_constraints t JOIN information_schema.key_column_usage k ON t.constraint_schema=k.constraint_schema AND t.constraint_name=k.constraint_name AND t.table_name=k.table_name WHERE t.table_schema=" + scope + " AND t.table_name=%s AND t.constraint_type='PRIMARY KEY'", (name,))
            primary = {row[0] for row in cur.fetchall()}
            if engine == "mysql":
                cur.execute("SELECT column_name, referenced_table_name, referenced_column_name FROM information_schema.key_column_usage WHERE table_schema=DATABASE() AND table_name=%s AND referenced_table_schema=DATABASE() LIMIT 24", (name,))
            else:
                cur.execute("SELECT k.column_name, c.table_name, c.column_name FROM information_schema.referential_constraints r JOIN information_schema.key_column_usage k ON r.constraint_catalog=k.constraint_catalog AND r.constraint_schema=k.constraint_schema AND r.constraint_name=k.constraint_name JOIN information_schema.key_column_usage c ON r.unique_constraint_catalog=c.constraint_catalog AND r.unique_constraint_schema=c.constraint_schema AND r.unique_constraint_name=c.constraint_name AND k.position_in_unique_constraint=c.ordinal_position WHERE k.table_schema=current_schema() AND c.table_schema=current_schema() AND k.table_name=%s LIMIT 24", (name,))
            foreign = cur.fetchall()
            item = {"name": name, "kind": "view" if "VIEW" in kind else "table", "columns": [[n,t,int(n in primary)] for n,t in columns], "foreign": foreign}
            if len(json.dumps(result + [item])) > 4000:
                break
            result.append(item)
        return result

def studio_query(db, engine, query, database, user):
    started = time.monotonic()
    results = []
    try:
        with db.cursor() as cur:
            cur.execute(query)
            while True:
                if cur.description:
                    cols = [cell(col[0]) for col in cur.description]
                    rows = [[cell(v) for v in row] for row in cur.fetchmany(51)]
                    item = {"columns": cols, "rows": rows[:50], "clipped": len(rows)>50}
                    while item["rows"] and len(json.dumps(item)) > 6000:
                        item["rows"].pop()
                        item["clipped"] = True
                else:
                    item = {"message": str(cur.statusmessage) if engine == "postgresql" else str(cur.rowcount) + " rows affected"}
                if len(json.dumps(results + [item])) > 9000:
                    results.append({"message": "Additional results omitted."})
                    if engine == "mysql":
                        while cur.nextset():
                            pass
                    break
                results.append(item)
                if engine != "mysql" or not cur.nextset():
                    break
    except Exception as error:
        results.append({"message": "SQL error: " + str(error)[:700]})
    elapsed = round((time.monotonic() - started)*1000, 2)
    state = transaction_state(db, engine)
    response = {"results":results, "schema":[], "elapsedMs":elapsed, "transaction":state, "schemaFresh":False}
    if state == "idle":
        try:
            meta = connect(engine, database, user)
            try:
                response["schema"] = inspect_schema(meta, engine)
                response["schemaFresh"] = True
            finally:
                meta.close()
        except Exception:
            pass
    return "RISA_SQL_RESULT:" + json.dumps(response)

def require_idle(db, engine):
    if engine == "postgresql":
        if db.get_transaction_status() != 0:
            raise ValueError("Commit or roll back before saving or restoring.")
    elif db.server_status & 1:
        raise ValueError("Commit or roll back before saving or restoring.")

def backup(db, engine, database, user):
    require_idle(db, engine)
    if engine == "postgresql":
        args = ["pg_dump", "-h", str(root / "pg"), "-U", user, "-d", database,
                "--inserts", "--no-owner", "--no-privileges", "--clean", "--if-exists"]
    else:
        args = ["mysqldump", "--no-defaults", "--protocol=SOCKET",
                "--socket=" + str(root / "mysql/mysql.sock"), "-u", user,
                "--no-tablespaces", "--skip-lock-tables", "--single-transaction",
                "--set-gtid-purged=OFF", "--skip-comments", database]
    output = subprocess.run(args, capture_output=True, timeout=5, check=True).stdout.decode("utf-8")
    if engine == "postgresql":
        output = chr(10).join(line for line in output.splitlines()
                              if not line.startswith((chr(92) + "restrict ", chr(92) + "unrestrict ")))
    raw = output.encode("utf-8")
    if len(raw) > 64000:
        raise ValueError("Native backup exceeds the 64 KB project limit.")
    compressed = gzip.compress(raw, mtime=0)
    if len(compressed) > 17000:
        raise ValueError("Compressed backup exceeds the transport limit.")
    return "RISA_NATIVE_GZIP:" + base64.b64encode(compressed).decode("ascii")

def mysql_admin():
    import pymysql
    return pymysql.connect(unix_socket=str(root / "mysql/mysql.sock"),
                           user="root", autocommit=True, local_infile=False,
                           connect_timeout=3, read_timeout=6, write_timeout=3)

def discard_candidate(database, user):
    # Only generated identifiers are accepted by this privileged helper.
    if not database.startswith("risa_p_") or not user.startswith("risa_u_"):
        return
    with mysql_admin() as admin:
        with admin.cursor() as cur:
            cur.execute("DROP DATABASE IF EXISTS " + database)
            cur.execute("DROP USER IF EXISTS '" + user + "'@'localhost'")

def mysql_restore(dump):
    suffix = uuid.uuid4().hex[:16]
    database, user = "risa_p_" + suffix, "risa_u_" + suffix
    candidate = None
    try:
        with mysql_admin() as admin:
            with admin.cursor() as cur:
                cur.execute("CREATE DATABASE " + database)
                cur.execute("CREATE USER '" + user + "'@'localhost' IDENTIFIED BY ''")
                cur.execute("GRANT ALL PRIVILEGES ON " + database + ".* TO '" + user + "'@'localhost'")
        candidate = connect("mysql", database, user)
        execute(candidate, dump, "mysql")
        require_idle(candidate, "mysql")
        with candidate.cursor() as cur:
            cur.execute("SELECT DATABASE()")
            if cur.fetchone()[0] != database:
                raise ValueError("Backup switched database.")
        candidate.close()
        candidate = None
        return connect("mysql", database, user), database, user
    except Exception:
        if candidate is not None:
            candidate.close()
        discard_candidate(database, user)
        raise

def pg_admin():
    import psycopg2
    admin = psycopg2.connect(host=str(root / "pg"), dbname="postgres", connect_timeout=3)
    admin.autocommit = True
    return admin

def pg_discard(database, user):
    if not database.startswith("risa_p_") or not user.startswith("risa_u_"):
        return
    from psycopg2 import sql
    admin = pg_admin()
    try:
        with admin.cursor() as cur:
            cur.execute(sql.SQL("DROP DATABASE IF EXISTS {}").format(sql.Identifier(database)))
            cur.execute(sql.SQL("DROP ROLE IF EXISTS {}").format(sql.Identifier(user)))
    finally:
        admin.close()

def pg_restore(dump):
    from psycopg2 import sql
    suffix = uuid.uuid4().hex[:16]
    database, user = "risa_p_" + suffix, "risa_u_" + suffix
    candidate = None
    try:
        admin = pg_admin()
        try:
            with admin.cursor() as cur:
                cur.execute(sql.SQL("CREATE ROLE {} LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE").format(sql.Identifier(user)))
                cur.execute(sql.SQL("CREATE DATABASE {} OWNER {}").format(sql.Identifier(database), sql.Identifier(user)))
                cur.execute(sql.SQL("REVOKE CONNECT ON DATABASE {} FROM PUBLIC").format(sql.Identifier(database)))
        finally:
            admin.close()
        candidate = connect("postgresql", database, user)
        execute(candidate, dump, "postgresql")
        require_idle(candidate, "postgresql")
        candidate.close()
        candidate = None
        return connect("postgresql", database, user), database, user
    except Exception:
        if candidate is not None:
            candidate.close()
        pg_discard(database, user)
        raise

def restore(db, engine, dump, database, user):
    require_idle(db, engine)
    if not isinstance(dump, str) or not dump.strip() or len(dump.encode("utf-8")) > 64000:
        raise ValueError("Invalid or oversized project.")
    # SQL is executed only by a new restricted role in a fresh database.
    if engine == "mysql":
        candidate, next_database, next_user = mysql_restore(dump)
    else:
        candidate, next_database, next_user = pg_restore(dump)
    db.close()
    try:
        if engine == "mysql":
            discard_candidate(database, user)
        else:
            pg_discard(database, user)
    except Exception:
        pass  # Retired database remains isolated until VM expiry.
    return candidate, next_database, next_user

def recv_request(conn):
    with conn.makefile("rb") as reader:
        return json.loads(reader.readline(400000))

def serve(engine):
    db = connect(engine)
    database, user = "practice", "risa"
    os.umask(0o077)
    if os.path.exists(sock_path):
        os.unlink(sock_path)
    with socket.socket(socket.AF_UNIX, socket.SOCK_STREAM) as server:
        server.bind(sock_path)
        server.listen(4)
        while True:
            conn, _ = server.accept()
            with conn:
                conn.settimeout(3)
                try:
                    request = recv_request(conn)
                    query = request.get("query")
                    mode = request.get("mode")
                    if mode == "backup":
                        output = backup(db, engine, database, user)
                    elif mode == "restore":
                        db, database, user = restore(db, engine, query, database, user)
                        output = "Backup applied. Inspect the database before continuing."
                    elif mode in ("query", "studio") and isinstance(query, str) and query.strip() and len(query) <= 4000:
                        output = studio_query(db, engine, query, database, user) if mode == "studio" else execute(db, query, engine)
                    else:
                        raise ValueError("Invalid query")
                    response = {"output": output, "ok": True}
                except Exception as error:
                    response = {"output": "SQL error: " + str(error)[:1000], "ok": False}
                try:
                    conn.sendall((json.dumps(response, ensure_ascii=False) + chr(10)).encode())
                except OSError:
                    pass

def client(mode, query):
    with socket.socket(socket.AF_UNIX, socket.SOCK_STREAM) as conn:
        conn.settimeout(8)
        conn.connect(sock_path)
        conn.sendall((json.dumps({"mode": mode, "query": query}) + chr(10)).encode())
        response = recv_request(conn)
        print(response["output"])
        return 0 if response["ok"] else 1

if __name__ == "__main__":
    if sys.argv[1] == "serve":
        serve(sys.argv[2])
    else:
        sys.exit(client(sys.argv[1], sys.argv[2]))
`;

export function brokerStartup(engine: "postgresql" | "mysql"): string[] {
  return [
    'set -eu; root="$HOME/.local/risa-sql"; printf "%s" "$1" > "$root/broker.py"; tmux -L risa-sql -f /dev/null new-session -d -s sql "/usr/bin/python3 $root/broker.py serve $2"; for i in $(seq 1 30); do if test -S "$root/query.sock"; then exit 0; fi; sleep 0.1; done; exit 1',
    "risa-broker",
    nativeSqlBroker,
    engine,
  ];
}
