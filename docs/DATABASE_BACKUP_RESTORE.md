# PostgreSQL backup and restore

No backup or restore was performed in Phase 28: no disposable PostgreSQL database or `pg_dump`/`pg_restore` executable was available. This procedure must be validated before launch.

1. Select the dedicated staging database and confirm its host/name. Keep credentials in a password file or secret manager, not command history. Check the current Alembic revision:

```sh
python -m alembic current
python -m alembic heads
python -m alembic upgrade head --sql > migration-review.sql
```

2. Create a custom-format backup with the client version recommended by the PostgreSQL server operator. Restrict file permissions and encrypt stored copies:

```sh
pg_dump --format=custom --no-owner --file=talkbuddy-staging.dump --dbname=STAGING_DATABASE_URL
pg_restore --list talkbuddy-staging.dump
```

3. Create a **new, disposable** restore database. Verify its name and URL before restoring; never restore over the active database:

```sh
createdb --maintenance-db=postgres talkbuddy_restore_test
pg_restore --no-owner --dbname=DISPOSABLE_RESTORE_DATABASE_URL talkbuddy-staging.dump
```

4. Point a disposable application instance at the restored database. Check `alembic current`, `/api/health/ready`, a test-only login, and history ownership. Record the backup timestamp, byte size, restore duration, revision, and any errors. Then retire the disposable database through a separately reviewed procedure.

For recovery, stop writes, take a fresh snapshot of the damaged database, restore a verified backup to a replacement database, run consistency checks, and switch the application connection only after approval. An Alembic downgrade may discard data; application rollback should normally keep the schema and use a forward repair or tested restore. Retention, encryption, and off-site copies belong to the database operator's policy.
