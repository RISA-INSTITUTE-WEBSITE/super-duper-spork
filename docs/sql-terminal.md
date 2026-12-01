# SQL terminal — administrator preview

Open Administration Centre → Labs → Practical Workspace → Database.

## SQLite studio

The SQLite terminal uses the existing opaque-origin Pyodide worker. It has
no connection to institutional databases. Each mounted workspace owns a
fictional in-memory practice database.

- SQL-02/03: lexical syntax-colour preview and prefix-based keyword/actual
  schema completions. These are not a full SQL parser or language server.
- SQL-04/06: bounded table/view and column explorer, primary keys and
  foreign-key relationship cards. Relationships are a compact diagram,
  not an interactive graphical modelling canvas.
- SQL-05: structured query results with sortable, filterable tables and a
  text transcript.
- SQL-07: CSV import into a new csv_import table with text columns, and
  formula-neutralized CSV export of the bounded displayed result.
- SQL-08: in-session last 30 unique queries; local SQL script open/save.
- SQL-09: explicit local SQL dump download and restore into a fresh
  candidate database with foreign-key validation. Failed restore preserves
  the previous database. Temporary tables and uncommitted work are not saved.
  This preview is limited to small project files; no cloud backup or automatic
  persistence is introduced.
- SQL-10: actual SQLite EXPLAIN QUERY PLAN. Submit one statement; inspect
  scans/index use without executing the original statement.

DDL, CRUD, joins, aggregates, subqueries, views, indexes and explicit
transactions are supported in the SQLite dialect. Statements execute in order;
an error or output cap stops the remaining batch. Previously committed
changes are not automatically undone. BEGIN/COMMIT/ROLLBACK span runs.

Input limit: 2,000 characters and encoded transport limit; 32 statements,
50 returned rows per result subject to output budget, 100 characters per
cell, 64 columns, bounded page count and cooperative three-second execution
deadline. CSV is limited to 100 records, 32 columns and the input limit.
Schema is capped at 24 objects, 32 columns and 24 foreign-key entries per
object subject to a metadata budget. SQL dumps are limited to 2,000 characters
and an encoded size cap. These controls do not constitute a hard browser-wide
memory guarantee. Stop, Reset and reload discard unsaved data.

Database attachment/detachment, extension loading, virtual tables and
non-allowlisted PRAGMAs are blocked. No changes to existing iframe CSP or
administrator-only access. Never enter personal data or credentials.

## Native PostgreSQL and MySQL (SQL-11/12)

The native panel uses separately signed, administrator-owned five-minute
Vercel microVM sessions, shared atomic lab capacity, one vCPU, no public
ports and deny-all egress. A fixed startup script launches the selected
engine on a private Unix socket, using a restricted practice database role.
No credentials or institutional data are copied into the snapshot. Each
execution opens a new CLI connection; transactions must be in one batch.
The existing 10-second command timeout and 24 KB output cap apply. Native
sessions are ephemeral; SQLite project files are not native database backups.

Provisioning: install distro-signed PostgreSQL and MySQL packages in a
clean preparation VM, then run scripts/runtime/prepare-native-sql.sh as
the unprivileged sandbox user. Stop the engines cleanly and take a snapshot.
Restore it with deny-all networking and no exposed ports, verify both
engines and restricted privileges, and configure the server-only
RISA_NATIVE_SQL_SNAPSHOT_ID variable. Refresh the snapshot and update the
environment before expiry; no perpetual snapshot is assumed.

On 1 December 2026, PostgreSQL 18.6 and MySQL 8.4.13 were installed from
Ubuntu packages, seeded with three fictional rows and tested after restoring
a snapshot with deny-all networking. Both supported create/insert/query
across client invocations and denied creation of privileged users. No
database TCP listeners were exposed. The test VM was stopped.

Snapshot configured for the feature-branch Vercel preview only. Its recorded
expiry is 8 December 2026 at 22:25 UTC (9 December 00:25 SAST). Production
configuration, snapshot renewal policy and actual authenticated website
acceptance remain pending. No production deployment is requested here.

Unit and browser tests cover query transport, editor and native controls,
SQLite transactions, schema, CSV, plans and reset. Final CI is required
before merge.
