import { cookies } from "next/headers";
import { db, Fault } from "@/server/db";
import { cookieName, identify } from "@/server/auth";
import { Login } from "@/components/login";
import { Workspace } from "@/components/workspace";
import { DemoApp } from "@/components/demo-app";

export const dynamic = "force-dynamic";
export default async function Home() {
  // No database configured (for example a Vercel UI preview): run entirely in the browser.
  if (!process.env.DATABASE_URL) return <DemoApp />;
  const token = (await cookies()).get(cookieName())?.value;
  const demo =
    process.env.LOCAL_DEMO === "yes" && process.env.APP_ORIGIN?.startsWith("http://127.0.0.1:") === true;
  let actor;
  try {
    actor = await identify(db, token);
  } catch (e) {
    if (!(e instanceof Fault && e.status === 401)) throw e;
  }
  return actor ? <Workspace user={actor} demo={demo} /> : <Login demo={demo} />;
}
