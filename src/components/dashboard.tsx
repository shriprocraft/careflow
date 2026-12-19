"use client";
import { useState } from "react";
import { DateTime } from "luxon";
import {
  ArrowUpRight,
  CalendarDays,
  ChevronRight,
  Clock3,
  Plus,
  Stethoscope,
  UsersRound,
  UserRoundPlus,
  Building2,
  ArrowLeftRight,
  CalendarCheck2,
  CalendarClock,
  CheckCheck,
  type LucideIcon,
} from "lucide-react";
import { Clinician, Avatar, Portrait } from "./art";
import { Button } from "./ui/button";
import { useApp, Loading, Empty } from "./context";
import { useData } from "@/lib/browser";
import { display, local } from "@/lib/utils";
import type { Dashboard, Visit } from "@/lib/types";

function BlockTitle({ label, action }: { label: string; action: () => void }) {
  return (
    <div className="block-title">
      <h2>{label}</h2>
      <button onClick={action}>
        View all <ChevronRight size={14} />
      </button>
    </div>
  );
}
function Metric({
  icon: Icon,
  title,
  total,
  click,
}: {
  icon: LucideIcon;
  title: string;
  total: number;
  click: () => void;
}) {
  return (
    <button className="metric" onClick={click}>
      <span>
        <Icon size={22} strokeWidth={1.75} />
      </span>
      <div>
        <small>{title}</small>
        <strong>{total.toLocaleString("en-IN")}</strong>
      </div>
      <ChevronRight size={19} />
    </button>
  );
}
function Slot({ row: v, featured }: { row: Visit; featured: boolean }) {
  const { open, admin } = useApp();
  const start = local(v);
  const day = start.hasSame(DateTime.now().setZone(v.branch.timezone), "day")
    ? "Today"
    : start.toFormat("dd LLL");
  return (
    <button
      className={"slot" + (featured ? " selected" : "")}
      onClick={() => open({ kind: "visit", id: v.id })}
    >
      <span className="slot-top">
        <Clock3 size={15} />
        {start.toFormat("h:mm a")}
        <ArrowUpRight size={17} />
      </span>
      <strong>{v.patient.fullName}</strong>
      <small>
        {day} · {v.branch.name}
      </small>
      <span className="slot-footer">
        <Avatar name={admin ? v.doctor.user.name : v.patient.fullName} size={24} />
        {admin ? v.doctor.user.name : v.patient.patientNumber}
      </span>
    </button>
  );
}
function VisitList({ visits, today = false }: { visits: Visit[]; today?: boolean }) {
  const { open } = useApp();
  return visits.length ? (
    <div className="visit-list">
      {visits.map((v) => (
        <button key={v.id} onClick={() => open({ kind: "visit", id: v.id })}>
          <span>
            {local(v).toFormat(today ? "h:mm a" : "dd LLL")}
            <small>{today ? v.branch.name : local(v).toFormat("h:mm a")}</small>
          </span>
          <div>
            <b>{v.patient.fullName}</b>
            <small>{today ? v.patient.patientNumber : v.branch.name}</small>
          </div>
          {today && <span className={"status " + v.status}>{display(v.status)}</span>}
          <ChevronRight size={16} />
        </button>
      ))}
    </div>
  ) : (
    <Empty message="No appointments to show." />
  );
}
function Activity({ values }: { values: number[] }) {
  const [month, toggle] = useState(false),
    [hover, point] = useState<number | null>(null);
  const nums = month ? values : values.slice(-7);
  const max = Math.max(...nums, 1);
  const selected = hover ?? nums.indexOf(Math.max(...nums));
  const coords = nums.map((n, i) => ({ x: 16 + (608 * i) / (nums.length - 1), y: 139 - (n / max) * 99 }));
  const path = coords
    .map((p, i) => {
      if (!i) return `M ${p.x} ${p.y}`;
      const prev = coords[i - 1],
        d = (p.x - prev.x) * 0.43;
      return `C ${prev.x + d} ${prev.y} ${p.x - d} ${p.y} ${p.x} ${p.y}`;
    })
    .join(" ");
  const day = (i: number) =>
    DateTime.now()
      .minus({ days: nums.length - 1 - i })
      .setLocale("en");
  return (
    <section className="activity">
      <div className="block-title">
        <h2>Appointment volume</h2>
        <div className="segment">
          {["7 days", "30 days"].map((s, i) => (
            <button
              key={s}
              aria-pressed={!!i === month}
              onClick={() => {
                point(null);
                toggle(!!i);
              }}
            >
              {s}
            </button>
          ))}
        </div>
      </div>
      <div className="plot" onMouseLeave={() => point(null)}>
        <svg preserveAspectRatio="none" viewBox="0 0 640 155" aria-hidden>
          <defs>
            <linearGradient id="tint" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#aab3c7" stopOpacity=".17" />
              <stop offset="100%" stopColor="#d3d6d9" stopOpacity="0" />
            </linearGradient>
          </defs>
          {[40, 90, 140].map((y) => (
            <path key={y} stroke="#e5e6e7" strokeDasharray="3 5" d={`M16 ${y}h608`} />
          ))}
          <path d={path + " L624 143H16Z"} fill="url(#tint)" />
          <path d={path} stroke="#222938" strokeWidth="2.2" vectorEffect="non-scaling-stroke" fill="none" />
        </svg>
        {coords.map(({ x, y }, i) => (
          <button
            key={i}
            className="plot-point"
            style={{ left: x / 6.4 + "%", width: Math.min(5, 93 / nums.length) + "%" }}
            onPointerEnter={() => point(i)}
            onFocus={() => point(i)}
            onClick={() => point(i)}
            aria-label={day(i).toFormat("dd LLL") + ": " + nums[i] + " appointments"}
          >
            <i style={{ top: y / 1.55 + "%" }} className={selected === i ? "active" : ""}>
              {selected === i && <b>{nums[i]}</b>}
            </i>
            {(!month || i % 5 === 0 || i === 29) && <small>{day(i).toFormat(month ? "dd" : "ccc")}</small>}
          </button>
        ))}
      </div>
    </section>
  );
}
export function DashboardPage() {
  const { admin, user, version, go, open, demo } = useApp();
  const { data: d, error, retry } = useData<Dashboard>("dashboard", version);
  if (!d) return <Loading error={error} retry={retry} />;
  const now = DateTime.now().setLocale("en");
  const greeting = now.hour < 12 ? "morning" : now.hour < 17 ? "afternoon" : "evening";
  const name = (admin ? "" : "Dr. ") + user.name.replace(/^Dr\.\s*/i, "").split(" ")[0];
  const today = () => go("appointments", { scope: "today" });
  return (
    <div className="dashboard">
      <div className="primary">
        <section className="welcome">
          <div>
            <span className="date">
              <CalendarDays size={15} />
              {now.toFormat("cccc, d LLLL yyyy")}
            </span>
            <h2>
              Good {greeting}, {name}.
            </h2>
            <p>
              {admin ? (
                d.branchCount === 0 ? (
                  "Create your first branch to start scheduling."
                ) : (
                  <>
                    <b>{d.total}</b> appointment{d.total === 1 ? "" : "s"} today across{" "}
                    <b>{d.branchCount}</b> active branch{d.branchCount === 1 ? "" : "es"}.
                  </>
                )
              ) : (
                <>
                  You have <b>{d.pending}</b> pending appointment{d.pending === 1 ? "" : "s"} today.
                </>
              )}
            </p>
            {admin ? (
              <Button onClick={() => open({ kind: d.branchCount ? "book" : "branch" })}>
                <Plus />
                {d.branchCount ? "New appointment" : "Add branch"}
              </Button>
            ) : (
              <Button onClick={today}>
                View today’s list
                <ArrowUpRight />
              </Button>
            )}
          </div>
          <Clinician />
        </section>
        <section className="slots-section">
          <BlockTitle label="Next appointments" action={() => go("appointments", { scope: "next" })} />
          {d.next.length ? (
            <div className="slots">
              {d.next.map((v, i) => (
                <Slot key={v.id} row={v} featured={i === (d.next.length > 1 ? 1 : 0)} />
              ))}
            </div>
          ) : (
            <Empty message="No upcoming appointments scheduled." />
          )}
        </section>
        {admin && d.role === "SUPER_ADMIN" ? (
          <Activity values={d.activity} />
        ) : (
          <section className="today-list">
            <BlockTitle label="Today’s patients" action={today} />
            <VisitList visits={d.visits} today />
          </section>
        )}
      </div>
      <aside className="summary">
        <div className="metrics">
          {d.role === "SUPER_ADMIN" ? (
            <>
              <Metric icon={CalendarDays} title="Today’s appointments" total={d.total} click={today} />
              <Metric
                icon={Stethoscope}
                title="Active doctors"
                total={d.doctorCount}
                click={() => go("doctors", { scope: "active" })}
              />
              <Metric
                icon={UsersRound}
                title="Registered patients"
                total={d.patientCount}
                click={() => go("patients")}
              />
            </>
          ) : (
            <>
              <Metric icon={UsersRound} title="Patients today" total={d.patientsToday} click={today} />
              <Metric
                icon={CalendarClock}
                title="Pending today"
                total={d.pending}
                click={() => go("appointments", { scope: "today", status: "SCHEDULED" })}
              />
              <Metric
                icon={CheckCheck}
                title="Completed today"
                total={d.completed}
                click={() => go("appointments", { scope: "today", status: "COMPLETED" })}
              />
            </>
          )}
        </div>
        {d.role === "SUPER_ADMIN" ? (
          <>
            <section className="doctors">
              <BlockTitle label="Doctors" action={() => go("doctors")} />
              {d.docs.length ? (
                <div className="portraits">
                  {d.docs.map((doc, i) => (
                    <button
                      key={doc.id}
                      title={doc.user.name + " · " + doc.specialization}
                      onClick={() => go("appointments", { doctorId: doc.id, scope: "today" })}
                    >
                      {demo ? <Portrait index={i} /> : <Avatar name={doc.user.name} size={43} />}
                      <small>{doc.user.name.replace(/^Dr\. /, "").split(" ")[0]}</small>
                    </button>
                  ))}
                </div>
              ) : (
                <button className="text-button" onClick={() => open({ kind: "doctor" })}>
                  Register a doctor
                </button>
              )}
            </section>
            <section className="quick">
              <h2>Quick actions</h2>
              <button onClick={() => open({ kind: "patient" })}>
                <UserRoundPlus />
                Register patient
                <ChevronRight />
              </button>
              <button onClick={() => open({ kind: "doctor" })}>
                <Stethoscope />
                Add doctor
                <ChevronRight />
              </button>
              <button onClick={() => open({ kind: "branch" })}>
                <Building2 />
                Add branch
                <ChevronRight />
              </button>
            </section>
          </>
        ) : (
          <>
            <section className="upcoming">
              <BlockTitle
                label="Upcoming visits"
                action={() => go("appointments", { scope: "upcoming" })}
              />
              <VisitList visits={d.upcoming} />
            </section>
            <button className="history-link" onClick={() => go("transfers")}>
              <ArrowLeftRight size={18} />
              Transfer history
              <ChevronRight size={17} />
            </button>
          </>
        )}
      </aside>
    </div>
  );
}
