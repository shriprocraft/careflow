import { DateTime } from "luxon";
import { isAdmin, admin, type Actor } from "./auth";
import { check, missing, stale, overlap, type Tx } from "./db";
import { bookingBody, rescheduleBody, statusBody, transferBody } from "./validation";
import { audit, notify, signal, scheduleRelations, publicDoctor } from "./events";

export function access(a: Actor) {
  return isAdmin(a) ? {} : { doctorId: a.doctorId!, branchId: { in: a.branchIds } };
}

async function lockAppointment(tx: Tx, a: Actor, id: string, revision: number) {
  // Re-read only after the row lock. Serializable retries reload the caller and permissions.
  await tx.$queryRaw`SELECT id FROM "Appointment" WHERE id=${id}::uuid FOR UPDATE`;
  const row = await tx.appointment.findFirst({ where: { id, ...access(a) }, include: scheduleRelations });
  check(row, 404, missing);
  check(row.revision === revision, 409, stale);
  check(row.status === "SCHEDULED", 409, "Only scheduled appointments can be changed.");
  return row;
}
const available = {
  isActive: true,
  doctor: { isActive: true, user: { isActive: true } },
  branch: { isActive: true },
} as const;
async function eligible(tx: Tx, branchId: string, doctorId: string) {
  const assignment = await tx.doctorBranch.findFirst({
    where: { branchId, doctorId, ...available },
    include: { branch: { select: { timezone: true } } },
  });
  check(assignment, 409, "Select an active doctor assigned to this branch.");
  return assignment.branch.timezone;
}

export async function choices(tx: Tx, a: Actor, id: string) {
  const visit = await tx.appointment.findFirst({ where: { id, ...access(a), status: "SCHEDULED" } });
  check(visit, 404, missing);
  const rows = await tx.doctorBranch.findMany({
    where: {
      branchId: visit.branchId,
      doctorId: { not: visit.doctorId },
      ...available,
      doctor: {
        ...available.doctor,
        appointments: {
          none: {
            status: { not: "CANCELLED" },
            startsAt: { lt: visit.endsAt },
            endsAt: { gt: visit.startsAt },
          },
        },
      },
    },
    select: { doctor: publicDoctor },
    orderBy: { doctor: { user: { name: "asc" } } },
  });
  return rows.map((r) => r.doctor);
}
export function interval(data: { date: string; time: string; minutes: number }, zone: string) {
  const wall = data.date + "T" + data.time;
  const start = DateTime.fromISO(wall, { zone });
  check(
    start.isValid &&
      start.toFormat("yyyy-MM-dd'T'HH:mm") === wall &&
      start.getPossibleOffsets().length === 1,
    400,
    "This time is ambiguous or unavailable in the branch time zone. Choose a different time.",
  );
  check(start.toMillis() >= Date.now() - 60000, 400, "Choose a current or future slot.");
  return { startsAt: start.toJSDate(), endsAt: start.plus({ minutes: data.minutes }).toJSDate() };
}
async function free(
  tx: Tx,
  slot: { startsAt: Date; endsAt: Date },
  doctorId: string,
  patientId: string,
  id?: string,
) {
  const conflict = await tx.appointment.findFirst({
    where: {
      OR: [{ doctorId }, { patientId }],
      ...(id ? { id: { not: id } } : {}),
      status: { not: "CANCELLED" },
      startsAt: { lt: slot.endsAt },
      endsAt: { gt: slot.startsAt },
    },
    select: { id: true },
  });
  check(!conflict, 409, overlap);
}
export async function book(tx: Tx, a: Actor, body: unknown) {
  admin(a);
  const input = bookingBody.parse(body);
  const { doctorId, branchId, patientId, notes } = input;
  const zone = await eligible(tx, branchId, doctorId);
  check(await tx.patient.findUnique({ where: { id: patientId }, select: { id: true } }), 404, missing);
  const slot = interval(input, zone);
  await free(tx, slot, doctorId, patientId);
  const result = await tx.appointment.create({
    data: { ...slot, doctorId, branchId, patientId, notes },
    include: scheduleRelations,
  });
  await notify(tx, "ASSIGNED", result);
  await audit(
    tx,
    a.id,
    "Appointment",
    result.id,
    "Appointment booked",
    result.branch.name + " · " + result.doctor.user.name + " · " + slot.startsAt.toISOString(),
  );
  return { id: result.id, revision: result.revision };
}
export async function editVisit(tx: Tx, a: Actor, id: string, body: unknown) {
  admin(a);
  const values = rescheduleBody.parse(body);
  const visit = await lockAppointment(tx, a, id, values.revision);
  const zone = await eligible(tx, values.branchId, visit.doctorId);
  const slot = interval(values, zone);
  await free(tx, slot, visit.doctorId, visit.patientId, id);
  const row = await tx.appointment.update({
    where: { id },
    data: { ...slot, branchId: values.branchId, notes: values.notes, revision: { increment: 1 } },
    include: scheduleRelations,
  });
  await notify(tx, "UPDATED", row);
  await audit(
    tx,
    a.id,
    "Appointment",
    id,
    "Appointment updated",
    visit.branch.name +
      " " +
      visit.startsAt.toISOString() +
      " → " +
      row.branch.name +
      " " +
      row.startsAt.toISOString(),
  );
  return { id, revision: row.revision };
}
export async function setStatus(tx: Tx, a: Actor, id: string, body: unknown) {
  admin(a);
  const { status, revision } = statusBody.parse(body);
  const visit = await lockAppointment(tx, a, id, revision);
  check(
    status === "CANCELLED" || visit.startsAt.getTime() <= Date.now(),
    400,
    "Wait until the appointment starts to record its outcome.",
  );
  const row = await tx.appointment.update({
    where: { id },
    data: { status, revision: { increment: 1 } },
    include: scheduleRelations,
  });
  if (status === "CANCELLED") await notify(tx, "CANCELLED", row);
  else await signal(tx, row.doctor.userId);
  await audit(
    tx,
    a.id,
    "Appointment",
    id,
    { COMPLETED: "Visit completed", CANCELLED: "Appointment cancelled", NO_SHOW: "Marked no-show" }[status],
    row.branch.name + " · " + row.doctor.user.name,
  );
  return { id, revision: row.revision };
}
export async function transfer(tx: Tx, a: Actor, id: string, body: unknown) {
  const { revision, doctorId, reason } = transferBody.parse(body);
  const from = await lockAppointment(tx, a, id, revision);
  check(doctorId !== from.doctorId, 400, "Choose a different doctor.");
  check(
    +from.endsAt > Date.now(),
    409,
    "This slot has ended. Ask an administrator to reschedule it first.",
  );
  await eligible(tx, from.branchId, doctorId);
  await free(tx, from, doctorId, from.patientId, id);
  const to = await tx.appointment.update({
    where: { id },
    data: { doctorId, revision: { increment: 1 } },
    include: scheduleRelations,
  });
  await tx.appointmentTransfer.create({
    data: {
      appointmentId: id,
      branchId: from.branchId,
      fromDoctorId: from.doctorId,
      toDoctorId: doctorId,
      initiatedByUserId: a.id,
      reason,
    },
  });
  await notify(tx, "TRANSFERRED", to);
  await signal(tx, from.doctor.userId);
  await audit(
    tx,
    a.id,
    "Appointment",
    id,
    "Appointment transferred",
    from.doctor.user.name + " → " + to.doctor.user.name + " · " + to.branch.name,
  );
  return { id, revision: to.revision };
}
