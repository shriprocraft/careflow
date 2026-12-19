"use client";
import { useEffect, useState, useRef } from "react";
import {
  Bell,
  LayoutDashboard,
  Building2,
  UserRoundPlus,
  CalendarDays,
  UsersRound,
  ArrowLeftRight,
  History,
  LogOut,
  Search,
  Menu,
  ChevronDown,
  Clock3,
  BookOpenCheck,
  Stethoscope,
  Check,
  X,
} from "lucide-react";
import { MotionConfig, motion } from "framer-motion";
import { Brand, Avatar } from "./art";
import { Context, type Filters, type Action } from "./context";
import { useData, useRefresh } from "@/lib/browser";
import { DashboardPage } from "./dashboard";
import { Directory } from "./tables";
import { Panels } from "./panels";
import type { Screen, User, Tables } from "@/lib/types";
import { Modal } from "./ui/dialog";

const adminNav = [
  ["dashboard", "Dashboard", LayoutDashboard],
  ["branches", "Branches", Building2],
  ["doctors", "Doctors", Stethoscope],
  ["patients", "Patients", UsersRound],
  ["appointments", "Appointments", CalendarDays],
  ["transfers", "Transfer history", ArrowLeftRight],
  ["notifications", "Notifications", Bell],
  ["audit", "Audit history", History],
] as const;
const doctorNav = [
  ["dashboard", "Dashboard", LayoutDashboard],
  ["appointments?scope=today", "Today’s patients", UserRoundPlus],
  ["appointments?scope=upcoming", "Upcoming appointments", Clock3],
  ["appointments?scope=history", "Appointment history", BookOpenCheck],
  ["transfers", "Transfer history", ArrowLeftRight],
  ["notifications", "Notifications", Bell],
] as const;
const labels: Record<Screen, string> = {
  dashboard: "Dashboard",
  branches: "Branches",
  doctors: "Doctors",
  patients: "Patients",
  appointments: "Appointments",
  transfers: "Transfer history",
  notifications: "Notifications",
  audit: "Audit history",
};
function parse(hash: string, admin: boolean) {
  const [raw, query] = hash.replace(/^#/, "").split("?");
  const page: Screen = (admin ? adminNav : doctorNav).some(([p]) => p.split("?")[0] === raw)
    ? (raw as Screen)
    : "dashboard";
  const filters: Filters = Object.fromEntries(
    [...new URLSearchParams(query)].filter(([k]) =>
      ["scope", "status", "doctorId", "patientId", "branchId", "date"].includes(k),
    ),
  );
  return { page, filters };
}
export function Workspace({ user, demo }: { user: User; demo: boolean }) {
  const { version, invalidate } = useRefresh();
  const [hash, setHash] = useState("dashboard");
  const [panel, open] = useState<Action | null>(null),
    [toast, show] = useState("");
  const previous = useRef<string | undefined>(undefined);
  const initialUser = useRef(user.id);
  const { data: me } = useData<User>("me", version);
  const current = me || user;
  const admin = current.role === "SUPER_ADMIN";
  const { data: inbox } = useData<Tables["notifications"]>("notifications?size=1&scope=unread", version);
  const nav = admin ? adminNav : doctorNav;
  const { page, filters } = parse(hash, admin);
  const key = !admin && page === "appointments" ? "appointments?scope=" + filters.scope : page;
  const title = nav.find(([k]) => k === key)?.[1] || labels[page];
  useEffect(() => {
    if (me && me.id !== initialUser.current) location.reload();
  }, [me]);
  useEffect(() => {
    const hashChange = () => {
      setHash(location.hash.slice(1) || "dashboard");
      open(null);
      window.scrollTo(0, 0);
    };
    const shortcut = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        open((a) => a || { kind: "search" });
      }
    };
    hashChange();
    window.addEventListener("hashchange", hashChange);
    window.addEventListener("keydown", shortcut);
    return () => {
      window.removeEventListener("hashchange", hashChange);
      window.removeEventListener("keydown", shortcut);
    };
  }, []);
  useEffect(() => {
    if (!inbox) return;
    const newest = inbox.items[0];
    if (
      newest &&
      previous.current !== undefined &&
      previous.current !== newest.id &&
      new Date(newest.createdAt).getTime() > Date.now() - 30000
    )
      show(newest.title);
    previous.current = newest?.id || "";
  }, [inbox]);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => show(""), 4000);
    return () => clearTimeout(t);
  }, [toast]);
  function go(s: Screen, f: Filters = {}) {
    const query = new URLSearchParams(f).toString();
    const h = s + (query ? "?" + query : "");
    location.hash = h;
    setHash(h);
    open(null);
    window.scrollTo(0, 0);
  }
  function done(message: string) {
    open(null);
    show(message);
    invalidate();
  }
  const links = nav.map(([path, label, Icon]) => (
    <a
      key={path}
      href={"#" + path}
      data-tip={label}
      aria-label={label}
      aria-current={key === path ? "page" : undefined}
      onClick={() => {
        open(null);
        if (path === hash) setHash(path);
      }}
    >
      <Icon size={21} strokeWidth={1.75} />
      <span>{label}</span>
    </a>
  ));
  return (
    <MotionConfig reducedMotion="user">
      <Context.Provider value={{ user: current, admin, demo, version, open, go, done, invalidate }}>
        <div className="app-shell">
          <aside className="rail">
            <a href="#dashboard" className="rail-logo" aria-label="Careflow home">
              <Brand />
            </a>
            <nav aria-label="Workspace">{links}</nav>
            <button
              className="exit"
              aria-label="Sign out"
              data-tip="Sign out"
              onClick={() => open({ kind: "logout" })}
            >
              <LogOut size={21} strokeWidth={1.7} />
            </button>
          </aside>
          <div className="work">
            <header>
              <button
                className="mobile-menu ghost-icon"
                aria-label="Open navigation"
                onClick={() => open({ kind: "menu" })}
              >
                <Menu />
              </button>
              <div className="page-name">
                {page !== "dashboard" && (
                  <a href="#dashboard">
                    Dashboard<span> / </span>
                  </a>
                )}
                <h1>{title}</h1>
              </div>
              <button
                className="search"
                aria-label="Search patients"
                onClick={() => open({ kind: "search" })}
              >
                <Search size={19} />
                <span>Search patients</span>
                <kbd>Ctrl K</kbd>
              </button>
              <button
                className="ghost-icon bell"
                aria-label={"Notifications · " + (inbox?.unread || 0) + " unread"}
                onClick={() => go("notifications")}
              >
                <Bell size={21} strokeWidth={1.8} />
                {!!inbox?.unread && <i />}
              </button>
              <button
                className="profile"
                aria-label="Your account"
                onClick={() => open({ kind: "profile" })}
              >
                <span className="profile-copy">
                  <b>{current.name}</b>
                  <small>
                    {admin ? "Super Admin" : "Doctor"}
                    {demo ? " · Demo" : ""}
                  </small>
                </span>
                <Avatar name={current.name} size={41} />
                <ChevronDown size={15} />
              </button>
            </header>
            <motion.main
              key={hash}
              initial={{ opacity: 0, y: 3 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.2 }}
            >
              {page === "dashboard" ? <DashboardPage /> : <Directory section={page} initial={filters} />}
            </motion.main>
          </div>
        </div>
        {panel?.kind === "menu" ? (
          <Modal title="Careflow" close={() => open(null)}>
            <nav className="mobile-links">
              {links}
              <button onClick={() => open({ kind: "logout" })}>
                <LogOut size={20} />
                Sign out
              </button>
            </nav>
          </Modal>
        ) : (
          panel && <Panels key={panel.kind} action={panel} />
        )}
        {toast && !panel && (
          <div role="status" className="toast">
            <Check size={18} />
            {toast}
            <button aria-label="Dismiss" onClick={() => show("")}>
              <X size={15} />
            </button>
          </div>
        )}
      </Context.Provider>
    </MotionConfig>
  );
}
