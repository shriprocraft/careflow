import { z } from "zod";
import { DateTime, IANAZone } from "luxon";
const clean = (label: string, max = 100, min = 1) =>
  z
    .string()
    .trim()
    .min(min, label + " is required.")
    .max(max, label + " is too long.")
    .transform((v) => v.replace(/\s+/g, " "));
const phone = z
  .string()
  .trim()
  .max(26)
  .regex(/^\+?[\d ()-]+$/, "Enter a valid phone number.")
  .transform((v) => v.replace(/[^\d]/g, ""))
  .pipe(z.string().regex(/^\d{7,15}$/, "Enter 7 to 15 phone digits."));
export const uuid = z.uuid();
export const email = z.email({ error: "Enter a valid email address." }).max(254).toLowerCase();
export const password = z.string().min(12, "Use at least 12 characters.").max(128);
export const loginBody = z.strictObject({ email, password: z.string().min(1).max(128) });
export const passwordBody = z.strictObject({ current: z.string().min(1).max(128), password });
const revision = z.number().int().positive();
const notes = z
  .string()
  .trim()
  .max(500)
  .optional()
  .transform((v) => v || null);
const updatedAt = z.iso.datetime().optional();
export const branchBody = z.strictObject({
  name: clean("Branch name", 80, 2),
  address: clean("Address", 300),
  phone,
  timezone: z
    .string()
    .max(80)
    .refine((v) => IANAZone.isValidZone(v) && !/^[+-]/.test(v), "Choose a valid IANA time zone."),
  isActive: z.boolean(),
  updatedAt,
});
export const doctorBody = z.strictObject({
  name: clean("Doctor name", 80, 2),
  email,
  password: password.optional(),
  registrationNumber: clean("Registration number", 50).transform((v) => v.toUpperCase()),
  specialization: clean("Specialization", 90),
  branchIds: z
    .array(uuid)
    .min(1, "Assign at least one branch.")
    .max(250)
    .refine((ids) => new Set(ids).size === ids.length),
  isActive: z.boolean(),
  updatedAt,
});
export const patientBody = z.strictObject({
  fullName: clean("Patient name", 100, 2),
  phone,
  address: clean("Address", 300),
  dateOfBirth: z.iso
    .date()
    .refine(
      (v) => v >= "1850-01-01" && v <= DateTime.now().setZone("Asia/Kolkata").toISODate()!,
      "Enter a valid date of birth.",
    ),
  gender: z.enum(["Female", "Male", "Other", "Prefer not to say"]),
  updatedAt,
});
export const bookingBody = z.strictObject({
  doctorId: uuid,
  branchId: uuid,
  patientId: uuid,
  date: z.iso.date(),
  time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  minutes: z.number().int().min(5).max(480),
  notes,
});
export const rescheduleBody = bookingBody.omit({ doctorId: true, patientId: true }).extend({ revision });
export const statusBody = z.strictObject({
  revision,
  status: z.enum(["CANCELLED", "NO_SHOW", "COMPLETED"]),
});
export const transferBody = z.strictObject({ revision, doctorId: uuid, reason: notes });
export const querySchema = z.strictObject({
  q: z.string().trim().max(120).default(""),
  page: z.coerce.number().int().min(1).max(1000000).default(1),
  size: z.coerce.number().int().min(1).max(100).default(10),
  sort: z.enum(["name", "date", "number", "action", "status", "title", "from", "specialty"]).optional(),
  dir: z.enum(["asc", "desc"]).optional(),
  branchId: uuid.optional(),
  doctorId: uuid.optional(),
  patientId: uuid.optional(),
  date: z.iso.date().optional(),
  scope: z
    .enum(["today", "next", "upcoming", "history", "all", "unread", "active", "inactive"])
    .default("all"),
  status: z.enum(["SCHEDULED", "CANCELLED", "NO_SHOW", "COMPLETED"]).optional(),
});
export type Query = z.infer<typeof querySchema>;
