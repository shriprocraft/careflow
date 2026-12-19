import { admin, type Actor } from "./auth";
import { check, missing, stale, type Tx } from "./db";
import { branchBody, doctorBody, patientBody } from "./validation";
import { audit, signal } from "./events";
import type { z } from "zod";

function version(old: { updatedAt: Date } | null, stamp?: string) {
  check(old, 404, missing);
  check(old.updatedAt.toISOString() === stamp, 409, stale);
}
export async function saveBranch(tx: Tx, a: Actor, id: string | undefined, body: unknown) {
  admin(a);
  const { updatedAt, ...data } = branchBody.parse(body);
  if (id) {
    const old = await tx.branch.findUnique({ where: { id } });
    version(old, updatedAt);
    if (!data.isActive || old?.timezone !== data.timezone) {
      const open = await tx.appointment.count({ where: { branchId: id, status: "SCHEDULED" } });
      check(
        !open,
        409,
        "Resolve scheduled appointments before deactivating this branch or changing its time zone.",
      );
    }
  }
  const result = id ? await tx.branch.update({ where: { id }, data }) : await tx.branch.create({ data });
  if (id) {
    const staff = await tx.doctorBranch.findMany({
      where: { branchId: id, isActive: true },
      select: { doctor: { select: { userId: true } } },
    });
    await signal(tx, ...staff.map((d) => d.doctor.userId));
  }
  await audit(
    tx,
    a.id,
    "Branch",
    result.id,
    id ? "Branch updated" : "Branch created",
    result.name + " · " + (data.isActive ? "Active" : "Inactive"),
  );
  return { id: result.id };
}

export async function saveDoctor(
  tx: Tx,
  a: Actor,
  id: string | undefined,
  body: z.infer<typeof doctorBody>,
  passwordHash?: string,
) {
  admin(a);
  const { name, email, specialization, registrationNumber, isActive, branchIds, updatedAt } = body;
  const previous = id
    ? await tx.doctor.findUnique({
        where: { id },
        include: { assignments: { where: { isActive: true } }, user: { select: { email: true } } },
      })
    : null;
  if (id) version(previous, updatedAt);
  const branches = await tx.branch.findMany({ where: { id: { in: branchIds } } });
  check(
    branches.length === branchIds.length &&
      branches.every((b) => b.isActive || previous?.assignments.some((d) => d.branchId === b.id)),
    400,
    "Select valid, active branches.",
  );
  check(!isActive || branches.some((b) => b.isActive), 409, "An active doctor needs an active branch.");
  if (id) {
    const open = await tx.appointment.count({
      where: { doctorId: id, status: "SCHEDULED", ...(isActive ? { branchId: { notIn: branchIds } } : {}) },
    });
    check(
      !open,
      409,
      "Reassign or close scheduled appointments before removing a branch or deactivating this doctor.",
    );
  }
  const profile = { specialization, registrationNumber, isActive };
  const identity = { name, email, isActive };
  let doctor;
  if (previous) {
    doctor = await tx.doctor.update({
      where: { id },
      data: {
        ...profile,
        updatedAt: new Date(),
        user: { update: { ...identity, ...(passwordHash ? { passwordHash } : {}) } },
      },
    });
    if (!isActive || passwordHash || previous.user.email !== email)
      await tx.session.deleteMany({ where: { userId: doctor.userId } });
    await tx.doctorBranch.updateMany({
      where: { doctorId: doctor.id, branchId: { notIn: branchIds } },
      data: { isActive: false },
    });
  } else {
    check(passwordHash, 400, "Set an initial password for this doctor.");
    doctor = await tx.doctor.create({
      data: { ...profile, user: { create: { ...identity, role: "DOCTOR", passwordHash } } },
    });
  }
  for (const branchId of branchIds) {
    const pair = { doctorId: doctor.id, branchId };
    await tx.doctorBranch.upsert({
      where: { doctorId_branchId: pair },
      create: pair,
      update: { isActive: true },
    });
  }
  await audit(
    tx,
    a.id,
    "Doctor",
    doctor.id,
    previous ? "Doctor updated" : "Doctor registered",
    [
      name,
      isActive ? "Active" : "Inactive",
      branches.map((b) => b.name).join(", "),
      previous && passwordHash ? "Password reset" : "",
    ]
      .filter(Boolean)
      .join(" · "),
  );
  await signal(tx, doctor.userId);
  return { id: doctor.id };
}

export async function savePatient(tx: Tx, a: Actor, id: string | undefined, body: unknown) {
  admin(a);
  const { updatedAt, dateOfBirth, ...values } = patientBody.parse(body);
  const data = { ...values, dateOfBirth: new Date(dateOfBirth) };
  if (id) version(await tx.patient.findUnique({ where: { id } }), updatedAt);
  const duplicate = await tx.patient.findFirst({
    where: {
      fullName: { equals: data.fullName, mode: "insensitive" },
      dateOfBirth: data.dateOfBirth,
      phone: data.phone,
      ...(id ? { id: { not: id } } : {}),
    },
  });
  check(
    !duplicate,
    409,
    "This patient is already registered as " + duplicate?.patientNumber + ". Search by patient number.",
  );
  const result = id ? await tx.patient.update({ where: { id }, data }) : await tx.patient.create({ data });
  await audit(
    tx,
    a.id,
    "Patient",
    result.id,
    id ? "Patient updated" : "Patient registered",
    result.patientNumber,
  );
  if (id) {
    const affected = await tx.appointment.findMany({
      where: { patientId: id },
      distinct: ["doctorId"],
      select: { doctor: { select: { userId: true } } },
    });
    await signal(tx, ...affected.map((r) => r.doctor.userId));
  }
  return { id: result.id, patientNumber: result.patientNumber };
}
