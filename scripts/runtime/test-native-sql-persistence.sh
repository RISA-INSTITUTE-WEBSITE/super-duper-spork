#!/usr/bin/env bash
# Run only inside a fresh disposable, network-denied RISA runtime snapshot.
set -euo pipefail
test "${RISA_SQL_DISPOSABLE_TEST:-}" = "1"
root="$HOME/.local/risa-sql"
test -d "$root/pg/data"
test -d "$root/mysql/data"
test ! -S "$root/query.sock"
test -f "$root/broker.py"

cleanup() {
  tmux -L risa-sql kill-server 2>/dev/null || true
  rm -f "$root/query.sock"
  "$(pg_config --bindir)/pg_ctl" -D "$root/pg/data" -m fast -w stop >/dev/null 2>&1 || true
  mysqladmin --no-defaults --protocol=SOCKET --socket="$root/mysql/mysql.sock" -u root shutdown >/dev/null 2>&1 || true
}
trap cleanup EXIT

q() { /usr/bin/python3 "$root/broker.py" query "$1"; }
p() { /usr/bin/python3 "$root/broker.py" "$@"; }

for engine in postgresql mysql; do
  if [ "$engine" = postgresql ]; then
    "$root/start-postgres.sh"
  else
    "$root/start-mysql.sh"
  fi
  tmux -L risa-sql -f /dev/null new-session -d -s sql "/usr/bin/python3 $root/broker.py serve $engine"
  for _ in $(seq 1 30); do
    if test -S "$root/query.sock"; then break; fi
    sleep .1
  done
  test -S "$root/query.sock"
  q "UPDATE students SET score=96 WHERE name='Ada';"
  p studio "SELECT COUNT(*) AS total FROM students;" | /usr/bin/python3 -c 'import json,sys; x=json.loads(sys.stdin.read().split("RISA_SQL_RESULT:",1)[1]); assert x["results"][0]["rows"]==[["3"]]; assert x["schemaFresh"]; assert any(t["name"]=="students" for t in x["schema"]); assert x["transaction"]=="idle"'
  q "CREATE TABLE big_demo (value VARCHAR(2000));"
  for _ in $(seq 1 24); do q "INSERT INTO big_demo VALUES (REPEAT('x', 1000));"; done
  if [ "$engine" = postgresql ]; then
    q "CREATE SCHEMA lab; CREATE TABLE lab.demo(id INT); INSERT INTO lab.demo VALUES(123);"
  fi
  dump=$(p backup "")
  case "$dump" in RISA_NATIVE_GZIP:*) ;; *) exit 1;; esac
  dump=$(printf '%s' "${dump#RISA_NATIVE_GZIP:}" | base64 -d | gzip -d)
  q "UPDATE students SET score=82 WHERE name='Ada';"
  q 'CREATE TABLE unrelated(id INT);'
  if p restore 'CREATE TABLE bad(id INT); SELECT * FROM nonexistent;'; then exit 2; fi
  q "SELECT score FROM students WHERE name='Ada';" | grep -x 82
  p restore "$dump"
  q "SELECT score FROM students WHERE name='Ada';" | grep -x 96
  if q 'SELECT * FROM unrelated;'; then exit 3; fi
  if [ "$engine" = postgresql ]; then
    q 'SELECT id FROM lab.demo;' | grep -x 123
    if q 'CREATE ROLE forbidden SUPERUSER;'; then exit 4; fi
  else
    if q 'SELECT * FROM practice.students;'; then exit 5; fi
  fi
  p backup "" | grep -q RISA_NATIVE_GZIP:
  p restore "$dump"
  q "SELECT score FROM students WHERE name='Ada';" | grep -x 96
  q 'BEGIN;'
  q "UPDATE students SET score=77 WHERE name='Ada';"
  if p backup ""; then exit 6; fi
  q 'ROLLBACK;'
  q "SELECT score FROM students WHERE name='Ada';" | grep -x 96
  q 'BEGIN;'
  q "UPDATE students SET score=91 WHERE name='Ada';"
  q 'COMMIT;'
  q "SELECT score FROM students WHERE name='Ada';" | grep -x 91
  echo "$engine regression passed"
  cleanup
done
