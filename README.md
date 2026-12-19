# Careflow

Phase 1 hospital scheduling for Super Admins and doctors. This source package contains the Next.js App Router application, PostgreSQL schema and migration, an isolated local demo, automated tests and deployment tools. “Careflow” is a working name.

## Try it locally

Use Node.js 24 LTS with npm, a modern browser and a regular user account. Unzip the entire folder before starting. The first installation downloads dependencies. The local demo uses a temporary PostgreSQL 17 cluster bound to the loopback interface. It needs no external database, database password or cloud account.

On Windows, double-click **Start-Demo.cmd**. On macOS, Linux or Windows you can also open a terminal in the directory containing `package.json` and run

```sh
npm ci
npm run demo
```

Open [http://127.0.0.1:3000](http://127.0.0.1:3000) when the terminal reports that Careflow is ready. Choose a demo account, then select **Sign in**. The demo is fictional and resets on restart. Use Ctrl+C in the terminal to stop it. Do not enter real patient data in demo mode.

| Account | Email | What to try |
| --- | --- | --- |
| Super Admin | admin@example.test | Branches, doctor accounts, patient registration, booking, outcomes, transfers and audit history |
| Dr. Asha Rao | asha@example.test | Today’s patients, upcoming appointments and handoffs at two branches |
| Dr. Kavin Raj | kavin@example.test | Incoming transfers and notifications at RS Puram |

The shared local demo password is `Careflow-Demo-27`. The login shortcuts fill the form for you. Deployment starts with an empty database and a separately provisioned administrator.

### Verify a handoff in two windows

1. Sign in as Dr. Asha in one browser profile and as Dr. Kavin in a private window or a different profile. Tabs in the same profile share a login.
2. Open an upcoming RS Puram appointment on Dr. Asha’s dashboard. Select **Transfer appointment**. If the clinic is closed today, choose a future scheduled visit.
3. Pick Dr. Kavin or another available doctor, enter an optional reason, review the selection and confirm. The list omits doctors who are already booked.
4. Check the sending doctor’s schedule and transfer history. The receiving doctor can open the same visit from the bell. The appointment number and time stay unchanged.
5. Sign in as Super Admin to inspect **Transfer history** and **Audit history**. Use the appointment list to edit, cancel or close the booking.

## Scheduling choices

- A Super Admin registers patients and doctors, creates or updates bookings, records outcomes and manages branches. A doctor can read assigned patient and appointment data, see relevant transfers, change their own password and transfer a scheduled appointment at an authorized branch.
- Transfers keep the branch and time. For a change of location the administrator can reschedule to another branch where that doctor is assigned. No cross-branch doctor transfer is enabled.
- Each branch has a time zone. New branches default to Asia/Kolkata. The form defaults to a 30-minute slot and allows 5–480 minutes. Appointments are stored as UTC instants. Schedule dates and the boundary for “today” use each branch’s clock. The greeting, notification timestamps and log timestamps use the viewer’s clock.
- A doctor or patient cannot have two non-cancelled appointments at the same instant, including visits at different branches. Adjacent times are allowed. Only scheduled bookings can change. An ended visit must be rescheduled before transfer. Administrators can mark a visit complete or no-show after it starts.
- A match on normalized name, date of birth and phone blocks an exact duplicate. Patient numbers come from a PostgreSQL sequence. Numbers can have gaps.
- Pending bookings block branch deactivation, doctor deactivation and removal of the corresponding assignment. Close or reassign those bookings first.
- Scheduled, completed, cancelled and no-show are the four appointment states. Transfers are separate, append-only records. Dashboard appointment totals and the single activity chart omit cancellations.
- The visual reference supplies the black navigation rail, white surfaces, illustrated welcome panel, three appointment cards, line chart and right column. Demo portraits are illustrative. Live accounts use initials.

## UI demo without a database (Vercel)

Deploy the repository to Vercel without setting any environment variables. When `DATABASE_URL` is absent the app runs as a UI demo: sample data is kept in each visitor's browser (localStorage), is not shared between devices and resets daily. The demo accounts and password above work there. Do not enter real patient data.

## Build and verify

```sh
npm ci
npm run typecheck
npm run build
npx playwright install chromium
npm run verify
```

`npm run verify` launches the production build with its own local PostgreSQL cluster, applies the migration, seeds fictional data, runs API and browser checks and shuts down. It ignores external database credentials for the cluster. Set `CHROME_BIN` to an installed Chromium executable to skip the browser download. For the database and HTTP checks alone run `npm run verify -- --skip-ui`. Ports 3197 and 55440 are used for verification. Override `DEMO_PORT` and `DEMO_DB_PORT` to use different ports. The ordinary demo uses ports 3000 and 55439.

If the first start fails, check the Node version, free ports, database binary support for the operating system and available disk space. The embedded database cannot start as root. On hosts that restrict native binaries, use a separately provisioned PostgreSQL server as described in [DEPLOYMENT.md](DEPLOYMENT.md). A source installation needs the complete development dependency set to build and migrate.

## Project guide

| Location | Responsibility |
| --- | --- |
| `src/app` | App Router entry, styles, protected HTTP handlers and login dispatch |
| `src/components` | Role-based screens, search, tables, forms, inline artwork and shadcn-style components built with Radix primitives |
| `src/server/auth.ts` | Passwords, sessions, sign-in throttling and role checks |
| `src/server/directory.ts` | Branch, doctor, assignment and patient administration |
| `src/server/queries.ts` | Scoped reads, searches, calendars, notifications and audit queries |
| `src/server/scheduling.ts` | Book, reschedule, change status and transfer |
| `src/server/events.ts` | Durable inbox, audit writes and post-commit refresh events |
| `src/server/validation.ts` | Zod schemas and request limits |
| `src/lib` | Typed browser contracts and shared formatting |
| `scripts/server.ts` | Node host for Next.js, PostgreSQL LISTEN and authenticated WebSockets |
| `prisma` | Schema, migration, overlap constraints and history protection |
| `ops` | Restricted runtime grants, reverse proxy, scheduled backups and recovery checks |
| `tests` | HTTP, database, concurrency, permission, browser and responsive checks |

Read [DEPLOYMENT.md](DEPLOYMENT.md) for persistent setup, hosting and recovery. [VERIFICATION.md](VERIFICATION.md) lists the release checks and remaining site-specific work.
