"use client";
import { useEffect, useState } from "react";
import { enableDemo } from "@/lib/browser";
import { currentUser } from "@/lib/demo-api";
import type { User } from "@/lib/types";
import { Loading } from "./context";
import { Login } from "./login";
import { Workspace } from "./workspace";

export function DemoApp() {
  // Set during render so it is in place before any child effect requests data.
  enableDemo();
  // undefined until localStorage has been read in the browser.
  const [user, set] = useState<User | null>();
  useEffect(() => set(currentUser()), []);
  if (user === undefined) return <Loading />;
  return user ? <Workspace user={user} demo /> : <Login demo />;
}
