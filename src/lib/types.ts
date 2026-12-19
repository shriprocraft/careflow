import type * as svc from "../server/queries";
import type { choices } from "../server/scheduling";
import type { Actor } from "../server/auth";

type Wire<T> = T extends Date
  ? string
  : T extends (infer V)[]
    ? Wire<V>[]
    : T extends object
      ? { [P in keyof T]: Wire<T[P]> }
      : T;
type Result<T extends (...args: never[]) => unknown> = Wire<Awaited<ReturnType<T>>>;
export type User = Actor;
export type Dashboard = Result<typeof svc.dashboard>;
export type Eligible = Result<typeof choices>;
export type VisitDetail = Result<typeof svc.appointment>;
export type Tables = {
  branches: Result<typeof svc.branches>;
  doctors: Result<typeof svc.doctors>;
  patients: Result<typeof svc.patients>;
  appointments: Result<typeof svc.appointments>;
  transfers: Result<typeof svc.transfers>;
  audit: Result<typeof svc.auditHistory>;
  notifications: Result<typeof svc.inbox>;
};
export type Section = keyof Tables;
export type Screen = Section | "dashboard";
export type Doctor = Tables["doctors"]["items"][number];
export type Branch = Tables["branches"]["items"][number];
export type Visit = Tables["appointments"]["items"][number];
export type Patient = Tables["patients"]["items"][number];
export type Transfer = Tables["transfers"]["items"][number];
export type NotificationItem = Tables["notifications"]["items"][number];
export type Audit = Tables["audit"]["items"][number];
