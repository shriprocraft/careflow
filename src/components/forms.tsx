"use client";
import { useState, type ReactNode } from "react";
import { DateTime } from "luxon";
import { Search, Check, X, ChevronRight } from "lucide-react";
import { api, useData, useDebounce } from "@/lib/browser";
import type { Branch, Doctor, Patient, VisitDetail, Tables, Eligible } from "@/lib/types";
import { params, local, age } from "@/lib/utils";
import { Modal } from "./ui/dialog";
import { Button } from "./ui/button";
import { useApp, Loading, Empty } from "./context";
import { Avatar } from "./art";

export function Form({
  title,
  description,
  label,
  children,
  submit,
  wide = false,
  danger = false,
  disabled = false,
}: {
  title: string;
  description?: string;
  label: string;
  children?: ReactNode;
  submit: (f: FormData) => Promise<unknown>;
  wide?: boolean;
  danger?: boolean;
  disabled?: boolean;
}) {
  const [busy, wait] = useState(false),
    [error, fail] = useState("");
  const { open } = useApp();
  async function send(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const data = new FormData(e.currentTarget);
    wait(true);
    fail("");
    try {
      await submit(data);
    } catch (e) {
      fail((e as Error).message);
    } finally {
      wait(false);
    }
  }
  return (
    <Modal title={title} description={description} close={() => open(null)} locked={busy} wide={wide}>
      <form onSubmit={send} className="editor">
        <fieldset disabled={busy}>{children}</fieldset>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <div className="actions">
          <Button type="button" variant="outline" disabled={busy} onClick={() => open(null)}>
            Back
          </Button>
          <Button type="submit" variant={danger ? "danger" : "default"} disabled={busy || disabled}>
            {busy ? "Saving…" : label}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
type FieldProps = { label: string; wide?: boolean } & React.ComponentProps<"input">;
export function Field({ label, wide, required = true, ...props }: FieldProps) {
  return (
    <label className={wide ? "span" : ""}>
      {label}
      <input required={required} maxLength={100} {...props} />
    </label>
  );
}
function Address({ value }: { value?: string }) {
  return (
    <label className="span">
      Address
      <textarea name="address" required maxLength={300} defaultValue={value} rows={2} />
    </label>
  );
}
function ActiveField({ value = true }: { value?: boolean }) {
  return (
    <label className="check span">
      <input name="isActive" type="checkbox" defaultChecked={value} />
      Active
    </label>
  );
}
const phone = { pattern: "[0-9+ ()\\-]{7,26}", title: "Enter 7 to 15 phone digits", maxLength: 26 };
function body(data: FormData, updatedAt?: string) {
  return { ...Object.fromEntries(data), updatedAt };
}
const zones = Array.from(new Set(["Asia/Kolkata", "UTC", ...Intl.supportedValuesOf("timeZone")]));
export function BranchForm({ row: b }: { row?: Branch }) {
  const { done } = useApp();
  return (
    <Form
      title={b ? "Edit branch" : "Add branch"}
      label={b ? "Save changes" : "Create branch"}
      submit={async (f) => {
        await api("branches" + (b ? "/" + b.id : ""), b ? "PATCH" : "POST", {
          ...body(f, b?.updatedAt),
          isActive: f.has("isActive"),
        });
        done(b ? "Branch updated" : "Branch created");
      }}
    >
      <div className="fields">
        <Field label="Branch name" name="name" defaultValue={b?.name} maxLength={80} wide />
        <Field label="Phone number" name="phone" type="tel" defaultValue={b?.phone} {...phone} />
        <label>
          Time zone
          <select name="timezone" defaultValue={b?.timezone || "Asia/Kolkata"} required>
            {Array.from(new Set(b ? [b.timezone, ...zones] : zones)).map((z) => (
              <option key={z}>{z}</option>
            ))}
          </select>
        </label>
        <Address value={b?.address} />
        <ActiveField value={b?.isActive} />
      </div>
    </Form>
  );
}
export function DoctorForm({ row: d }: { row?: Doctor }) {
  const { done, version, open } = useApp();
  const branches = useData<Tables["branches"]>("branches?size=100", version, true);
  const ids = d?.assignments.map((v) => v.branch.id) ?? [];
  const available = branches.data?.items.filter((b) => b.isActive || ids.includes(b.id));
  return (
    <Form
      wide
      title={d ? "Edit doctor" : "Add doctor"}
      label={d ? "Save changes" : "Create doctor account"}
      disabled={!available?.length}
      submit={async (f) => {
        const branchIds = f.getAll("membership");
        f.delete("membership");
        if (!branchIds.length) throw Error("Assign at least one hospital branch.");
        if (!f.get("password")) f.delete("password");
        await api("doctors" + (d ? "/" + d.id : ""), d ? "PATCH" : "POST", {
          ...body(f, d?.updatedAt),
          branchIds,
          isActive: f.has("isActive"),
        });
        done(d ? "Doctor updated" : "Doctor account created");
      }}
    >
      <div className="fields">
        <Field
          label="Doctor name"
          name="name"
          defaultValue={d?.user.name}
          maxLength={80}
          placeholder="Dr. Full name"
        />
        <Field
          label="Email address"
          type="email"
          name="email"
          defaultValue={d?.user.email}
          maxLength={254}
          autoComplete="off"
        />
        <Field
          label="Registration number"
          name="registrationNumber"
          defaultValue={d?.registrationNumber}
          maxLength={50}
        />
        <Field
          label="Specialization"
          name="specialization"
          defaultValue={d?.specialization}
          maxLength={90}
        />
        <Field
          label={d ? "Reset password (optional)" : "Initial password"}
          type="password"
          name="password"
          autoComplete="new-password"
          required={!d}
          minLength={12}
          maxLength={128}
          placeholder="At least 12 characters"
          wide
        />
        <fieldset className="span memberships">
          <legend>Branch assignments</legend>
          {!available ? (
            <Loading {...branches} />
          ) : available.length ? (
            available.map((b) => (
              <label key={b.id} className="check">
                <input name="membership" type="checkbox" value={b.id} defaultChecked={ids.includes(b.id)} />
                {b.name}
                {!b.isActive && " (inactive)"}
              </label>
            ))
          ) : (
            <button className="text-button" type="button" onClick={() => open({ kind: "branch" })}>
              Add an active branch first <ChevronRight size={15} />
            </button>
          )}
        </fieldset>
        <ActiveField value={d?.isActive} />
      </div>
    </Form>
  );
}
export function PatientForm({ row: p }: { row?: Patient }) {
  const { done } = useApp();
  return (
    <Form
      title={p ? "Edit patient" : "Register patient"}
      description={p ? p.patientNumber : "A patient ID is assigned when you save."}
      label={p ? "Save changes" : "Register patient"}
      submit={async (f) => {
        const row = await api<{ patientNumber: string }>(
          "patients" + (p ? "/" + p.id : ""),
          p ? "PATCH" : "POST",
          body(f, p?.updatedAt),
        );
        done((p ? "Patient updated · " : "Patient registered · ") + row.patientNumber);
      }}
    >
      <div className="fields">
        <Field label="Full name" name="fullName" defaultValue={p?.fullName} wide />
        <Field
          label="Date of birth"
          name="dateOfBirth"
          type="date"
          min="1850-01-01"
          max={DateTime.now().toISODate()!}
          defaultValue={p?.dateOfBirth.slice(0, 10)}
        />
        <label>
          Gender
          <select name="gender" defaultValue={p?.gender || ""} required>
            <option value="" disabled>
              Select
            </option>
            {["Female", "Male", "Other", "Prefer not to say"].map((v) => (
              <option key={v}>{v}</option>
            ))}
          </select>
        </label>
        <Field label="Phone number" name="phone" type="tel" defaultValue={p?.phone} {...phone} wide />
        <Address value={p?.address} />
      </div>
    </Form>
  );
}
export function FindPatient({ pick }: { pick: (patient: Patient) => void }) {
  const [query, type] = useState("");
  const q = useDebounce(query);
  const { version, admin, open } = useApp();
  const patients = useData<Tables["patients"]>("patients" + params({ size: 12, q }), version);
  return (
    <div className="picker">
      <label className="icon-input">
        <Search />
        <input
          aria-label="Find a patient"
          type="search"
          maxLength={120}
          value={query}
          onChange={(e) => type(e.target.value)}
          placeholder="Search by name, patient ID or phone"
        />
      </label>
      <div className="options">
        {!patients.data ? (
          <Loading {...patients} />
        ) : !patients.data.total ? (
          <Empty message="No patient found." />
        ) : (
          patients.data.items.map((p) => (
            <button key={p.id} type="button" onClick={() => pick(p)}>
              <Avatar name={p.fullName} />
              <span>
                <b>{p.fullName}</b>
                <small>
                  {p.patientNumber} · {age(p.dateOfBirth)} yrs · {p.phone}
                </small>
              </span>
              <ChevronRight size={16} />
            </button>
          ))
        )}
      </div>
      {admin && (
        <button type="button" className="text-button" onClick={() => open({ kind: "patient" })}>
          Register a patient <ChevronRight size={14} />
        </button>
      )}
    </div>
  );
}
export function BookingForm({ patient, visit: v }: { patient?: Patient; visit?: VisitDetail }) {
  const { version, done, open } = useApp();
  const [chosen, pick] = useState<Patient | undefined>(patient || v?.patient);
  const [branch, setBranch] = useState(v?.branchId || "");
  const [doctor, setDoctor] = useState(v?.doctorId || "");
  const branches = useData<Tables["branches"]>("branches?scope=active&size=100", version, true);
  const docs = useData<Tables["doctors"]>(
    branch ? "doctors?scope=active&size=100&branchId=" + branch : null,
    version,
    true,
  );
  const zone =
    branches.data?.items.find((b) => b.id === branch)?.timezone || v?.branch.timezone || "Asia/Kolkata";
  const duration = v ? (+new Date(v.endsAt) - +new Date(v.startsAt)) / 60000 : 30;
  const compatible = !v || docs.data?.items.some((d) => d.id === doctor);
  return (
    <Form
      wide
      title={v ? "Edit appointment" : "New appointment"}
      label={v ? "Save changes" : "Book appointment"}
      disabled={!chosen || !compatible || !doctor || !branch}
      submit={async (f) => {
        const values = {
          date: f.get("date"),
          time: f.get("time"),
          minutes: Number(f.get("minutes")),
          branchId: branch,
          notes: f.get("notes"),
        };
        if (v) await api("appointments/" + v.id, "PATCH", { ...values, revision: v.revision });
        else await api("appointments", "POST", { ...values, doctorId: doctor, patientId: chosen?.id });
        done(v ? "Appointment updated" : "Appointment booked");
      }}
    >
      {chosen ? (
        <div className="chosen">
          <Avatar name={chosen.fullName} />
          <span>
            <b>{chosen.fullName}</b>
            <small>
              {chosen.patientNumber} · {chosen.phone}
            </small>
          </span>
          {!v && (
            <button type="button" aria-label="Change patient" onClick={() => pick(undefined)}>
              <X size={18} />
            </button>
          )}
        </div>
      ) : (
        <FindPatient pick={pick} />
      )}
      {chosen && (
        <div className="fields mt-5">
          <label>
            Hospital branch
            <select
              aria-label="Hospital branch"
              required
              value={branch}
              onChange={(e) => {
                setBranch(e.target.value);
                if (!v) setDoctor("");
              }}
            >
              <option value="">Choose a branch</option>
              {branches.data?.items.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          </label>
          {v ? (
            <Field label="Doctor" disabled value={v.doctor.user.name} />
          ) : (
            <label>
              Doctor
              <select
                aria-label="Choose doctor"
                disabled={!branch}
                required
                value={doctor}
                onChange={(e) => setDoctor(e.target.value)}
              >
                <option value="">Choose a doctor</option>
                {docs.data?.items.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.user.name} · {d.specialization}
                  </option>
                ))}
              </select>
            </label>
          )}
          {(branches.error || docs.error) && <p className="error span">{branches.error || docs.error}</p>}
          {branches.data && !branches.data.total && (
            <button className="text-button span" type="button" onClick={() => open({ kind: "branch" })}>
              Create a branch first
            </button>
          )}
          {docs.data && !docs.data.total && !v && (
            <button className="text-button span" type="button" onClick={() => open({ kind: "doctor" })}>
              Add a doctor to this branch first
            </button>
          )}
          {v && docs.data && !compatible && (
            <p className="error span">
              This doctor is unavailable at the selected branch. Choose another assigned branch.
            </p>
          )}
          <Field
            label="Appointment date"
            name="date"
            type="date"
            defaultValue={v ? local(v).toISODate()! : DateTime.now().setZone(zone).toISODate()!}
            min={DateTime.now().setZone(zone).toISODate()!}
          />
          <Field
            label="Start time"
            name="time"
            type="time"
            defaultValue={v ? local(v).toFormat("HH:mm") : ""}
          />
          <Field
            label="Duration in minutes"
            name="minutes"
            type="number"
            min={5}
            max={480}
            defaultValue={duration}
          />
          <div className="hint">
            Branch time zone
            <br />
            <b>{zone}</b>
          </div>
          <label className="span">
            Notes (optional)
            <textarea maxLength={500} rows={2} name="notes" defaultValue={v?.notes || ""} />
          </label>
        </div>
      )}
    </Form>
  );
}
export function TransferForm({ visit: v }: { visit: VisitDetail }) {
  const { version, done } = useApp();
  const doctors = useData<Eligible>("appointments/" + v.id + "/eligible", version);
  const [selected, pick] = useState("");
  const [reason, type] = useState("");
  const [confirmed, review] = useState(false);
  const target = doctors.data?.find((d) => d.id === selected);
  return (
    <Form
      title={confirmed ? "Confirm transfer" : "Transfer appointment"}
      description={
        v.patient.fullName + " · " + v.branch.name + " · " + local(v).toFormat("d LLL, h:mm a ZZZZ")
      }
      label={confirmed ? "Confirm transfer" : "Review transfer"}
      disabled={!target}
      submit={async () => {
        if (!confirmed) {
          review(true);
          return;
        }
        await api("appointments/" + v.id + "/transfer", "POST", {
          doctorId: selected,
          revision: v.revision,
          reason,
        });
        done("Transferred to " + target?.user.name);
      }}
    >
      {confirmed && target ? (
        <div className="review">
          <p>
            Reassign this appointment from <b>{v.doctor.user.name}</b> to <b>{target.user.name}</b>?
          </p>
          <p>The time stays the same. {target.user.name} will receive a notification.</p>
          {reason && <p>{reason}</p>}
          <button type="button" className="text-button" onClick={() => review(false)}>
            Change selection
          </button>
        </div>
      ) : (
        <>
          <p className="hint">Available doctors at this branch</p>
          <div className="options transfer-options">
            {!doctors.data ? (
              <Loading {...doctors} />
            ) : doctors.data.length === 0 ? (
              <Empty message="No other doctor is available for this slot." />
            ) : (
              doctors.data.map((d) => (
                <button
                  key={d.id}
                  type="button"
                  aria-pressed={selected === d.id}
                  onClick={() => {
                    pick(d.id);
                    review(false);
                  }}
                >
                  <Avatar name={d.user.name} />
                  <span>
                    <b>{d.user.name}</b>
                    <small>{d.specialization}</small>
                  </span>
                  {selected === d.id && <Check size={18} />}
                </button>
              ))
            )}
          </div>
          <label>
            Transfer reason (optional)
            <textarea maxLength={500} rows={3} value={reason} onChange={(e) => type(e.target.value)} />
          </label>
        </>
      )}
    </Form>
  );
}
