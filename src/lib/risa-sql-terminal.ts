// SQL is supplied as a quoted string, never interpolated as executable Python.
// The existing opaque-origin worker owns the database for this studio only.
export const sqlInputLimit = 2000;

const sqliteProgram = `import json as _sql_json
import sqlite3 as _sql
import time as _clock

def _sql_authorize(action, first, second, database, trigger):
    if action in (_sql.SQLITE_ATTACH, _sql.SQLITE_DETACH,
                  _sql.SQLITE_CREATE_VTABLE, _sql.SQLITE_DROP_VTABLE):
        return _sql.SQLITE_DENY
    if action == _sql.SQLITE_PRAGMA:
        allowed = ('table_info', 'table_xinfo', 'index_list', 'index_info',
                   'foreign_key_list', 'database_list')
        if first.lower() not in allowed:
            return _sql.SQLITE_DENY
    if action == _sql.SQLITE_FUNCTION:
        if (second or '').lower() in ('load_extension', 'readfile', 'writefile'):
            return _sql.SQLITE_DENY
    return _sql.SQLITE_OK

def _sql_create():
    db = _sql.connect(':memory:', isolation_level=None)
    db.execute('PRAGMA foreign_keys = ON')
    db.execute('PRAGMA trusted_schema = OFF')
    db.execute('PRAGMA temp_store = MEMORY')
    db.execute('PRAGMA max_page_count = 2048')
    db.setlimit(_sql.SQLITE_LIMIT_LENGTH, 200000)
    db.setlimit(_sql.SQLITE_LIMIT_COLUMN, 64)
    db.setlimit(_sql.SQLITE_LIMIT_SQL_LENGTH, 12000)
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
        if cursor.rowcount >= 0:
            print(str(cursor.rowcount) + ' rows affected')
        else:
            print('Statement completed.')
        return
    print(' | '.join(_sql_cell(column[0]) for column in cursor.description))
    rows = cursor.fetchmany(51)
    for row in rows[:50]:
        print(' | '.join(_sql_cell(value) for value in row))
    print('50+ rows (limited)' if len(rows) > 50 else str(len(rows)) + ' rows')

def _sql_run(db, source):
    statements = list(_sql_statements(source))
    if len(statements) > 32:
        print('SQL error: maximum 32 statements per run.')
        return
    deadline = _clock.monotonic() + 3
    db.set_progress_handler(lambda: int(_clock.monotonic() > deadline), 1000)
    try:
        for statement in statements:
            cursor = db.execute(statement)
            try:
                _sql_result(cursor)
            finally:
                cursor.close()
    except (_sql.Error, ValueError, OverflowError) as error:
        print('SQL error: ' + str(error)[:500])
    finally:
        db.set_progress_handler(None, 0)

if '_risa_sql_database' not in globals():
    _risa_sql_database = _sql_create()
`;

export function buildSqlProgram(source: string): string {
  if (!source.trim() || source.length > sqlInputLimit) {
    return "";
  }
  // JSON string literals are compatible with Python string quoting. Escaping
  // non-ASCII code units additionally protects against malformed JS surrogates.
  const literal = JSON.stringify(source).replace(
    /[\u007f-\uffff]/g,
    (char) => "\\u" + char.charCodeAt(0).toString(16).padStart(4, "0"),
  );
  return (
    sqliteProgram +
    "\n_sql_run(_risa_sql_database, _sql_json.loads(" +
    JSON.stringify(literal) +
    "))\n"
  );
}
