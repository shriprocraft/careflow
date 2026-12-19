import { DateTime } from "luxon";
import { admin, isAdmin, type Actor } from "./auth";
import { check, missing, type Tx } from "./db";
import { publicDoctor } from "./events";
import { access } from "./scheduling";
import type { Query } from "./validation";
import type { Prisma } from "../generated/prisma/client";

const paging = (q: Query) => ({ skip: (q.page - 1) * q.size, take: q.size });
const match = (q: string) => ({ contains: q.replace(/[\\%_]/g, "\\$&"), mode: "insensitive" as const });
const active = (q: Query) => (q.scope === "active" ? true : q.scope === "inactive" ? false : undefined);
const branchSelect = { id: true, name: true, timezone: true } as const;
const patientSelect = { id: true, patientNumber: true, fullName: true } as const;
const visitInclude = {
  doctor: publicDoctor,
  branch: { select: branchSelect },
  patient: { select: patientSelect },
} as const;
const names = { select: { name: true } } as const;
const transferInclude = {
  fromDoctor: publicDoctor,
  toDoctor: publicDoctor,
  initiatedBy: names,
  branch: { select: branchSelect },
} as const;
const transferScope = (a: Actor): Prisma.AppointmentTransferWhereInput =>
  isAdmin(a)
    ? {}
    : { branchId: { in: a.branchIds }, OR: [{ fromDoctorId: a.doctorId! }, { toDoctorId: a.doctorId! }] };

export async function branches(tx: Tx, a: Actor, q: Query) {
  const text = match(q.q);
  const where: Prisma.BranchWhereInput = {
    ...(isAdmin(a) ? { isActive: active(q) } : { id: { in: a.branchIds }, isActive: true }),
    OR: [{ name: text }, { address: text }, { phone: text }],
  };
  const dir = q.dir ?? "asc";
  const items = await tx.branch.findMany({
    where,
    ...paging(q),
    orderBy: [q.sort === "status" ? { isActive: dir } : { name: dir }, { id: "asc" }],
  });
  return { items, total: await tx.branch.count({ where }) };
}
export async function doctors(tx: Tx, a: Actor, q: Query) {
  admin(a);
  const text = match(q.q);
  const where: Prisma.DoctorWhereInput = {
    ...(q.branchId ? { assignments: { some: { branchId: q.branchId, isActive: true } } } : {}),
    isActive: active(q),
    OR: [
      { user: { name: text } },
      { user: { email: text } },
      { specialization: text },
      { registrationNumber: text },
      { assignments: { some: { isActive: true, branch: { name: text } } } },
    ],
  };
  const dir = q.dir ?? "asc";
  const items = await tx.doctor.findMany({
    where,
    ...paging(q),
    orderBy: [
      q.sort === "specialty"
        ? { specialization: dir }
        : q.sort === "status"
          ? { isActive: dir }
          : { user: { name: dir } },
      { id: "asc" },
    ],
    include: {
      user: { select: { name: true, email: true } },
      assignments: {
        where: { isActive: true },
        select: { branch: { select: { ...branchSelect, isActive: true } } },
      },
    },
  });
  return { items, total: await tx.doctor.count({ where }) };
}
export async function onePatient(tx: Tx, a: Actor, id: string) {
  const row = await tx.patient.findFirst({
    where: { id, ...(!isAdmin(a) ? { appointments: { some: access(a) } } : {}) },
  });
  check(row, 404, missing);
  return row;
}
export async function patients(tx: Tx, a: Actor, q: Query) {
  const text = match(q.q);
  const where: Prisma.PatientWhereInput = {
    ...(!isAdmin(a) ? { appointments: { some: access(a) } } : {}),
    OR: [{ fullName: text }, { phone: text }, { patientNumber: text }],
  };
  const dir = q.dir ?? "asc";
  const items = await tx.patient.findMany({
    where,
    ...paging(q),
    orderBy: [
      q.sort === "number"
        ? { patientNumber: dir }
        : q.sort === "date"
          ? { createdAt: dir }
          : { fullName: dir },
      { id: "asc" },
    ],
  });
  return { items, total: await tx.patient.count({ where }) };
}

// Resolve a civil date separately for every time zone. Half-open boundaries also work on DST days.
async function period(
  tx: Tx,
  a: Actor,
  scope: Query["scope"],
  date?: string,
): Promise<Prisma.AppointmentWhereInput> {
  if (!date && scope === "next") return { status: "SCHEDULED", endsAt: { gt: new Date() } };
  if (!date && !["today", "upcoming", "history"].includes(scope)) return {};
  const zones = await tx.branch.findMany({
    where: isAdmin(a) ? {} : { id: { in: a.branchIds } },
    select: { timezone: true },
    distinct: ["timezone"],
  });
  const rules = zones.map(({ timezone: zone }) => {
    const start = (date ? DateTime.fromISO(date, { zone }) : DateTime.now().setZone(zone)).startOf("day");
    const end = start.plus({ days: 1 }).toJSDate();
    const range =
      date || scope === "today"
        ? { gte: start.toJSDate(), lt: end }
        : scope === "upcoming"
          ? { gte: end }
          : { lt: start.toJSDate() };
    return { branch: { timezone: zone }, startsAt: range };
  });
  if (!date && scope === "history") return { OR: [...rules, { status: { not: "SCHEDULED" } }] };
  return { OR: rules, ...(!date && scope === "upcoming" ? { status: "SCHEDULED" as const } : {}) };
}
export async function appointments(tx: Tx, a: Actor, q: Query) {
  const text = match(q.q);
  const where: Prisma.AppointmentWhereInput = {
    AND: [
      access(a),
      await period(tx, a, q.scope, q.date),
      { doctorId: q.doctorId, patientId: q.patientId, branchId: q.branchId, status: q.status },
      q.q
        ? {
            OR: [
              { patient: { fullName: text } },
              { patient: { patientNumber: text } },
              { doctor: { user: { name: text } } },
              { branch: { name: text } },
            ],
          }
        : {},
    ],
  };
  const dir = q.dir ?? (q.scope === "history" ? "desc" : "asc");
  const items = await tx.appointment.findMany({
    where,
    ...paging(q),
    include: visitInclude,
    orderBy: [
      q.sort === "name"
        ? { patient: { fullName: dir } }
        : q.sort === "status"
          ? { status: dir }
          : { startsAt: dir },
      { id: "asc" },
    ],
  });
  return { items, total: await tx.appointment.count({ where }) };
}
export async function appointment(tx: Tx, a: Actor, id: string) {
  const row = await tx.appointment.findFirst({
    where: { id, ...access(a) },
    include: {
      ...visitInclude,
      patient: true,
      transfers: { where: transferScope(a), include: transferInclude, orderBy: { transferredAt: "desc" } },
    },
  });
  check(row, 404, missing);
  return row;
}
export async function transfers(tx: Tx, a: Actor, q: Query) {
  const text = match(q.q);
  const where: Prisma.AppointmentTransferWhereInput = {
    AND: [
      transferScope(a),
      { branchId: q.branchId },
      {
        OR: [
          { fromDoctor: { user: { name: text } } },
          { toDoctor: { user: { name: text } } },
          { branch: { name: text } },
          { initiatedBy: { name: text } },
        ],
      },
    ],
  };
  const dir = q.dir ?? "desc";
  const items = await tx.appointmentTransfer.findMany({
    where,
    ...paging(q),
    include: transferInclude,
    orderBy: [
      q.sort === "from" ? { fromDoctor: { user: { name: dir } } } : { transferredAt: dir },
      { id: "asc" },
    ],
  });
  return { items, total: await tx.appointmentTransfer.count({ where }) };
}
export async function auditHistory(tx: Tx, a: Actor, q: Query) {
  admin(a);
  const text = match(q.q);
  const where: Prisma.AuditLogWhereInput = {
    OR: [{ action: text }, { actor: { name: text } }, { changeSummary: text }, { entityType: text }],
  };
  const dir = q.dir ?? "desc";
  const items = await tx.auditLog.findMany({
    where,
    ...paging(q),
    include: { actor: names },
    orderBy: [q.sort === "action" ? { action: dir } : { createdAt: dir }, { id: "asc" }],
  });
  return { items, total: await tx.auditLog.count({ where }) };
}
export const inboxScope = (a: Actor): Prisma.NotificationWhereInput => ({
  recipientUserId: a.id,
  ...(isAdmin(a) ? {} : { appointment: { branchId: { in: a.branchIds } } }),
});
export async function inbox(tx: Tx, a: Actor, q: Query) {
  const text = match(q.q);
  const where: Prisma.NotificationWhereInput = {
    ...inboxScope(a),
    ...(q.scope === "unread" ? { readAt: null } : {}),
    OR: [{ title: text }, { message: text }],
  };
  const dir = q.dir ?? "desc";
  const records = await tx.notification.findMany({
    where,
    ...paging(q),
    orderBy: [q.sort === "title" ? { title: dir } : { createdAt: dir }, { id: "asc" }],
    include: { appointment: { select: { doctorId: true } } },
  });
  const items = records.map(({ appointment, ...r }) => ({
    ...r,
    canOpen: isAdmin(a) || appointment.doctorId === a.doctorId,
  }));
  const unread = await tx.notification.count({ where: { ...inboxScope(a), readAt: null } });
  return { items, total: await tx.notification.count({ where }), unread };
}

export async function dashboard(tx: Tx, a: Actor) {
  const today: Prisma.AppointmentWhereInput = {
    ...access(a),
    ...(await period(tx, a, "today")),
    status: { not: "CANCELLED" },
  };
  const total = await tx.appointment.count({ where: today });
  const pending = await tx.appointment.count({ where: { ...today, status: "SCHEDULED" } });
  const completed = await tx.appointment.count({ where: { ...today, status: "COMPLETED" } });
  const distinct = await tx.appointment.groupBy({ by: ["patientId"], where: today });
  const now = new Date();
  const next = await tx.appointment.findMany({
    where: { ...access(a), status: "SCHEDULED", endsAt: { gt: now } },
    include: visitInclude,
    orderBy: [{ startsAt: "asc" }, { id: "asc" }],
    take: 3,
  });
  const visits = await tx.appointment.findMany({
    where: today,
    include: visitInclude,
    orderBy: [{ startsAt: "asc" }, { id: "asc" }],
    take: 6,
  });
  const branchCount = await tx.branch.count({
    where: { isActive: true, ...(isAdmin(a) ? {} : { id: { in: a.branchIds } }) },
  });
  const common = { total, pending, completed, patientsToday: distinct.length, branchCount, next, visits };
  if (!isAdmin(a)) {
    const upcoming = await tx.appointment.findMany({
      where: { ...access(a), ...(await period(tx, a, "upcoming")) },
      include: visitInclude,
      orderBy: { startsAt: "asc" },
      take: 6,
    });
    return { ...common, role: "DOCTOR" as const, upcoming };
  }
  const docs = await tx.doctor.findMany({
    where: { isActive: true },
    select: publicDoctor.select,
    orderBy: { user: { name: "asc" } },
    take: 5,
  });
  const doctorCount = await tx.doctor.count({ where: { isActive: true } });
  const patientCount = await tx.patient.count();
  const graph = await tx.$queryRaw<{ offsetDays: number; total: number }[]>`
    SELECT ((now() AT TIME ZONE b.timezone)::date - (v."startsAt" AT TIME ZONE b.timezone)::date) AS "offsetDays", count(*)::int AS total
    FROM "Appointment" v JOIN "Branch" b ON v."branchId"=b.id
    WHERE v.status <> 'CANCELLED' AND v."startsAt" >= now()-interval '32 days' AND v."startsAt" < now()+interval '2 days'
    GROUP BY 1`;
  const activity = Array.from(
    { length: 30 },
    (_, i) => graph.find((g) => g.offsetDays === 29 - i)?.total || 0,
  );
  return { ...common, role: "SUPER_ADMIN" as const, docs, doctorCount, patientCount, activity };
}
