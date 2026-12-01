# SQL terminal — administrator preview

Open Administration Centre → Labs → Practical Workspace → Database.

The terminal runs SQLite through the existing isolated Pyodide worker. The
runtime downloads its versioned SQLite package on demand. No query is sent
to the RISA server, Supabase or a production database. Every mounted SQL
terminal has its own in-memory database seeded with fictional students.

Use Run SQL or Ctrl/Command+Enter. SQL supports DDL, CRUD, joins, aggregates,
subqueries, views, constraints, indexes and explicit transactions in the
SQLite dialect. Multiple statements run in order; an error stops the batch.
Earlier committed changes are not automatically undone. BEGIN, COMMIT and
ROLLBACK work across runs. The editor and database survive workspace tab
changes; Stop, Reset database, reload or runtime failure discard the session.

Limits: 2,000 input characters, 32 statements, 50 displayed rows per result,
100 characters per cell, 64 columns, 200,000 bytes per SQLite value/row,
a bounded main database page count and a three-second cooperative execution
deadline. The parent runtime also limits execution and output. These are
educational resource controls, not a strict browser-wide memory guarantee.

Database attachment/detachment, extension loading, virtual tables and
non-allowlisted PRAGMAs are blocked. The iframe retains its opaque origin
and existing restricted network policy. Do not enter real student records,
credentials or confidential information. No learner access change is made.

This is SQLite, not PostgreSQL, MySQL or a remote database administration
console. Durable storage, CSV import/export, schema browser, query history,
query plans and additional SQL dialects are future enhancements.

Browser tests cover real execution, joins, transaction rollback, tab
persistence, attachment denial, Unicode, errors and reset. Unit tests cover
query quoting and transport bounds. Hosted CI and real-browser acceptance
are required before merging.
