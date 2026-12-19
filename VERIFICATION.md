# Phase 1 verification

Local verification was completed on 19 December 2026 using Linux x64, Node.js 24.24, PostgreSQL 17.12, Prisma 7.10.1, Next.js 16.5.3 and headless Chromium. Tests used disposable fictional records.

| Check | Result |
| --- | --- |
| Clean dependency installation from lockfile | Passed |
| Migration into an empty PostgreSQL database | Passed |
| TypeScript and optimized Next.js build | Passed, including a second build from a clean copy |
| HTTP, database and time-handling tests | 9 passed, 0 failed in the production run |
| Concurrent double booking | One request committed. The other received a conflict. |
| Simultaneous attempts to transfer one appointment | One transfer succeeded. The original appointment ID was retained. |
| Forced transaction failure after transfer writes | Original assignment retained. No transfer, notification or audit residue. |
| Unauthorized and cross-branch requests | Denied or filtered. Deactivated doctors lost existing access. |
| Three signed-in browser contexts | The admin booked a visit. The sending doctor transferred it. The recipient saw the schedule update without refresh and opened the inbox item. The admin rescheduled and cancelled the same booking. |
| Browser navigation and forms | Branch creation, multi-branch account creation, doctor edit, patient registration, search, sorting, pagination, change confirmation and sign-out passed. |
| Responsive checks | Dashboard widths of 320, 390, 820, 1024, 1280 and 1440 pixels. All admin directories checked at 390 and 820 pixels. |
| Restricted runtime database role | Provisioned an admin on an empty schema, signed in, created a branch, doctors and a patient, booked, transferred, marked a notification read and changed the password. |
| Backup and recovery | A test archive restored to a separate empty database with 386 appointments, 2 transfers, 44 audit events and 29 notifications. Both overlap constraints were present and no live sessions were restored. |

The browser tests check viewport layout and interactions in Chromium. Physical mobile devices, other browser engines, the Windows helper, the Docker image, systemd scheduling, Nginx configuration and external hosting were not exercised. No external service was deployed.

The installed PostgreSQL driver emits a deprecation warning when Prisma queues queries on one transactional connection. The locked 8.x driver passed the concurrency, rollback and browser tests. Check adapter compatibility before adopting pg 9. The verification run does not certify regulatory compliance, performance at hospital scale or deployment security. Rehearse the site-specific release steps in DEPLOYMENT.md.
