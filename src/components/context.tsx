"use client";
import { createContext, useContext } from "react";
import type { User, Screen, Branch, Patient, Doctor, VisitDetail, Transfer, Audit } from "@/lib/types";
import { LoaderCircle, CalendarDays } from "lucide-react";
import { Button } from "./ui/button";

export type Filters = {
  scope?: string;
  status?: string;
  doctorId?: string;
  branchId?: string;
  patientId?: string;
  date?: string;
};
export type Action =
  | { kind: "branch"; row?: Branch }
  | { kind: "doctor"; row?: Doctor }
  | { kind: "patient"; row?: Patient }
  | { kind: "profile" | "password" | "search" | "logout" | "menu" }
  | { kind: "patientDetail"; row: Patient }
  | { kind: "transferLog"; row: Transfer }
  | { kind: "auditLog"; row: Audit }
  | { kind: "book"; patient?: Patient }
  | { kind: "visit"; id: string }
  | { kind: "transfer" | "edit" | "cancel" | "complete" | "absent"; visit: VisitDetail };
export type Controls = {
  user: User;
  admin: boolean;
  demo: boolean;
  version: number;
  open: (action: Action | null) => void;
  go: (s: Screen, filters?: Filters) => void;
  done: (message: string) => void;
  invalidate: () => void;
};
export const Context = createContext<Controls | null>(null);
export const useApp = () => useContext(Context)!;
export function Loading({ error, retry }: { error?: string; retry?: () => void }) {
  return (
    <div className="empty" role="status">
      {error ? (
        <>
          <span>{error}</span>
          {retry && (
            <Button size="sm" variant="outline" onClick={retry}>
              Try again
            </Button>
          )}
        </>
      ) : (
        <>
          <LoaderCircle className="animate-spin" size={22} />
          Loading…
        </>
      )}
    </div>
  );
}
export function Empty({ message }: { message: string }) {
  return (
    <div className="empty">
      <CalendarDays size={25} />
      {message}
    </div>
  );
}
