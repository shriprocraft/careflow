import type { Tx } from "./db";
import type { Notice } from "../generated/prisma/client";
import { DateTime } from "luxon";

// PostgreSQL delivers these invalidations only after the surrounding transaction commits.
// No patient details go into the channel. Reconnects read the durable inbox again.
export async function signal(tx: Tx, ...recipients: string[]) {
  for (const key of new Set(recipients)) await tx.$queryRaw`SELECT pg_notify('careflow', ${key})::text`;
}
export async function audit(
  tx: Tx,
  actorUserId: string,
  entityType: string,
  entityId: string,
  action: string,
  changeSummary: string,
) {
  await tx.auditLog.create({ data: { actorUserId, entityType, entityId, action, changeSummary } });
  await signal(tx, "admins");
}
export const publicDoctor = {
  select: { id: true, specialization: true, user: { select: { name: true } } },
} as const;
export const scheduleRelations = {
  branch: { select: { id: true, name: true, timezone: true } },
  doctor: { select: { ...publicDoctor.select, userId: true } },
} as const;
const titles: Record<Notice, string> = {
  ASSIGNED: "New appointment",
  UPDATED: "Appointment updated",
  CANCELLED: "Appointment cancelled",
  TRANSFERRED: "Appointment transferred to you",
};
export async function notify(
  tx: Tx,
  type: Notice,
  visit: {
    id: string;
    startsAt: Date;
    branch: { name: string; timezone: string };
    doctor: { userId: string };
  },
) {
  const recipientUserId = visit.doctor.userId;
  const time = DateTime.fromJSDate(visit.startsAt)
    .setZone(visit.branch.timezone)
    .setLocale("en")
    .toFormat("d LLL yyyy, h:mm a ZZZZ");
  await tx.notification.create({
    data: {
      type,
      title: titles[type],
      message: visit.branch.name + " · " + time,
      recipientUserId,
      appointmentId: visit.id,
    },
  });
  await signal(tx, recipientUserId);
  if (type === "TRANSFERRED") {
    const admins = await tx.user.findMany({
      where: { role: "SUPER_ADMIN", isActive: true },
      select: { id: true },
    });
    if (admins.length)
      await tx.notification.createMany({
        data: admins.map((u) => ({
          type,
          title: "Appointment transferred",
          message: visit.branch.name + " · " + time,
          recipientUserId: u.id,
          appointmentId: visit.id,
        })),
      });
  }
}
