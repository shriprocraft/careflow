// UI-only demo backend: used when the deployment has no DATABASE_URL.
// Data is fictional and lives in this browser's localStorage. It reseeds each day
// so "today" always has appointments.
import { DateTime } from "luxon";
import {
  bookingBody,
  branchBody,
  doctorBody,
  loginBody,
  passwordBody,
  patientBody,
  querySchema,
  rescheduleBody,
  statusBody,
  transferBody,
  type Query,
} from "../server/validation";
import { RequestError } from "./browser";
import type { User } from "./types";

export const demoPassword = "Careflow-Demo-27";
const KEY = "careflow-demo-v1";
const SESSION = "careflow-demo-session";
const ZONE = "Asia/Kolkata";

type Status = "SCHEDULED" | "COMPLETED" | "CANCELLED" | "NO_SHOW";
type Account = {
  id: string;
  name: string;
  email: string;
  password: string;
  role: "SUPER_ADMIN" | "DOCTOR";
};
type BranchRow = {
  id: string;
  name: string;
  address: string;
  phone: string;
  timezone: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
};
type DoctorRow = {
  id: string;
  userId: string;
  registrationNumber: string;
  specialization: string;
  isActive: boolean;
  branchIds: string[];
  createdAt: string;
  updatedAt: string;
};
type PatientRow = {
  id: string;
  patientNumber: string;
  fullName: string;
  dateOfBirth: string;
  gender: string;
  phone: string;
  address: string;
  createdAt: string;
  updatedAt: string;
};
type VisitRow = {
  id: string;
  doctorId: string;
  branchId: string;
  patientId: string;
  startsAt: string;
  endsAt: string;
  status: Status;
  notes: string | null;
  revision: number;
  createdAt: string;
  updatedAt: string;
};
type TransferRow = {
  id: string;
  appointmentId: string;
  branchId: string;
  fromDoctorId: string;
  toDoctorId: string;
  initiatedByUserId: string;
  reason: string | null;
  transferredAt: string;
};
type NoticeRow = {
  id: string;
  recipientUserId: string;
  type: "ASSIGNED" | "UPDATED" | "TRANSFERRED" | "CANCELLED";
  title: string;
  message: string;
  appointmentId: string;
  readAt: string | null;
  createdAt: string;
};
type AuditRow = {
  id: string;
  actorUserId: string;
  action: string;
  entityType: string;
  entityId: string;
  changeSummary: string;
  createdAt: string;
};
type Store = {
  day: string;
  nextPatient: number;
  users: Account[];
  branches: BranchRow[];
  doctors: DoctorRow[];
  patients: PatientRow[];
  visits: VisitRow[];
  transfers: TransferRow[];
  notices: NoticeRow[];
  audit: AuditRow[];
};

const uid = () => crypto.randomUUID();
const stamp = () => new Date().toISOString();

function fail(status: number, message: string): never {
  throw new RequestError(message, status);
}
function check(condition: unknown, status: number, message: string): asserts condition {
  if (!condition) fail(status, message);
}
const missing = "This record is unavailable or you no longer have access.";
const stale = "This record has changed. Close the form and open it again before saving.";
const overlap = "The doctor or patient already has an appointment at that time. Choose another slot.";

function seed(): Store {
  const now = DateTime.now().setZone(ZONE);
  const today = now.startOf("day");
  const made = today.minus({ days: 40 }).toUTC().toISO()!;
  const times = { createdAt: made, updatedAt: made };
  const admin: Account = {
    id: uid(),
    name: "Anika Raman",
    email: "admin@example.test",
    password: demoPassword,
    role: "SUPER_ADMIN",
  };
  const branches: BranchRow[] = ["RS Puram", "Gandhipuram", "Peelamedu"].map((name, i) => ({
    id: uid(),
    name,
    address: 10 + i + " Example Road, Coimbatore",
    phone: "000000000" + i,
    timezone: ZONE,
    isActive: true,
    ...times,
  }));
  const team: [string, string, string, number[]][] = [
    ["Asha Rao", "General medicine", "asha", [0, 1]],
    ["Kavin Raj", "Cardiology", "kavin", [0]],
    ["Meera Iyer", "Paediatrics", "meera", [1, 0]],
    ["Rohan Shah", "Orthopaedics", "rohan", [2, 0]],
    ["Tara Nair", "Dermatology", "tara", [1]],
    ["Vijay Kumar", "General medicine", "vijay", [2]],
    ["Yamini Das", "Neurology", "yamini", [0]],
  ];
  const users: Account[] = [admin];
  const doctors: DoctorRow[] = team.map(([name, specialization, alias, at], i) => {
    const user: Account = {
      id: uid(),
      name: "Dr. " + name,
      email: alias + "@example.test",
      password: demoPassword,
      role: "DOCTOR",
    };
    users.push(user);
    return {
      id: uid(),
      userId: user.id,
      registrationNumber: "DEMO-00" + (i + 1),
      specialization,
      isActive: true,
      branchIds: at.map((b) => branches[b].id),
      ...times,
    };
  });
  const people = (
    "Ananya Ravi,Arjun Menon,Priya Suresh,Dev Narayan,Nila Rajan,Nikhil Roy,Diya Menon,Arun Kumar," +
    "Kavya Rao,Aditya Jain,Leena Shah,Ravi Kumar,Vani Devi,Abhinav Kapur,Sahana Arun,Amir Ali," +
    "Maya Pillai,Bharat Raj,Lakshmi Anand,Jai Patel,Varsha Paul,Charan Reddy,Riya Gopal,Rahul Verma," +
    "Neha Das,Hari Sekar,Kiran Devi,Varun Singh,Shreya Iyer,Sam Khan"
  ).split(",");
  const patients: PatientRow[] = people.map((fullName, i) => ({
    id: uid(),
    patientNumber: "PT-" + (1001 + i),
    fullName,
    dateOfBirth: new Date(Date.UTC(1975 + (i % 32), i % 12, 1 + (i % 27))).toISOString(),
    gender: i % 2 === 0 ? "Female" : "Male",
    phone: "000001" + String(i).padStart(4, "0"),
    address: 100 + i + " Sample Street, Coimbatore",
    ...times,
  }));
  const volume = [
    6, 9, 7, 11, 12, 7, 9, 15, 13, 9, 12, 6, 7, 10, 8, 11, 12, 9, 15, 16, 8, 9, 12, 7, 14, 10, 17, 12, 15,
    11,
  ];
  const order = [0, 1, 2, 0, 3, 4, 0, 5, 1, 0, 2, 3, 0, 1, 2, 0, 3, 4];
  const visits: VisitRow[] = [];
  for (let day = -29; day <= 5; day++) {
    const count = day < 0 ? volume[day + 29] : day === 0 ? 18 : 10;
    for (let i = 0; i < count; i++) {
      const doctor = doctors[order[i]];
      const start = today.plus({ days: day, hours: 8, minutes: i * 40 });
      const end = start.plus({ minutes: 30 });
      visits.push({
        id: uid(),
        doctorId: doctor.id,
        branchId: doctor.branchIds[0],
        patientId: patients[(i + Math.abs(day) * 3) % patients.length].id,
        startsAt: start.toUTC().toISO()!,
        endsAt: end.toUTC().toISO()!,
        status: end < now ? "COMPLETED" : "SCHEDULED",
        notes: null,
        revision: 1,
        ...times,
      });
    }
  }
  const store: Store = {
    day: now.toISODate()!,
    nextPatient: 1001 + patients.length,
    users,
    branches,
    doctors,
    patients,
    visits,
    transfers: [],
    notices: [],
    audit: [],
  };
  visits
    .filter((v) => v.status === "SCHEDULED")
    .slice(0, 10)
    .forEach((v) => notify(store, "ASSIGNED", v));
  log(store, admin.id, "User", admin.id, "Demo initialized", "Fictional demonstration records");
  return store;
}

function load(): Store {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) || "null") as Store | null;
    if (saved?.day === DateTime.now().setZone(ZONE).toISODate()) return saved;
  } catch {
    // Unreadable data is replaced by a fresh seed.
  }
  const fresh = seed();
  save(fresh);
  return fresh;
}
function save(s: Store) {
  localStorage.setItem(KEY, JSON.stringify(s));
}

function log(
  s: Store,
  actorUserId: string,
  entityType: string,
  entityId: string,
  action: string,
  changeSummary: string,
) {
  s.audit.push({ id: uid(), actorUserId, entityType, entityId, action, changeSummary, createdAt: stamp() });
}
const titles = {
  ASSIGNED: "New appointment",
  UPDATED: "Appointment updated",
  CANCELLED: "Appointment cancelled",
  TRANSFERRED: "Appointment transferred to you",
};
function notify(s: Store, type: NoticeRow["type"], v: VisitRow) {
  const branch = s.branches.find((b) => b.id === v.branchId)!;
  const message =
    branch.name +
    " · " +
    DateTime.fromISO(v.startsAt, { zone: branch.timezone })
      .setLocale("en")
      .toFormat("d LLL yyyy, h:mm a ZZZZ");
  const add = (recipientUserId: string, title: string) =>
    s.notices.push({
      id: uid(),
      recipientUserId,
      type,
      title,
      message,
      appointmentId: v.id,
      readAt: null,
      createdAt: stamp(),
    });
  add(s.doctors.find((d) => d.id === v.doctorId)!.userId, titles[type]);
  if (type === "TRANSFERRED")
    s.users.filter((u) => u.role === "SUPER_ADMIN").forEach((u) => add(u.id, "Appointment transferred"));
}

function actorOf(s: Store): User | null {
  const account = s.users.find((u) => u.email === localStorage.getItem(SESSION));
  if (!account) return null;
  const doctor = s.doctors.find((d) => d.userId === account.id);
  if (account.role === "DOCTOR" && !doctor?.isActive) return null;
  const { id, name, email, role } = account;
  return {
    id,
    name,
    email,
    role,
    doctorId: doctor?.id ?? null,
    branchIds: doctor?.branchIds.filter((b) => s.branches.find((x) => x.id === b)?.isActive) ?? [],
  };
}
export const currentUser = () => actorOf(load());

const isAdmin = (a: User) => a.role === "SUPER_ADMIN";
const admin = (a: User) => check(isAdmin(a), 403, "Super Admin access is required.");
const mine = (a: User, v: VisitRow) =>
  isAdmin(a) || (v.doctorId === a.doctorId && a.branchIds.includes(v.branchId));
const myTransfer = (a: User, t: TransferRow) =>
  isAdmin(a) ||
  (a.branchIds.includes(t.branchId) && (t.fromDoctorId === a.doctorId || t.toDoctorId === a.doctorId));
const inboxOf = (s: Store, a: User) =>
  s.notices.filter((n) => {
    if (n.recipientUserId !== a.id) return false;
    if (isAdmin(a)) return true;
    const v = s.visits.find((x) => x.id === n.appointmentId);
    return !!v && a.branchIds.includes(v.branchId);
  });

const userName = (s: Store, id: string) => s.users.find((u) => u.id === id)?.name ?? "Unknown";
const publicDoctor = (s: Store, id: string) => {
  const d = s.doctors.find((x) => x.id === id)!;
  return { id: d.id, specialization: d.specialization, user: { name: userName(s, d.userId) } };
};
const publicBranch = (s: Store, id: string) => {
  const b = s.branches.find((x) => x.id === id)!;
  return { id: b.id, name: b.name, timezone: b.timezone };
};
const fullVisit = (s: Store, v: VisitRow) => {
  const p = s.patients.find((x) => x.id === v.patientId)!;
  return {
    ...v,
    doctor: publicDoctor(s, v.doctorId),
    branch: publicBranch(s, v.branchId),
    patient: { id: p.id, patientNumber: p.patientNumber, fullName: p.fullName },
  };
};
const fullTransfer = (s: Store, t: TransferRow) => ({
  ...t,
  fromDoctor: publicDoctor(s, t.fromDoctorId),
  toDoctor: publicDoctor(s, t.toDoctorId),
  initiatedBy: { name: userName(s, t.initiatedByUserId) },
  branch: publicBranch(s, t.branchId),
});

const has = (q: Query, ...values: string[]) =>
  !q.q || values.some((v) => v.toLowerCase().includes(q.q.toLowerCase()));
function page<T extends { id: string }>(
  rows: T[],
  q: Query,
  key: (row: T) => string | number,
  fallback: "asc" | "desc" = "asc",
) {
  const sign = (q.dir ?? fallback) === "asc" ? 1 : -1;
  const sorted = [...rows].sort((a, b) => {
    const x = key(a),
      y = key(b);
    return x === y ? a.id.localeCompare(b.id) : (x < y ? -1 : 1) * sign;
  });
  return { items: sorted.slice((q.page - 1) * q.size, q.page * q.size), total: rows.length };
}
const byActive = (q: Query, isActive: boolean) =>
  q.scope === "active" ? isActive : q.scope === "inactive" ? !isActive : true;

function inPeriod(s: Store, v: VisitRow, scope: Query["scope"], date?: string) {
  if (!date && scope === "next") return v.status === "SCHEDULED" && +new Date(v.endsAt) > Date.now();
  if (!date && !["today", "upcoming", "history"].includes(scope)) return true;
  const zone = publicBranch(s, v.branchId).timezone;
  const day = DateTime.fromISO(v.startsAt, { zone }).toISODate()!;
  const today = DateTime.now().setZone(zone).toISODate()!;
  if (date) return day === date;
  if (scope === "today") return day === today;
  if (scope === "upcoming") return day > today && v.status === "SCHEDULED";
  return day < today || v.status !== "SCHEDULED";
}

function dashboard(s: Store, a: User) {
  const visible = s.visits.filter((v) => mine(a, v)).sort((x, y) => x.startsAt.localeCompare(y.startsAt));
  const today = visible.filter((v) => v.status !== "CANCELLED" && inPeriod(s, v, "today"));
  const full = (rows: VisitRow[]) => rows.map((v) => fullVisit(s, v));
  const common = {
    total: today.length,
    pending: today.filter((v) => v.status === "SCHEDULED").length,
    completed: today.filter((v) => v.status === "COMPLETED").length,
    patientsToday: new Set(today.map((v) => v.patientId)).size,
    branchCount: s.branches.filter((b) => b.isActive && (isAdmin(a) || a.branchIds.includes(b.id))).length,
    next: full(visible.filter((v) => inPeriod(s, v, "next")).slice(0, 3)),
    visits: full(today.slice(0, 6)),
  };
  if (!isAdmin(a))
    return {
      ...common,
      role: "DOCTOR",
      upcoming: full(visible.filter((v) => inPeriod(s, v, "upcoming")).slice(0, 6)),
    };
  const active = s.doctors.filter((d) => d.isActive).map((d) => publicDoctor(s, d.id));
  const activity = Array.from({ length: 30 }, () => 0);
  for (const v of s.visits) {
    if (v.status === "CANCELLED") continue;
    const zone = publicBranch(s, v.branchId).timezone;
    const ago = DateTime.now()
      .setZone(zone)
      .startOf("day")
      .diff(DateTime.fromISO(v.startsAt, { zone }).startOf("day"), "days").days;
    const slot = 29 - Math.round(ago);
    if (slot >= 0 && slot < 30) activity[slot]++;
  }
  return {
    ...common,
    role: "SUPER_ADMIN",
    docs: active.sort((x, y) => x.user.name.localeCompare(y.user.name)).slice(0, 5),
    doctorCount: active.length,
    patientCount: s.patients.length,
    activity,
  };
}

function eligibleDoctors(s: Store, v: VisitRow) {
  return s.doctors.filter(
    (d) =>
      d.isActive &&
      d.id !== v.doctorId &&
      d.branchIds.includes(v.branchId) &&
      !s.visits.some(
        (o) =>
          o.doctorId === d.id && o.status !== "CANCELLED" && o.startsAt < v.endsAt && o.endsAt > v.startsAt,
      ),
  );
}

function read(s: Store, a: User, path: string[], q: Query): unknown {
  const [resource, id, operation] = path;
  if (resource === "me") return a;
  if (resource === "dashboard") return dashboard(s, a);
  if (resource === "patients" && id) {
    const p = s.patients.find((x) => x.id === id);
    check(p && (isAdmin(a) || s.visits.some((v) => v.patientId === id && mine(a, v))), 404, missing);
    return p;
  }
  if (resource === "appointments" && id) {
    const v = s.visits.find((x) => x.id === id && mine(a, x));
    check(v, 404, missing);
    if (operation === "eligible")
      return eligibleDoctors(s, v)
        .map((d) => publicDoctor(s, d.id))
        .sort((x, y) => x.user.name.localeCompare(y.user.name));
    return {
      ...fullVisit(s, v),
      patient: s.patients.find((p) => p.id === v.patientId),
      transfers: s.transfers
        .filter((t) => t.appointmentId === id && myTransfer(a, t))
        .sort((x, y) => y.transferredAt.localeCompare(x.transferredAt))
        .map((t) => fullTransfer(s, t)),
    };
  }
  switch (resource) {
    case "branches": {
      const rows = s.branches.filter(
        (b) =>
          (isAdmin(a) ? byActive(q, b.isActive) : b.isActive && a.branchIds.includes(b.id)) &&
          has(q, b.name, b.address, b.phone),
      );
      return page(rows, q, (b) => (q.sort === "status" ? Number(b.isActive) : b.name.toLowerCase()));
    }
    case "doctors": {
      admin(a);
      const rows = s.doctors
        .map(({ branchIds, ...d }) => {
          const u = s.users.find((x) => x.id === d.userId)!;
          return {
            ...d,
            user: { name: u.name, email: u.email },
            assignments: branchIds.map((b) => {
              const branch = s.branches.find((x) => x.id === b)!;
              return { branch: { ...publicBranch(s, b), isActive: branch.isActive } };
            }),
          };
        })
        .filter(
          (d) =>
            byActive(q, d.isActive) &&
            (!q.branchId || d.assignments.some((x) => x.branch.id === q.branchId)) &&
            has(
              q,
              d.user.name,
              d.user.email,
              d.specialization,
              d.registrationNumber,
              ...d.assignments.map((x) => x.branch.name),
            ),
        );
      return page(rows, q, (d) =>
        q.sort === "specialty"
          ? d.specialization.toLowerCase()
          : q.sort === "status"
            ? Number(d.isActive)
            : d.user.name.toLowerCase(),
      );
    }
    case "patients": {
      const seen = new Set(s.visits.filter((v) => mine(a, v)).map((v) => v.patientId));
      const rows = s.patients.filter(
        (p) => (isAdmin(a) || seen.has(p.id)) && has(q, p.fullName, p.phone, p.patientNumber),
      );
      return page(rows, q, (p) =>
        q.sort === "number" ? p.patientNumber : q.sort === "date" ? p.createdAt : p.fullName.toLowerCase(),
      );
    }
    case "appointments": {
      const rows = s.visits
        .filter(
          (v) =>
            mine(a, v) &&
            inPeriod(s, v, q.scope, q.date) &&
            (!q.doctorId || v.doctorId === q.doctorId) &&
            (!q.patientId || v.patientId === q.patientId) &&
            (!q.branchId || v.branchId === q.branchId) &&
            (!q.status || v.status === q.status),
        )
        .map((v) => fullVisit(s, v))
        .filter((v) =>
          has(q, v.patient.fullName, v.patient.patientNumber, v.doctor.user.name, v.branch.name),
        );
      return page(
        rows,
        q,
        (v) =>
          q.sort === "name"
            ? v.patient.fullName.toLowerCase()
            : q.sort === "status"
              ? v.status
              : v.startsAt,
        q.scope === "history" ? "desc" : "asc",
      );
    }
    case "transfers": {
      const rows = s.transfers
        .filter((t) => myTransfer(a, t) && (!q.branchId || t.branchId === q.branchId))
        .map((t) => fullTransfer(s, t))
        .filter((t) =>
          has(q, t.fromDoctor.user.name, t.toDoctor.user.name, t.branch.name, t.initiatedBy.name),
        );
      return page(
        rows,
        q,
        (t) => (q.sort === "from" ? t.fromDoctor.user.name : t.transferredAt),
        "desc",
      );
    }
    case "audit": {
      admin(a);
      const rows = s.audit
        .map((r) => ({ ...r, actor: { name: userName(s, r.actorUserId) } }))
        .filter((r) => has(q, r.action, r.actor.name, r.changeSummary, r.entityType));
      return page(rows, q, (r) => (q.sort === "action" ? r.action : r.createdAt), "desc");
    }
    case "notifications": {
      const own = inboxOf(s, a);
      const rows = own
        .filter((n) => (q.scope !== "unread" || !n.readAt) && has(q, n.title, n.message))
        .map((n) => ({
          ...n,
          canOpen: isAdmin(a) || s.visits.find((v) => v.id === n.appointmentId)?.doctorId === a.doctorId,
        }));
      return {
        ...page(rows, q, (n) => (q.sort === "title" ? n.title : n.createdAt), "desc"),
        unread: own.filter((n) => !n.readAt).length,
      };
    }
    default:
      fail(404, "Unknown endpoint.");
  }
}

function slotFor(input: { date: string; time: string; minutes: number }, zone: string) {
  const start = DateTime.fromISO(input.date + "T" + input.time, { zone });
  check(start.isValid, 400, "Choose a valid date and time.");
  check(start.toMillis() >= Date.now() - 60000, 400, "Choose a current or future slot.");
  return {
    startsAt: start.toUTC().toISO()!,
    endsAt: start.plus({ minutes: input.minutes }).toUTC().toISO()!,
  };
}
function free(
  s: Store,
  slot: { startsAt: string; endsAt: string },
  doctorId: string,
  patientId: string,
  id?: string,
) {
  const conflict = s.visits.some(
    (v) =>
      v.id !== id &&
      v.status !== "CANCELLED" &&
      (v.doctorId === doctorId || v.patientId === patientId) &&
      v.startsAt < slot.endsAt &&
      v.endsAt > slot.startsAt,
  );
  check(!conflict, 409, overlap);
}
function zoneFor(s: Store, branchId: string, doctorId: string) {
  const branch = s.branches.find((b) => b.id === branchId && b.isActive);
  const doctor = s.doctors.find((d) => d.id === doctorId && d.isActive);
  check(branch && doctor?.branchIds.includes(branchId), 409, "Select an active doctor assigned to this branch.");
  return branch.timezone;
}
function open(s: Store, a: User, id: string, revision: number) {
  const v = s.visits.find((x) => x.id === id && mine(a, x));
  check(v, 404, missing);
  check(v.revision === revision, 409, stale);
  check(v.status === "SCHEDULED", 409, "Only scheduled appointments can be changed.");
  return v;
}
function touch(v: VisitRow) {
  v.revision++;
  v.updatedAt = stamp();
}

function saveBranch(s: Store, a: User, id: string | undefined, body: unknown) {
  admin(a);
  const { updatedAt, ...data } = branchBody.parse(body);
  const old = s.branches.find((b) => b.id === id);
  if (id) {
    check(old, 404, missing);
    check(old.updatedAt === updatedAt, 409, stale);
    if (!data.isActive || old.timezone !== data.timezone)
      check(
        !s.visits.some((v) => v.branchId === id && v.status === "SCHEDULED"),
        409,
        "Resolve scheduled appointments before deactivating this branch or changing its time zone.",
      );
  }
  check(
    !s.branches.some((b) => b.id !== id && b.name.toLowerCase() === data.name.toLowerCase()),
    409,
    "A branch with this name already exists.",
  );
  const row = old ?? { ...data, id: uid(), createdAt: stamp(), updatedAt: stamp() };
  Object.assign(row, data, { updatedAt: stamp() });
  if (!old) s.branches.push(row);
  log(
    s,
    a.id,
    "Branch",
    row.id,
    old ? "Branch updated" : "Branch created",
    row.name + " · " + (row.isActive ? "Active" : "Inactive"),
  );
  return { id: row.id };
}

function saveDoctor(s: Store, a: User, id: string | undefined, body: unknown) {
  admin(a);
  const input = doctorBody.parse(body);
  const old = s.doctors.find((d) => d.id === id);
  if (id) {
    check(old, 404, missing);
    check(old.updatedAt === input.updatedAt, 409, stale);
    check(
      !s.visits.some(
        (v) =>
          v.doctorId === id &&
          v.status === "SCHEDULED" &&
          (!input.isActive || !input.branchIds.includes(v.branchId)),
      ),
      409,
      "Reassign or close scheduled appointments before removing a branch or deactivating this doctor.",
    );
  }
  check(old || input.password, 400, "Set an initial password for this doctor.");
  check(
    !s.users.some((u) => u.id !== old?.userId && u.email === input.email) &&
      !s.doctors.some((d) => d.id !== id && d.registrationNumber === input.registrationNumber),
    409,
    "A doctor with this email or registration number already exists.",
  );
  const chosen = s.branches.filter((b) => input.branchIds.includes(b.id));
  check(chosen.length === input.branchIds.length, 400, "Select valid, active branches.");
  check(!input.isActive || chosen.some((b) => b.isActive), 409, "An active doctor needs an active branch.");
  let account = s.users.find((u) => u.id === old?.userId);
  if (!account) {
    account = { id: uid(), name: "", email: "", password: input.password!, role: "DOCTOR" };
    s.users.push(account);
  }
  Object.assign(account, { name: input.name, email: input.email });
  if (input.password) account.password = input.password;
  const row = old ?? ({ id: uid(), userId: account.id, createdAt: stamp() } as DoctorRow);
  Object.assign(row, {
    registrationNumber: input.registrationNumber,
    specialization: input.specialization,
    isActive: input.isActive,
    branchIds: input.branchIds,
    updatedAt: stamp(),
  });
  if (!old) s.doctors.push(row);
  log(s, a.id, "Doctor", row.id, old ? "Doctor updated" : "Doctor registered", input.name);
  return { id: row.id };
}

function savePatient(s: Store, a: User, id: string | undefined, body: unknown) {
  admin(a);
  const { updatedAt, dateOfBirth, ...values } = patientBody.parse(body);
  const data = { ...values, dateOfBirth: new Date(dateOfBirth).toISOString() };
  const old = s.patients.find((p) => p.id === id);
  if (id) {
    check(old, 404, missing);
    check(old.updatedAt === updatedAt, 409, stale);
  }
  const duplicate = s.patients.find(
    (p) =>
      p.id !== id &&
      p.fullName.toLowerCase() === data.fullName.toLowerCase() &&
      p.dateOfBirth === data.dateOfBirth &&
      p.phone === data.phone,
  );
  check(
    !duplicate,
    409,
    "This patient is already registered as " + duplicate?.patientNumber + ". Search by patient number.",
  );
  const row =
    old ??
    ({ id: uid(), patientNumber: "PT-" + s.nextPatient++, createdAt: stamp() } as PatientRow);
  Object.assign(row, data, { updatedAt: stamp() });
  if (!old) s.patients.push(row);
  log(s, a.id, "Patient", row.id, old ? "Patient updated" : "Patient registered", row.patientNumber);
  return { id: row.id, patientNumber: row.patientNumber };
}

function write(s: Store, a: User, path: string[], method: string, body: unknown): unknown {
  const [resource, id, operation] = path;
  const create = method === "POST" && !id;
  const update = method === "PATCH" && !!id && !operation;
  if (create || update) {
    if (resource === "branches") return saveBranch(s, a, id, body);
    if (resource === "doctors") return saveDoctor(s, a, id, body);
    if (resource === "patients") return savePatient(s, a, id, body);
    if (resource === "appointments" && create) {
      admin(a);
      const input = bookingBody.parse(body);
      const { doctorId, branchId, patientId, notes } = input;
      check(s.patients.some((p) => p.id === patientId), 404, missing);
      const slot = slotFor(input, zoneFor(s, branchId, doctorId));
      free(s, slot, doctorId, patientId);
      const row: VisitRow = {
        ...slot,
        id: uid(),
        doctorId,
        branchId,
        patientId,
        notes,
        status: "SCHEDULED",
        revision: 1,
        createdAt: stamp(),
        updatedAt: stamp(),
      };
      s.visits.push(row);
      notify(s, "ASSIGNED", row);
      log(s, a.id, "Appointment", row.id, "Appointment booked", userName(s, a.id));
      return { id: row.id, revision: row.revision };
    }
    if (resource === "appointments") {
      admin(a);
      const input = rescheduleBody.parse(body);
      const v = open(s, a, id, input.revision);
      const slot = slotFor(input, zoneFor(s, input.branchId, v.doctorId));
      free(s, slot, v.doctorId, v.patientId, id);
      Object.assign(v, slot, { branchId: input.branchId, notes: input.notes });
      touch(v);
      notify(s, "UPDATED", v);
      log(s, a.id, "Appointment", id, "Appointment updated", publicBranch(s, v.branchId).name);
      return { id, revision: v.revision };
    }
  }
  if (resource === "appointments" && operation === "status") {
    admin(a);
    const { status, revision } = statusBody.parse(body);
    const v = open(s, a, id, revision);
    check(
      status === "CANCELLED" || +new Date(v.startsAt) <= Date.now(),
      400,
      "Wait until the appointment starts to record its outcome.",
    );
    v.status = status;
    touch(v);
    if (status === "CANCELLED") notify(s, "CANCELLED", v);
    log(
      s,
      a.id,
      "Appointment",
      id,
      { COMPLETED: "Visit completed", CANCELLED: "Appointment cancelled", NO_SHOW: "Marked no-show" }[status],
      publicBranch(s, v.branchId).name + " · " + publicDoctor(s, v.doctorId).user.name,
    );
    return { id, revision: v.revision };
  }
  if (resource === "appointments" && operation === "transfer") {
    const { revision, doctorId, reason } = transferBody.parse(body);
    const v = open(s, a, id, revision);
    check(doctorId !== v.doctorId, 400, "Choose a different doctor.");
    check(+new Date(v.endsAt) > Date.now(), 409, "This slot has ended. Ask an administrator to reschedule it first.");
    zoneFor(s, v.branchId, doctorId);
    free(s, v, doctorId, v.patientId, id);
    const from = v.doctorId;
    v.doctorId = doctorId;
    touch(v);
    s.transfers.push({
      id: uid(),
      appointmentId: id,
      branchId: v.branchId,
      fromDoctorId: from,
      toDoctorId: doctorId,
      initiatedByUserId: a.id,
      reason,
      transferredAt: stamp(),
    });
    notify(s, "TRANSFERRED", v);
    log(
      s,
      a.id,
      "Appointment",
      id,
      "Appointment transferred",
      publicDoctor(s, from).user.name + " → " + publicDoctor(s, doctorId).user.name,
    );
    return { id, revision: v.revision };
  }
  if (resource === "notifications" && operation === "read") {
    const n = inboxOf(s, a).find((x) => x.id === id);
    if (n) n.readAt ??= stamp();
    return { ok: true };
  }
  fail(404, "Unknown endpoint.");
}

function auth(s: Store, action: string, body: unknown) {
  if (action === "login") {
    const { email, password } = loginBody.parse(body);
    const account = s.users.find((u) => u.email === email);
    const doctor = s.doctors.find((d) => d.userId === account?.id);
    check(
      account?.password === password && (account.role === "SUPER_ADMIN" || doctor?.isActive),
      401,
      "Email or password is incorrect, or the account is inactive.",
    );
    localStorage.setItem(SESSION, email);
  } else if (action === "logout") {
    localStorage.removeItem(SESSION);
  } else {
    const a = actorOf(s);
    check(a, 401, "Sign in to continue.");
    const { current, password } = passwordBody.parse(body);
    const account = s.users.find((u) => u.id === a.id)!;
    check(account.password === current, 400, "Current password is incorrect.");
    check(current !== password, 400, "Choose a different password.");
    account.password = password;
    log(s, a.id, "User", a.id, "Password changed", "Demo account");
    localStorage.removeItem(SESSION);
  }
  return { ok: true };
}

export async function demoApi(url: string, method: string, body: unknown): Promise<unknown> {
  const { pathname, searchParams } = new URL(url, "http://demo.local/");
  const path = pathname.split("/").filter(Boolean);
  try {
    const s = load();
    let result: unknown;
    if (path[0] === "auth") result = auth(s, path[1], body);
    else {
      const a = actorOf(s);
      check(a, 401, "Sign in to continue.");
      if (method === "GET") result = read(s, a, path, querySchema.parse(Object.fromEntries(searchParams)));
      else result = write(s, a, path, method, body);
    }
    if (method !== "GET") save(s);
    // Hand out copies: callers may mutate what they receive.
    return JSON.parse(JSON.stringify(result));
  } catch (error) {
    const issues = (error as { issues?: { message: string }[] }).issues;
    if (issues) throw new RequestError(issues[0].message, 400);
    throw error;
  }
}
