"use client";
import { useState, useEffect, type ReactNode } from "react";
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronLeft, ChevronRight, Plus, Search, X } from "lucide-react";
import { DateTime } from "luxon";
import { api, useData, useDebounce } from "@/lib/browser";
import { age, dateLabel, display, local, params } from "@/lib/utils";
import type { Tables, Section } from "@/lib/types";
import { useApp, Loading, Empty, type Filters, type Action } from "./context";
import { Avatar } from "./art";
import { Button } from "./ui/button";

type Column = [string, string?];
const columns: Record<Section, Column[]> = {
  branches: [["Branch", "name"], ["Address"], ["Phone"], ["Time zone"], ["Status", "status"]],
  doctors: [
    ["Doctor", "name"],
    ["Specialization", "specialty"],
    ["Registration"],
    ["Branches"],
    ["Status", "status"],
  ],
  patients: [
    ["Patient", "name"],
    ["Patient ID", "number"],
    ["Age / gender"],
    ["Phone"],
    ["Registered", "date"],
  ],
  appointments: [
    ["Date & time", "date"],
    ["Patient", "name"],
    ["Doctor"],
    ["Branch"],
    ["Status", "status"],
  ],
  transfers: [
    ["Transferred", "date"],
    ["From doctor", "from"],
    ["To doctor"],
    ["Branch"],
    ["Initiated by"],
  ],
  notifications: [["Notification", "title"], ["Message"], ["Received", "date"], ["Status"]],
  audit: [["Date & time", "date"], ["Action", "action"], ["By"], ["Record"], ["Change"]],
};
const create: Partial<Record<Section, [string, Action]>> = {
  branches: ["Add branch", { kind: "branch" }],
  doctors: ["Add doctor", { kind: "doctor" }],
  patients: ["Register patient", { kind: "patient" }],
  appointments: ["New appointment", { kind: "book" }],
};
const placeholders: Record<Section, string> = {
  patients: "Name, ID or phone",
  doctors: "Doctor, specialty or branch",
  branches: "Name, address or phone",
  appointments: "Patient, ID, doctor or branch",
  transfers: "Doctor or branch",
  notifications: "Title or message",
  audit: "Action, person or record",
};
function Person({ name, sub }: { name: string; sub?: string }) {
  return (
    <span className="person">
      <Avatar name={name} size={34} />
      <span>
        <b>{name}</b>
        {sub && <small>{sub}</small>}
      </span>
    </span>
  );
}
function Active({ yes }: { yes: boolean }) {
  return (
    <span className={"status " + (yes ? "COMPLETED" : "CANCELLED")}>{yes ? "Active" : "Inactive"}</span>
  );
}
function item<T extends Section>(
  row: Tables[Section]["items"][number],
  section: T,
): Tables[T]["items"][number] {
  return row as Tables[T]["items"][number];
}

export function Directory({ section, initial }: { section: Section; initial: Filters }) {
  const { version, admin, open, invalidate } = useApp();
  const [input, search] = useState(""),
    q = useDebounce(input);
  const [filter, change] = useState<Filters>(initial);
  const [page, select] = useState(1);
  const [sort, order] = useState({ sort: "", dir: "" });
  const [failure, fail] = useState("");
  const size = 9;
  const result = useData<Tables[Section]>(section + params({ ...filter, q, ...sort, size, page }), version);
  const { data } = result;
  const schedule = section === "appointments";
  const branchFilter = schedule || section === "doctors" || section === "transfers";
  const branches = useData<Tables["branches"]>(branchFilter ? "branches?size=100" : null, version, true);
  const doctors = useData<Tables["doctors"]>(admin && schedule ? "doctors?size=100" : null, version, true);
  const max = Math.max(1, Math.ceil((data?.total || 0) / size));
  useEffect(() => {
    if (data && page > max) select(max);
  }, [max, data, page]);
  function set(f: Filters) {
    change({ ...filter, ...f });
    select(1);
  }
  function toggle(col: string) {
    order({ sort: col, dir: col === sort.sort && sort.dir === "asc" ? "desc" : "asc" });
    select(1);
  }
  const hasFilter = Object.values(filter).some((value) => value && value !== "all") || input;
  function cells(row: Tables[Section]["items"][number]): [ReactNode[], () => void, string] {
    switch (section) {
      case "branches": {
        const b = item(row, section);
        return [
          [<b>{b.name}</b>, b.address, b.phone, b.timezone, <Active yes={b.isActive} />],
          () => open({ kind: "branch", row: b }),
          "Edit",
        ];
      }
      case "doctors": {
        const d = item(row, section);
        return [
          [
            <Person name={d.user.name} sub={d.user.email} />,
            d.specialization,
            d.registrationNumber,
            d.assignments.map((x) => x.branch.name).join(", "),
            <Active yes={d.isActive} />,
          ],
          () => open({ kind: "doctor", row: d }),
          "Edit",
        ];
      }
      case "patients": {
        const p = item(row, section);
        return [
          [
            <Person name={p.fullName} />,
            p.patientNumber,
            age(p.dateOfBirth) + " · " + p.gender,
            p.phone,
            DateTime.fromISO(p.createdAt).toFormat("dd LLL yyyy"),
          ],
          () => open({ kind: "patientDetail", row: p }),
          "View",
        ];
      }
      case "appointments": {
        const v = item(row, section);
        return [
          [
            <>
              <b>{local(v).toFormat("dd LLL yyyy")}</b>
              <small>{local(v).toFormat("h:mm a ZZZZ")}</small>
            </>,
            <Person name={v.patient.fullName} sub={v.patient.patientNumber} />,
            v.doctor.user.name,
            v.branch.name,
            <span className={"status " + v.status}>{display(v.status)}</span>,
          ],
          () => open({ kind: "visit", id: v.id }),
          "Details",
        ];
      }
      case "transfers": {
        const t = item(row, section);
        return [
          [
            dateLabel(t.transferredAt),
            t.fromDoctor.user.name,
            t.toDoctor.user.name,
            t.branch.name,
            t.initiatedBy.name,
          ],
          () => open({ kind: "transferLog", row: t }),
          "View",
        ];
      }
      case "audit": {
        const a = item(row, section);
        return [
          [
            dateLabel(a.createdAt),
            <b>{a.action}</b>,
            a.actor.name,
            a.entityType,
            <span className="clamp">{a.changeSummary}</span>,
          ],
          () => open({ kind: "auditLog", row: a }),
          "View",
        ];
      }
      case "notifications": {
        const n = item(row, section);
        return [
          [
            <b>{n.title}</b>,
            n.message,
            dateLabel(n.createdAt),
            <span className={"status " + (n.readAt ? "" : "SCHEDULED")}>
              {n.readAt ? "Read" : "Unread"}
            </span>,
          ],
          async () => {
            try {
              if (!n.readAt) {
                await api("notifications/" + n.id + "/read", "PATCH");
                invalidate();
              }
              if (n.canOpen) open({ kind: "visit", id: n.appointmentId });
            } catch (e) {
              fail((e as Error).message);
            }
          },
          n.canOpen ? "Open" : !n.readAt ? "Mark read" : "",
        ];
      }
    }
  }
  const createAction = create[section];
  return (
    <section className="directory">
      <div className="toolbar">
        <div className="filters">
          <label className="icon-input filter-search">
            <Search />
            <input
              aria-label={"Search " + section}
              placeholder={placeholders[section]}
              value={input}
              onChange={(e) => {
                search(e.target.value);
                select(1);
              }}
              maxLength={120}
            />
          </label>
          {schedule && (
            <>
              <select
                aria-label="Period"
                value={filter.scope || "all"}
                onChange={(e) => set({ scope: e.target.value, date: "" })}
              >
                <option value="all">All dates</option>
                <option value="today">Today</option>
                <option value="next">Current &amp; upcoming</option>
                <option value="upcoming">From tomorrow</option>
                <option value="history">History</option>
              </select>
              <input
                type="date"
                aria-label="Appointment date"
                value={filter.date || ""}
                onChange={(e) => set({ date: e.target.value, scope: "all" })}
              />
            </>
          )}
          {branchFilter && (
            <select
              value={filter.branchId || ""}
              aria-label="Filter by branch"
              onChange={(e) => set({ branchId: e.target.value })}
            >
              <option value="">All branches</option>
              {branches.data?.items.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          )}
          {schedule && admin && (
            <select
              value={filter.doctorId || ""}
              aria-label="Filter by doctor"
              onChange={(e) => set({ doctorId: e.target.value })}
            >
              <option value="">All doctors</option>
              {doctors.data?.items.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.user.name}
                </option>
              ))}
            </select>
          )}
          {schedule && (
            <select
              aria-label="Status"
              value={filter.status || ""}
              onChange={(e) => set({ status: e.target.value })}
            >
              <option value="">All statuses</option>
              {["SCHEDULED", "COMPLETED", "CANCELLED", "NO_SHOW"].map((s) => (
                <option key={s} value={s}>
                  {display(s)}
                </option>
              ))}
            </select>
          )}
          {["doctors", "branches", "notifications"].includes(section) && (
            <select
              aria-label="Status"
              value={filter.scope || "all"}
              onChange={(e) => set({ scope: e.target.value })}
            >
              <option value="all">All statuses</option>
              {section === "notifications" ? (
                <option value="unread">Unread</option>
              ) : (
                <>
                  <option value="active">Active</option>
                  <option value="inactive">Inactive</option>
                </>
              )}
            </select>
          )}
          {hasFilter && (
            <button
              className="text-button"
              onClick={() => {
                change({});
                search("");
                select(1);
              }}
            >
              <X size={14} /> Clear{filter.patientId ? " patient filter" : ""}
            </button>
          )}
        </div>
        {admin && createAction && (
          <Button onClick={() => open(createAction[1])}>
            <Plus />
            {createAction[0]}
          </Button>
        )}
      </div>
      {failure && (
        <p role="alert" className="error">
          {failure}
        </p>
      )}
      {!data ? (
        <Loading {...result} />
      ) : (
        <>
          <div className="table-wrap">
            <table aria-label={section}>
              <thead>
                <tr>
                  {columns[section].map(([label, k]) => (
                    <th
                      key={label}
                      aria-sort={
                        k && sort.sort === k ? (sort.dir === "asc" ? "ascending" : "descending") : undefined
                      }
                    >
                      {k ? (
                        <button onClick={() => toggle(k)}>
                          {label}
                          {k === sort.sort ? (
                            sort.dir === "asc" ? (
                              <ArrowUp />
                            ) : (
                              <ArrowDown />
                            )
                          ) : (
                            <ArrowUpDown />
                          )}
                        </button>
                      ) : (
                        label
                      )}
                    </th>
                  ))}
                  <th>
                    <span className="sr-only">Action</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {data.items.map((row) => {
                  const [content, action, label] = cells(row);
                  return (
                    <tr key={row.id}>
                      {content.map((v, i) => (
                        <td key={i} data-label={columns[section][i][0]}>
                          {v}
                        </td>
                      ))}
                      <td>
                        {label ? (
                          <Button variant="outline" size="sm" onClick={action}>
                            {label}
                            <ChevronRight />
                          </Button>
                        ) : (
                          <small>Reassigned</small>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {!data.total && <Empty message={hasFilter ? "No matching records." : "No records yet."} />}
          </div>
          <footer>
            <span>
              {data.total ? (page - 1) * size + 1 : 0}–{Math.min(page * size, data.total)} of {data.total}
            </span>
            <div>
              <Button
                variant="outline"
                size="icon"
                aria-label="Previous page"
                disabled={page <= 1}
                onClick={() => select(page - 1)}
              >
                <ChevronLeft />
              </Button>
              {page} / {max}
              <Button
                variant="outline"
                size="icon"
                aria-label="Next page"
                disabled={page >= max}
                onClick={() => select(page + 1)}
              >
                <ChevronRight />
              </Button>
            </div>
          </footer>
        </>
      )}
    </section>
  );
}
