-- Run as the migration owner with psql -v runtime_role=careflow_app.
-- Create this dedicated login with your secrets manager first.
GRANT USAGE ON SCHEMA public TO :"runtime_role";
GRANT SELECT, INSERT, UPDATE ON "User","Branch","Doctor","DoctorBranch","Patient","Appointment" TO :"runtime_role";
GRANT SELECT, INSERT ON "AppointmentTransfer","AuditLog" TO :"runtime_role";
GRANT SELECT, INSERT, UPDATE ("readAt") ON "Notification" TO :"runtime_role";
GRANT SELECT, INSERT, UPDATE, DELETE ON "Session","LoginLimit" TO :"runtime_role";
GRANT USAGE, SELECT ON SEQUENCE patient_no TO :"runtime_role";
