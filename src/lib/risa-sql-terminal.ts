// SQL is supplied as a quoted string, never interpolated as executable Python.
// The existing opaque-origin worker owns the database for this studio only.
export const sqlInputLimit = 8000;

const sqliteProgram = `import json as _sql_json
import sqlite3 as _sql
import time as _clock
import base64 as _sql_base64
import csv as _csv
import io as _io

def _sql_authorize(action, first, second, database, trigger):
    if action in (_sql.SQLITE_ATTACH, _sql.SQLITE_DETACH,
                  _sql.SQLITE_CREATE_VTABLE, _sql.SQLITE_DROP_VTABLE):
        return _sql.SQLITE_DENY
    if action == _sql.SQLITE_PRAGMA:
        allowed = ('table_info', 'table_xinfo', 'index_list', 'index_info',
                   'foreign_key_list', 'database_list')
        if (first or '').lower() not in allowed:
            return _sql.SQLITE_DENY
    if action == _sql.SQLITE_FUNCTION:
        if (second or '').lower() in ('load_extension', 'readfile', 'writefile'):
            return _sql.SQLITE_DENY
    return _sql.SQLITE_OK

def _sql_create(seed=True):
    db = _sql.connect(':memory:', isolation_level=None)
    db.execute('PRAGMA foreign_keys = ON')
    db.execute('PRAGMA trusted_schema = OFF')
    db.execute('PRAGMA temp_store = MEMORY')
    db.execute('PRAGMA max_page_count = 2048')
    db.setlimit(_sql.SQLITE_LIMIT_LENGTH, 200000)
    db.setlimit(_sql.SQLITE_LIMIT_COLUMN, 64)
    db.setlimit(_sql.SQLITE_LIMIT_SQL_LENGTH, 12000)
    if seed:
        db.executescript("""
            CREATE TABLE students (name TEXT NOT NULL, score INTEGER NOT NULL);
            INSERT INTO students VALUES ('Ada', 82), ('Ben', 65), ('Cleo', 94);
        """)
    db.set_authorizer(_sql_authorize)
    return db

def _sql_statements(source):
    statement = ''
    for char in source:
        statement += char
        if char == ';' and _sql.complete_statement(statement):
            yield statement
            statement = ''
    if statement.strip():
        yield statement

def _sql_cell(value):
    if value is None:
        return 'NULL'
    if isinstance(value, bytes):
        return '<BLOB ' + str(len(value)) + ' bytes>'
    text = str(value).replace(chr(10), ' ').replace(chr(13), ' ')
    return text[:100] + ('…' if len(text) > 100 else '')

def _sql_result(cursor):
    if cursor.description is None:
        count = cursor.rowcount
        return {'message': str(count) + ' rows affected' if count >= 0 else 'Statement completed.'}
    columns = [_sql_cell(c[0]) for c in cursor.description]
    rows = []
    clipped = False
    size = 0
    for row in cursor.fetchmany(51):
        cells = [_sql_cell(value) for value in row]
        size += len(_sql_json.dumps(cells))
        if len(rows) >= 50 or size > 5000:
            clipped = True
            break
        rows.append(cells)
    return {'columns': columns, 'rows': rows, 'clipped': clipped}

def _sql_schema(db):
    result = []
    tables = db.execute("SELECT name, type FROM sqlite_schema WHERE type IN ('table','view') AND name NOT LIKE 'sqlite_%' ORDER BY name LIMIT 24").fetchall()
    for name, kind in tables:
        columns = [(row[1], row[2], row[5]) for row in db.execute('PRAGMA table_info(' + _sql_identifier(name) + ')').fetchmany(32)]
        foreign = [(row[3], row[2], row[4]) for row in db.execute('PRAGMA foreign_key_list(' + _sql_identifier(name) + ')').fetchmany(24)]
        item = {'name': name, 'kind': kind, 'columns': columns, 'foreign': foreign}
        if len(_sql_json.dumps(result + [item])) > 4000:
            break
        result.append(item)
    return result

def _sql_identifier(name):
    return '"' + name.replace('"', '""') + '"'

def _sql_import(db, text):
    if db.in_transaction:
        raise ValueError('Commit or roll back before CSV import.')
    rows = list(_csv.reader(_io.StringIO(text), strict=True))
    if not rows or len(rows) > 101 or not 1 <= len(rows[0]) <= 32:
        raise ValueError('CSV requires headers, at most 100 records and 32 columns.')
    headers = rows[0]
    if any(not h.strip() or len(h) > 64 or '\\x00' in h for h in headers):
        raise ValueError('CSV headers must be nonempty and at most 64 characters.')
    if len({h.casefold() for h in headers}) != len(headers):
        raise ValueError('CSV headers must be unique.')
    if any(len(row) != len(headers) for row in rows[1:]):
        raise ValueError('CSV row width differs from headers.')
    db.execute('BEGIN')
    try:
        db.execute('CREATE TABLE csv_import (' + ', '.join(_sql_identifier(h) + ' TEXT' for h in headers) + ')')
        db.executemany('INSERT INTO csv_import VALUES (' + ','.join('?' for h in headers) + ')', rows[1:])
        db.execute('COMMIT')
    except BaseException:
        db.execute('ROLLBACK')
        raise
    return {'message': str(len(rows) - 1) + ' rows imported into csv_import'}

def _sql_restore(db, text):
    if db.in_transaction:
        raise ValueError('Commit or roll back before restoring a project.')
    candidate = _sql_create(False)
    # iterdump may order child tables before parents. Check all constraints
    # after restoring into a new connection, before replacing the old one.
    candidate.set_authorizer(None)
    candidate.execute('PRAGMA foreign_keys = OFF')
    candidate.set_authorizer(_sql_authorize)
    deadline = _clock.monotonic() + 3
    candidate.set_progress_handler(lambda: int(_clock.monotonic() > deadline), 1000)
    try:
        candidate.executescript(text)
        if candidate.in_transaction:
            raise ValueError('Incomplete project transaction.')
        candidate.set_authorizer(None)
        if candidate.execute('PRAGMA foreign_key_check').fetchone():
            raise ValueError('Project contains invalid foreign keys.')
        candidate.execute('PRAGMA foreign_keys = ON')
        candidate.set_authorizer(_sql_authorize)
        candidate.set_progress_handler(None, 0)
    except BaseException:
        candidate.close()
        raise
    db.set_progress_handler(None, 0)
    db.close()
    return candidate

def _sql_dump(db):
    if db.in_transaction:
        raise ValueError('Commit or roll back before saving a project.')
    dump = ''
    # Python's trusted dump implementation uses internal PRAGMAs. No user
    # statement is evaluated while the authorizer is temporarily disabled.
    db.set_authorizer(None)
    try:
        for line in db.iterdump():
            dump += line + chr(10)
            if len(dump.encode('utf-8')) > 8000 or len(_sql_json.dumps(dump)) > 12000:
                raise ValueError('Project exceeds the 8 KB SQLite snapshot limit.')
    finally:
        db.set_authorizer(_sql_authorize)
    return dump

def _sql_run(db, source, mode):
    global _risa_sql_database
    started = _clock.monotonic()
    results = []
    response = {'results': results}
    deadline = _clock.monotonic() + 3
    db.set_progress_handler(lambda: int(_clock.monotonic() > deadline), 1000)
    try:
        if mode == 'import':
            results.append(_sql_import(db, source))
        elif mode == 'save':
            response['project'] = _sql_dump(db)
            results.append({'message': 'Project ready to download.'})
        elif mode == 'restore':
            _risa_sql_database = _sql_restore(db, source)
            db = _risa_sql_database
            results.append({'message': 'Project restored.'})
        else:
            statements = list(_sql_statements(source))
            if len(statements) > 32:
                raise ValueError('Maximum 32 statements per run.')
            if mode == 'plan':
                if len(statements) != 1:
                    raise ValueError('Explain requires exactly one statement.')
                statements = ['EXPLAIN QUERY PLAN ' + statements[0]]
            for statement in statements:
                cursor = db.execute(statement)
                try:
                    result = _sql_result(cursor)
                    if len(_sql_json.dumps(results + [result])) > 9000:
                        results.append({'message': 'Output limit reached; remaining statements not executed.'})
                        break
                    results.append(result)
                finally:
                    cursor.close()
    except (_sql.Error, ValueError, OverflowError, _csv.Error) as error:
        results.append({'message': 'SQL error: ' + str(error)[:500]})
    finally:
        db.set_progress_handler(None, 0)
    try:
        response['schema'] = _sql_schema(db)
    except _sql.Error:
        response['schema'] = []
    response['elapsedMs'] = round((_clock.monotonic() - started) * 1000, 2)
    response['transaction'] = 'active' if db.in_transaction else 'idle'
    print('RISA_SQL_RESULT:' + _sql_json.dumps(response))

if '_risa_sql_database' not in globals():
    _risa_sql_database = _sql_create()
`;

export type SqlMode = "query" | "plan" | "import" | "save" | "restore";

export function buildSqlProgram(source: string, mode: SqlMode = "query"): string {
  if ((!source.trim() && mode !== "save") || source.length > sqlInputLimit) {
    return "";
  }
  // Base64 preserves Unicode without doubling JSON escaping or executing input.
  const bytes = new TextEncoder().encode(source);
  if (bytes.length > sqlInputLimit) {
    return "";
  }
  const literal = btoa(String.fromCharCode(...bytes));
  const program =
    sqliteProgram +
    "\n_sql_run(_risa_sql_database, _sql_base64.b64decode(" +
    JSON.stringify(literal) +
    ").decode('utf-8'), " +
    JSON.stringify(mode) +
    ")\n";
  return program.length <= 20_000 ? program : "";
}
