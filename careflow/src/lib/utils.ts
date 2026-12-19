import { type ClassValue, clsx } from "clsx";
import { twMerge } from "tailwind-merge";
import { DateTime } from "luxon";
import type { Visit } from "./types";
export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
export function local(v: Pick<Visit, "startsAt" | "branch">) {
  return DateTime.fromISO(v.startsAt, { zone: v.branch.timezone }).setLocale("en");
}
export const dateLabel = (iso: string) =>
  DateTime.fromISO(iso).setLocale("en").toFormat("dd LLL yyyy, h:mm a");
export const birth = (iso: string) =>
  DateTime.fromISO(iso.slice(0, 10)).setLocale("en").toFormat("dd LLL yyyy");
export const age = (iso: string) =>
  Math.max(0, Math.floor(DateTime.now().diff(DateTime.fromISO(iso.slice(0, 10)), "years").years));
export const display = (s: string) =>
  ({ SCHEDULED: "Scheduled", NO_SHOW: "No-show", CANCELLED: "Cancelled", COMPLETED: "Completed" })[s] || s;
export function initials(s: string) {
  return s
    .replace(/^Dr\.\s*/i, "")
    .split(" ")
    .map((v) => v[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
}
export function params(p: Record<string, string | number | undefined>) {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(p)) if (v !== undefined && v !== "") q.set(k, String(v));
  return q.toString() ? "?" + q : "";
}
