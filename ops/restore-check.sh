#!/bin/sh
set -eu
: "${PGDATABASE:?Use a new database name ending in _recovery}"
case "$PGDATABASE" in
  *[!A-Za-z0-9_]*|"") echo "Invalid database name" >&2; exit 1 ;;
  *_recovery) ;;
  *) echo "Only an empty *_recovery database can be used" >&2; exit 1 ;;
esac
file="${1:?Pass the archive path}"
test -r "$file"
count=$(psql -XAt -v ON_ERROR_STOP=1 -c "SELECT count(*) FROM pg_tables WHERE schemaname NOT IN ('pg_catalog','information_schema')")
test "$count" = "0" || { echo "Refusing to restore into a nonempty database" >&2; exit 1; }
pg_restore --exit-on-error --single-transaction --no-owner --no-privileges -d "$PGDATABASE" "$file"
psql -X -v ON_ERROR_STOP=1 <<'SQL'
DO $$
BEGIN
  IF EXISTS (SELECT FROM "Session") THEN RAISE EXCEPTION 'restored live session'; END IF;
  IF (SELECT count(*) FROM pg_constraint WHERE conname IN ('doctor_schedule','patient_schedule')) <> 2 THEN
    RAISE EXCEPTION 'missing exclusion constraints';
  END IF;
  IF EXISTS (SELECT FROM "AppointmentTransfer" t LEFT JOIN "Appointment" a ON a.id=t."appointmentId" WHERE a.id IS NULL) THEN
    RAISE EXCEPTION 'dangling transfer';
  END IF;
END
$$;
SELECT (SELECT count(*) FROM "Branch") AS branches, (SELECT count(*) FROM "Doctor") AS doctors,
       (SELECT count(*) FROM "Patient") AS patients, (SELECT count(*) FROM "Appointment") AS visits,
       (SELECT count(*) FROM "AppointmentTransfer") AS transfers, (SELECT count(*) FROM "AuditLog") AS history,
       (SELECT count(*) FROM "Notification") AS notifications;
SQL
