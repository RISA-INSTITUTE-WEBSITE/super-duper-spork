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
  A private cloud backup can also be saved, loaded, explicitly applied or
  deleted. Ten named slots per engine (30 per administrator); local files remain supported.
  The server stores dump text only, never executes it. No automatic persistence.
- SQL-10: actual SQLite EXPLAIN QUERY PLAN. Submit one statement; inspect
  scans/index use without executing the original statement.

DDL, CRUD, joins, aggregates, subqueries, views, indexes and explicit
transactions are supported in the SQLite dialect. Statements execute in order;
an error or output cap stops the remaining batch. Previously committed
changes are not automatically undone. BEGIN/COMMIT/ROLLBACK span runs.

Input limit: 8,000 UTF-8 bytes and encoded transport limit; 32 statements,
50 returned rows per result subject to output budget, 100 characters per
cell, 64 columns, bounded page count and cooperative three-second execution
deadline. CSV is limited to 100 records, 32 columns and the input limit.
Schema is capped at 24 objects, 32 columns and 24 foreign-key entries per
object subject to a metadata budget. SQL dumps are limited to 8,000 UTF-8 bytes
and an encoded size cap. These controls do not constitute a hard browser-wide
memory guarantee. Stop, Reset and reload discard unsaved data.

Database attachment/detachment, extension loading, virtual tables and
non-allowlisted PRAGMAs are blocked. No changes to existing iframe CSP or
administrator-only access. Never enter personal data or credentials.

## Native PostgreSQL and MySQL (SQL-11/12)

The native panel uses separately signed, administrator-owned fifteen-minute
Vercel microVM sessions, shared 17-minute atomic lab lease, one vCPU, no public
ports and deny-all egress. A fixed startup script launches the selected
engine on a private Unix socket, using a restricted practice database role.
No credentials or institutional data are copied into the snapshot. Each
session uses a persistent database-driver connection via a private Unix socket.
BEGIN, COMMIT and ROLLBACK span separate runs. The existing 10-second command
timeout and 24 KB output cap apply. Native logical dumps are limited to 16 KB.
Restore builds a fresh database with a separate restricted role, then switches
the broker connection only after successful execution and a clean reconnect.
Failed restores preserve the original connection and database. Retired generated
databases are cleaned up best-effort; the microVM expires after 15 minutes.
The initial seed database remains until expiry. MySQL routines/events and some
engine-specific objects are not guaranteed to round-trip. Use fictional data only.

Provisioning: install distro-signed PostgreSQL, MySQL, python3-psycopg2 and
python3-pymysql packages in a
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

A refreshed clean runtime snapshot is configured for the feature-branch preview
and production. Its recorded expiry is 31 December 2026 at 22:49 UTC
(1 January 2027 00:49 SAST); refresh and patch before expiry. Actual authenticated
website acceptance remains pending. Migration 20261201225100 was applied to the
RISA Supabase project after isolated ownership and capacity tests passed.
Anonymous reads and reservation calls are denied; backup rows enforce owner and
administrator RLS. Session expiry clears the client session controls.

Unit and browser tests cover query transport, editor and native controls,
SQLite transactions, schema, CSV, plans, backup restoration and reset. Final CI is required
before merge.

## Persistence release

Migration 20261201231026 adds named engine/slot projects and copies legacy SQLite
backups into slot one without deleting them. RLS denies anonymous, learner and
cross-owner access. The database constrains each engine to ten slots and each
stored dump to 16 KB; SQLite's runtime transport is limited to 8 KB.

Both real engines passed isolated broker tests for separate-command transactions,
backup/restore, failed restore preservation, removal of unrelated tables, and
repeated restores with deny-all networking. The driver-enabled snapshot is
configured for the feature preview; production must use that snapshot before
merging this release. Snapshot renewal and authenticated website acceptance
remain required. SQL dumps are not executed in Supabase.
