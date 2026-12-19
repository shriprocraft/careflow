"use client";
import { ArrowLeftRight, CalendarDays, KeyRound, LogOut, Pencil } from "lucide-react";
import { DateTime } from "luxon";
import { useData, api } from "@/lib/browser";
import { local, display, age, birth, dateLabel } from "@/lib/utils";
import type { Patient, VisitDetail } from "@/lib/types";
import { useApp, type Action, Loading } from "./context";
import { Button } from "./ui/button";
import { Modal } from "./ui/dialog";
import { Avatar } from "./art";
import {
  Form,
  Field,
  DoctorForm,
  PatientForm,
  BranchForm,
  BookingForm,
  FindPatient,
  TransferForm,
} from "./forms";

function BasicDetails({ patient: p }: { patient: Patient }) {
  return (
    <>
      <div className="chosen">
        <Avatar name={p.fullName} size={44} />
        <span>
          <b>{p.fullName}</b>
          <small>{p.patientNumber}</small>
        </span>
      </div>
      <dl>
        <div>
          <dt>Date of birth</dt>
          <dd>
            {birth(p.dateOfBirth)} · {age(p.dateOfBirth)} yrs
          </dd>
        </div>
        <div>
          <dt>Gender</dt>
          <dd>{p.gender}</dd>
        </div>
        <div>
          <dt>Phone</dt>
          <dd>{p.phone}</dd>
        </div>
        <div>
          <dt>Address</dt>
          <dd>{p.address}</dd>
        </div>
      </dl>
    </>
  );
}
function PatientPanel({ id }: { id: string }) {
  const { open, go, version, admin } = useApp();
  const { data: patient, error, retry } = useData<Patient>("patients/" + id, version);
  return (
    <Modal title="Patient details" close={() => open(null)} wide>
      {patient ? (
        <>
          <BasicDetails patient={patient} />
          <div className="actions">
            <Button variant="outline" onClick={() => go("appointments", { patientId: patient.id })}>
              Appointments
            </Button>
            {admin && (
              <>
                <Button variant="outline" onClick={() => open({ kind: "patient", row: patient })}>
                  <Pencil />
                  Edit patient
                </Button>
                <Button onClick={() => open({ kind: "book", patient })}>Book appointment</Button>
              </>
            )}
          </div>
        </>
      ) : (
        <Loading error={error} retry={retry} />
      )}
    </Modal>
  );
}
function VisitPanel({ id }: { id: string }) {
  const { admin, open, version } = useApp();
  const { data: v, error, retry } = useData<VisitDetail>("appointments/" + id, version);
  const active = v?.status === "SCHEDULED";
  return (
    <Modal wide title="Appointment details" close={() => open(null)}>
      {!v ? (
        <Loading error={error} retry={retry} />
      ) : (
        <>
          <div className="visit-head">
            <div>
              <CalendarDays size={20} />
              <b>{local(v).toFormat("ccc, d LLL yyyy")}</b>
            </div>
            <span className={"status " + v.status}>{display(v.status)}</span>
          </div>
          <dl>
            <div>
              <dt>Time</dt>
              <dd>
                {local(v).toFormat("h:mm a")} –{" "}
                {DateTime.fromISO(v.endsAt, { zone: v.branch.timezone }).toFormat("h:mm a ZZZZ")}
              </dd>
            </div>
            <div>
              <dt>Hospital branch</dt>
              <dd>{v.branch.name}</dd>
            </div>
            <div>
              <dt>Assigned doctor</dt>
              <dd>{v.doctor.user.name}</dd>
            </div>
            <div>
              <dt>Specialization</dt>
              <dd>{v.doctor.specialization}</dd>
            </div>
            {v.notes && (
              <div className="span">
                <dt>Notes</dt>
                <dd>{v.notes}</dd>
              </div>
            )}
          </dl>
          <BasicDetails patient={v.patient} />
          {v.transfers.length > 0 && (
            <details>
              <summary>Transfer history ({v.transfers.length})</summary>
              {v.transfers.map((t) => (
                <div className="trail" key={t.id}>
                  <b>
                    {t.fromDoctor.user.name} → {t.toDoctor.user.name}
                  </b>
                  <small>
                    {dateLabel(t.transferredAt)} · {t.initiatedBy.name}
                  </small>
                  {t.reason && <p>{t.reason}</p>}
                </div>
              ))}
            </details>
          )}
          {active && (
            <div className="actions">
              {admin && (
                <>
                  <Button variant="ghost" onClick={() => open({ kind: "cancel", visit: v })}>
                    Cancel appointment
                  </Button>
                  {+new Date(v.startsAt) <= Date.now() && (
                    <>
                      <Button variant="outline" onClick={() => open({ kind: "absent", visit: v })}>
                        No-show
                      </Button>
                      <Button variant="outline" onClick={() => open({ kind: "complete", visit: v })}>
                        Complete
                      </Button>
                    </>
                  )}
                  <Button variant="outline" onClick={() => open({ kind: "edit", visit: v })}>
                    <Pencil />
                    Edit
                  </Button>
                </>
              )}
              {+new Date(v.endsAt) > Date.now() ? (
                <Button onClick={() => open({ kind: "transfer", visit: v })}>
                  <ArrowLeftRight />
                  Transfer appointment
                </Button>
              ) : (
                <p className="hint">The slot has ended. Reschedule before transferring.</p>
              )}
            </div>
          )}
        </>
      )}
    </Modal>
  );
}
export function Panels({ action: a }: { action: Action }) {
  const { open, user, admin, go, done } = useApp();
  const close = () => open(null);
  switch (a.kind) {
    case "search":
      return (
        <Modal title="Search patients" close={close}>
          <FindPatient pick={(row) => open({ kind: "patientDetail", row })} />
        </Modal>
      );
    case "patient":
      return <PatientForm row={a.row} />;
    case "doctor":
      return <DoctorForm row={a.row} />;
    case "branch":
      return <BranchForm row={a.row} />;
    case "patientDetail":
      return <PatientPanel id={a.row.id} />;
    case "book":
      return <BookingForm patient={a.patient} />;
    case "edit":
      return <BookingForm visit={a.visit} />;
    case "visit":
      return <VisitPanel id={a.id} />;
    case "transfer":
      return <TransferForm visit={a.visit} />;
    case "cancel":
    case "absent":
    case "complete": {
      const [status, title] = {
        cancel: ["CANCELLED", "Cancel appointment"],
        absent: ["NO_SHOW", "Mark as no-show"],
        complete: ["COMPLETED", "Complete appointment"],
      }[a.kind];
      return (
        <Form
          title={title + "?"}
          label={title}
          danger={a.kind === "cancel"}
          submit={async () => {
            await api("appointments/" + a.visit.id + "/status", "PATCH", {
              status,
              revision: a.visit.revision,
            });
            done("Appointment · " + display(status));
          }}
        >
          <p className="hint">
            {a.visit.patient.fullName} with {a.visit.doctor.user.name} on{" "}
            {local(a.visit).toFormat("d LLL, h:mm a")}. This action closes the booking.
          </p>
        </Form>
      );
    }
    case "transferLog":
      return (
        <Modal title="Transfer details" close={close}>
          <dl>
            <div>
              <dt>From</dt>
              <dd>{a.row.fromDoctor.user.name}</dd>
            </div>
            <div>
              <dt>To</dt>
              <dd>{a.row.toDoctor.user.name}</dd>
            </div>
            <div>
              <dt>Initiated by</dt>
              <dd>{a.row.initiatedBy.name}</dd>
            </div>
            <div>
              <dt>Branch</dt>
              <dd>{a.row.branch.name}</dd>
            </div>
            <div className="span">
              <dt>Transferred</dt>
              <dd>{dateLabel(a.row.transferredAt)}</dd>
            </div>
            <div className="span">
              <dt>Appointment reference</dt>
              <dd>{a.row.appointmentId}</dd>
            </div>
            <div className="span">
              <dt>Reason</dt>
              <dd>{a.row.reason || "No reason provided"}</dd>
            </div>
          </dl>
          {admin && (
            <div className="actions">
              <Button onClick={() => open({ kind: "visit", id: a.row.appointmentId })}>
                View appointment
              </Button>
            </div>
          )}
        </Modal>
      );
    case "auditLog":
      return (
        <Modal title={a.row.action} close={close}>
          <dl>
            <div>
              <dt>By</dt>
              <dd>{a.row.actor.name}</dd>
            </div>
            <div>
              <dt>Recorded at</dt>
              <dd>{dateLabel(a.row.createdAt)}</dd>
            </div>
            <div className="span">
              <dt>{a.row.entityType} ID</dt>
              <dd>{a.row.entityId}</dd>
            </div>
            <div className="span">
              <dt>Change</dt>
              <dd>{a.row.changeSummary}</dd>
            </div>
          </dl>
        </Modal>
      );
    case "profile":
      return (
        <Modal title="Your account" close={close}>
          <div className="chosen">
            <Avatar name={user.name} size={44} />
            <span>
              <b>
                {user.name} · {admin ? "Super Admin" : "Doctor"}
              </b>
              <small>{user.email}</small>
            </span>
          </div>
          <div className="actions">
            <Button variant="outline" onClick={() => open({ kind: "password" })}>
              <KeyRound />
              Change password
            </Button>
            <Button onClick={() => open({ kind: "logout" })}>
              <LogOut />
              Sign out
            </Button>
          </div>
        </Modal>
      );
    case "password":
      return (
        <Form
          title="Change password"
          label="Save and sign out"
          description="This signs you out on all devices."
          submit={async (f) => {
            await api("auth/password", "POST", Object.fromEntries(f));
            location.replace("/");
          }}
        >
          <div className="fields">
            <Field
              wide
              type="password"
              label="Current password"
              name="current"
              autoComplete="current-password"
              maxLength={128}
            />
            <Field
              wide
              label="New password"
              type="password"
              name="password"
              autoComplete="new-password"
              minLength={12}
              maxLength={128}
              placeholder="At least 12 characters"
            />
          </div>
        </Form>
      );
    case "logout":
      return (
        <Form
          title="Sign out?"
          description={"End this session for " + user.name + "."}
          label="Sign out"
          submit={async () => {
            await api("auth/logout", "POST");
            location.replace("/");
          }}
        />
      );
    default:
      return null;
  }
}
