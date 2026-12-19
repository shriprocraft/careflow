# Persistent deployment

Careflow runs as a long-lived Node.js process with a PostgreSQL database. The process hosts Next.js, an authenticated WebSocket endpoint and a PostgreSQL listener. Deploy the supplied server behind an HTTPS proxy that supports WebSocket upgrades.

## 1. Prepare the environment

Use a private PostgreSQL 17 database with UTF-8 encoding, a separate migration owner, a restricted runtime login and a backup identity. Enable `btree_gist` in that database or allow the migration owner to install it. The checked-in migration adds exclusion constraints, a patient-number sequence and triggers that make audit and transfer records append-only. Use the migration for new databases. An ORM schema push would omit those protections.

Use Node.js 24 LTS. From the project root, run

```sh
npm ci
npm run build
```

Use the environment variable names in `.env.example`. Inject production values from the host’s secret store. A private `.env` is supported on a developer workstation. The example contains placeholder credentials.

| Setting | Purpose |
| --- | --- |
| `APP_ORIGIN` | Exact browser origin, such as `https://appointments.example.org`, without a trailing slash. HTTP is accepted for loopback testing. |
| `DATABASE_URL` | PostgreSQL connection string for the restricted application user. Use a private network and a connection with validated TLS for a remote database. |
| `MIGRATION_URL` | A direct database URL with schema privileges supplied only to the migration job. |
| `LISTEN_URL` | Optional direct PostgreSQL connection when `DATABASE_URL` uses transaction pooling. LISTEN needs a long-lived session. |
| `BIND_HOST`, `PORT` | Defaults are `127.0.0.1` and `3000`. The image binds to `0.0.0.0` inside the container. |
| `TRUST_PROXY` | Use `yes` only behind a controlled proxy that replaces `X-Real-IP` and blocks direct client access. |
| `DB_POOL_SIZE` | Defaults to 10 per Prisma pool. Account for the HTTP process, WebSocket authentication pool, listener, replicas and maintenance connections. |
| `NODE_ENV` | Set to `production` on the running host. Leave `LOCAL_DEMO` unset. |

## 2. Migrate and restrict access

Take a verified backup before updating an existing installation. Run the migration once per release with `MIGRATION_URL` supplied to that job. Use PostgreSQL client environment settings for `psql` to target the same database as the migration owner.

```sh
npm run db:deploy
psql -X -v ON_ERROR_STOP=1 -v runtime_role=careflow_app -f ops/grants.sql
```

The role name can be changed in the command. Create that login in PostgreSQL first. Keep it separate from the table owner. Verify that it cannot create objects in the public schema and has no inherited administrative privileges. The runtime role can update only the read timestamp on notifications. The administrator-creation script needs the runtime connection and its generated Prisma client.

## 3. Provision the first Super Admin

Supply `ADMIN_NAME`, `ADMIN_EMAIL` and a unique `ADMIN_PASSWORD` of 12–128 characters to a one-time operator process. Use the runtime database URL. Run

```sh
npm run admin
```

Remove the bootstrap variables after this process finishes. The script creates a new account and records the action. An existing email is rejected. There is no production default password. Keep administrator creation under operator control. The in-app doctor form supports creating accounts, changing branch assignments, deactivation and password resets. Distribute initial credentials privately and have the recipient change the password from the profile menu.

## 4. Start the application

```sh
npm start
```

The entry point is `scripts/server.ts`. Configure the process manager for restart and graceful termination. Endpoint `/healthz` checks the database connection. Route `/live` handles WebSocket upgrades. `ops/reverse-proxy.conf` is an example for an existing Nginx HTTPS server. Restrict the backend port to the proxy. Disable caching of authenticated responses, remove request bodies, credentials and search query strings from logs, and collect service failures and backup failures through restricted monitoring.

An optional Dockerfile provides a build stage and a non-root runtime stage. The migration runs as a separate release job. Run the following commands only after creating the database and providing a protected runtime environment file outside the source tree.

```sh
docker build -t careflow:1.0 .
docker run --name careflow --restart unless-stopped --env-file /etc/careflow/runtime.env -p 127.0.0.1:3000:3000 careflow:1.0
```

Set `BIND_HOST=0.0.0.0` inside the container. Keep the external port mapped to loopback if Nginx runs on the same host.

## 5. Back up and recover

The supplied job takes a PostgreSQL custom-format backup, excludes active session and login throttle rows, checks that the archive catalogue is readable and renames the temporary file on success. Contents include sensitive patient records and account password hashes. Use an encrypted, access-controlled destination. Arrange off-site copies and the hospital’s chosen retention period on the storage service. The script never deletes earlier backups.

1. Install version-matched PostgreSQL client utilities. Use a dedicated operating system account named `careflow-backup`. Give its database identity read access to the schema, tables and sequence it needs.
2. Copy `ops/backup.sh` to `/opt/careflow/ops/backup.sh` with execute permission. Use `ops/backup.env.example` to prepare `/etc/careflow/backup.env`. Restrict the environment file and PostgreSQL password file to the backup operator. Ensure the configured backup mount is present, private and writable.
3. Install `ops/careflow-backup.service` and `ops/careflow-backup.timer` under `/etc/systemd/system`. The example runs daily at 02:10 UTC, with up to two minutes of jitter. Run as a host administrator

```sh
systemctl daemon-reload
systemctl start careflow-backup.service
systemctl enable --now careflow-backup.timer
systemctl list-timers careflow-backup.timer
```

4. Check the first archive and the job logs. Alert on failure or stale backups. A managed scheduler can run the same job.
5. Regularly rehearse recovery in a separate environment. Use an empty database with a name ending in `_recovery`, the appropriate owner and permission to install the extension. Set PostgreSQL client variables to that recovery environment. For example, on a POSIX shell

```sh
createdb careflow_recovery
PGDATABASE=careflow_recovery ops/restore-check.sh /secure/path/to/backup.dump
```

The recovery script refuses a populated database and restores the archive in a single transaction. It checks that sessions were excluded, verifies both schedule exclusions, checks transfers for missing appointments and prints key row counts. Compare counts with source backup records, reapply grants and run a private sign-in and booking rehearsal before directing traffic to a restored database. Protect and retire temporary recovery environments according to the site’s retention policy.

## 6. Release checks

Before using real patient information, verify the organization’s privacy and retention requirements, access policy, TLS and proxy settings, session expiry, external backup protection and a restore on the actual hosting platform. Test current and future booking dates for every branch time zone. Check real-time delivery with two separate browser profiles. Review the load profile on the intended hardware, particularly memory during simultaneous sign-ins.

## Interface and data behavior

Protected HTTP operations require a valid database-backed session. Writes also require a matching Origin, JSON content type and `X-Careflow: 1`. Login limits are stored centrally. Session cookies are HttpOnly and SameSite Strict. HTTPS uses a Secure cookie with a `__Host-` prefix. Sessions expire after eight hours. Password changes revoke all sessions for that user. Passwords use salted scrypt. Sessions store a digest of a random token.

| Method and resource | Operation |
| --- | --- |
| `POST /api/auth/login`, `POST /api/auth/logout`, `POST /api/auth/password` | Account access |
| `GET /api/me`, `GET /api/dashboard` | Current identity and role-specific dashboard |
| `GET /api/branches`, `GET /api/doctors`, `GET /api/patients` | Authorized directory reads. Doctors get branch-scoped access and use the eligible list for transfers. |
| `GET /api/patients/{id}` | Recheck patient access before returning details |
| `POST /api/{directory}`, `PATCH /api/{directory}/{id}` | Super Admin directory changes. Updates carry the last `updatedAt` timestamp. |
| `GET /api/appointments`, `GET /api/appointments/{id}` | Scoped schedule and detail reads |
| `POST /api/appointments`, `PATCH /api/appointments/{id}` | Book or reschedule |
| `PATCH /api/appointments/{id}/status` | Record cancellation, completion or no-show |
| `GET /api/appointments/{id}/eligible`, `POST /api/appointments/{id}/transfer` | List eligible same-branch doctors and transfer the existing visit |
| `GET /api/transfers`, `GET /api/audit` | Scoped transfer history and administrative audit history |
| `GET /api/notifications`, `PATCH /api/notifications/{id}/read` | Personal inbox and read state |

Appointment writes after creation carry `revision`. The server locks the record, checks the current assignment, slot and status, and commits all dependent writes together. A successful transfer increments the revision and appends one transfer. It creates an inbox entry for the receiver and an administrative transfer notice. PostgreSQL signals a refresh to the original and receiving doctors and administrators after commit. No patient names or appointment details are sent over the WebSocket. Clients reload authorized data on reconnect and poll while disconnected. The durable inbox remains available across restarts.

The API returns validation errors as 400, authentication failures as 401, permission failures as 403, unavailable scoped records as 404, conflicts as 409 and throttling as 429. Consult `src/server/validation.ts` and `tests/workflows.test.ts` for exact request bodies and examples.

## Implementation references

- [OWASP password storage guidance](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html)
- [OWASP session management guidance](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html)
- [PostgreSQL range constraints](https://www.postgresql.org/docs/current/rangetypes.html)
- [Next.js Content Security Policy](https://nextjs.org/docs/app/guides/content-security-policy)
- [Prisma PostgreSQL adapter](https://www.prisma.io/docs/orm/v7/core-concepts/supported-databases/postgresql)
