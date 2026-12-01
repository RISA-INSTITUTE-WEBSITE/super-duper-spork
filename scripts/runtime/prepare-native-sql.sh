#!/usr/bin/env bash
# Run as the unprivileged sandbox user after installing distro-signed
# postgresql and mysql-server packages. Never run on an institutional DB host.
set -euo pipefail
umask 077
root="$HOME/.local/risa-sql"
mkdir -p "$root/pg" "$root/mysql"
pgbin="$(pg_config --bindir)"
test -x "$pgbin/initdb"
test -x "$(command -v mysqld)"
test ! -e "$root/pg/data"
test ! -e "$root/mysql/data"

cat > "$root/start-postgres.sh" <<'START_PG'
#!/usr/bin/env bash
set -euo pipefail
root="$HOME/.local/risa-sql"
pgbin="$(pg_config --bindir)"
"$pgbin/pg_ctl" -D "$root/pg/data" -l "$root/pg/server.log" -w -t 6 \
  -o "-c listen_addresses='' -k $root/pg -c max_connections=10 -c shared_buffers=32MB" start
psql -X -h "$root/pg" -U risa -d practice -c 'SELECT version();'
START_PG

cat > "$root/start-mysql.sh" <<'START_MY'
#!/usr/bin/env bash
set -euo pipefail
root="$HOME/.local/risa-sql/mysql"
mysqld --no-defaults --datadir="$root/data" --socket="$root/mysql.sock" \
  --pid-file="$root/mysql.pid" --log-error="$root/server.log" \
  --skip-networking --mysqlx=OFF --secure-file-priv=NULL --local-infile=0 \
  --skip-log-bin --innodb-buffer-pool-size=64M --max-connections=10 --daemonize
mysql --no-defaults --protocol=SOCKET --socket="$root/mysql.sock" -u risa practice -e 'SELECT VERSION();'
START_MY

chmod 700 "$root/start-postgres.sh" "$root/start-mysql.sh"
"$pgbin/initdb" -D "$root/pg/data" --auth-local=trust --auth-host=reject --no-locale --encoding=UTF8
"$pgbin/pg_ctl" -D "$root/pg/data" -l "$root/pg/server.log" -w \
  -o "-c listen_addresses='' -k $root/pg" start
psql -X -v ON_ERROR_STOP=1 -h "$root/pg" -d postgres -c 'CREATE ROLE risa LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE;'
psql -X -v ON_ERROR_STOP=1 -h "$root/pg" -d postgres -c 'CREATE DATABASE practice OWNER risa;'
psql -X -v ON_ERROR_STOP=1 -h "$root/pg" -U risa -d practice -c "CREATE TABLE students (name text, score integer); INSERT INTO students VALUES ('Ada',82),('Ben',65),('Cleo',94);"
"$pgbin/pg_ctl" -D "$root/pg/data" -m fast -w stop

mysqld --no-defaults --initialize-insecure --datadir="$root/mysql/data"
mysqld --no-defaults --datadir="$root/mysql/data" --socket="$root/mysql/mysql.sock" \
  --pid-file="$root/mysql/mysql.pid" --log-error="$root/mysql/server.log" \
  --skip-networking --mysqlx=OFF --secure-file-priv=NULL --local-infile=0 \
  --skip-log-bin --innodb-buffer-pool-size=64M --daemonize
mysql --no-defaults --protocol=SOCKET --socket="$root/mysql/mysql.sock" -u root \
  -e "CREATE DATABASE practice; CREATE USER 'risa'@'localhost' IDENTIFIED BY ''; GRANT ALL PRIVILEGES ON practice.* TO 'risa'@'localhost';"
mysql --no-defaults --protocol=SOCKET --socket="$root/mysql/mysql.sock" -u risa practice \
  -e "CREATE TABLE students (name VARCHAR(100), score INT); INSERT INTO students VALUES ('Ada',82),('Ben',65),('Cleo',94);"
mysqladmin --no-defaults --protocol=SOCKET --socket="$root/mysql/mysql.sock" -u root shutdown

# Confirm both start scripts work, then stop cleanly before taking the snapshot.
"$root/start-postgres.sh"
psql -X -h "$root/pg" -U risa -d practice -c 'SELECT COUNT(*) FROM students;'
"$pgbin/pg_ctl" -D "$root/pg/data" -m fast -w stop
"$root/start-mysql.sh"
mysql --no-defaults --protocol=SOCKET --socket="$root/mysql/mysql.sock" -u risa practice -e 'SELECT COUNT(*) FROM students;'
mysqladmin --no-defaults --protocol=SOCKET --socket="$root/mysql/mysql.sock" -u root shutdown
