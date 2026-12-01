// This fixed program runs inside a disposable database microVM only.
// User SQL travels through a local socket, never through a shell parser.
export const nativeSqlBroker = `import json
import os
import socket
import sys
from pathlib import Path

root = Path.home() / ".local/risa-sql"
sock_path = str(root / "query.sock")
limit = 16000

def connect(engine):
    if engine == "postgresql":
        import psycopg2
        db = psycopg2.connect(host=str(root / "pg"), dbname="practice", user="risa",
                              connect_timeout=3, options="-c statement_timeout=5000 -c lock_timeout=3000")
        db.autocommit = True
        return db
    import pymysql
    from pymysql.constants import CLIENT
    db = pymysql.connect(unix_socket=str(root / "mysql/mysql.sock"), user="risa",
                         database="practice", autocommit=True, local_infile=False,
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

def recv_request(conn):
    with conn.makefile("rb") as reader:
        return json.loads(reader.readline(70000))

def serve(engine):
    db = connect(engine)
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
                    if not isinstance(query, str) or not query.strip() or len(query) > 4000:
                        raise ValueError("Invalid query")
                    response = {"output": execute(db, query, engine), "ok": True}
                except Exception as error:
                    response = {"output": "SQL error: " + str(error)[:1000], "ok": False}
                try:
                    conn.sendall((json.dumps(response, ensure_ascii=False) + chr(10)).encode())
                except OSError:
                    pass

def client(query):
    with socket.socket(socket.AF_UNIX, socket.SOCK_STREAM) as conn:
        conn.settimeout(8)
        conn.connect(sock_path)
        conn.sendall((json.dumps({"query": query}) + chr(10)).encode())
        response = recv_request(conn)
        print(response["output"])
        return 0 if response["ok"] else 1

if __name__ == "__main__":
    if sys.argv[1] == "serve":
        serve(sys.argv[2])
    else:
        sys.exit(client(sys.argv[2]))
`;

export function brokerStartup(engine: "postgresql" | "mysql"): string[] {
  return [
    'set -eu; root="$HOME/.local/risa-sql"; printf "%s" "$1" > "$root/broker.py"; tmux -L risa-sql -f /dev/null new-session -d -s sql "/usr/bin/python3 $root/broker.py serve $2"; for i in $(seq 1 30); do if test -S "$root/query.sock"; then exit 0; fi; sleep 0.1; done; exit 1',
    "risa-broker",
    nativeSqlBroker,
    engine,
  ];
}
