import { spawn, execFileSync } from "node:child_process";
import { localDatabase, prisma } from "./local-db";
import { setTimeout as sleep } from "node:timers/promises";

const verify = process.argv.includes("--verify");
const built = verify || process.argv.includes("--built");
const port = Number(process.env.DEMO_PORT || (verify ? 3197 : 3000));
if (!Number.isInteger(port) || port < 1024 || port > 65535) throw Error("Choose a valid high port.");
process.env.BIND_HOST = "127.0.0.1";
process.env.PORT = String(port);
process.env.APP_ORIGIN = "http://127.0.0.1:" + port;
process.env.LOCAL_DEMO = "yes";
process.env.TRUST_PROXY = "no";
process.env.NEXT_TELEMETRY_DISABLED = "1";
prisma("generate");
const database = await localDatabase(Number(process.env.DEMO_DB_PORT || (verify ? 55440 : 55439)));
process.env.LISTEN_URL = process.env.DATABASE_URL;
try {
  await import("./seed");
  const child = spawn(
    process.execPath,
    ["--import", "tsx", "scripts/server.ts", ...(built ? [] : ["--dev"])],
    {
      stdio: "inherit",
      env: { ...process.env, NODE_ENV: built ? "production" : "development" },
    },
  );
  const exited = new Promise<number | null>((ok, fail) => {
    child.on("exit", ok);
    child.on("error", fail);
  });
  process.once("SIGINT", () => child.kill());
  process.once("SIGTERM", () => child.kill());
  if (verify) {
    try {
      let ready = false;
      for (let i = 0; i < 60 && child.exitCode === null; i++) {
        await sleep(500);
        if (
          await fetch(process.env.APP_ORIGIN + "/healthz")
            .then((r) => r.ok)
            .catch(() => false)
        ) {
          ready = true;
          break;
        }
      }
      if (!ready) throw Error("Local production server did not start.");
      const run = (...args: string[]) =>
        execFileSync(process.execPath, ["--import", "tsx", ...args], { stdio: "inherit" });
      run("--test", "tests/workflows.test.ts");
      if (!process.argv.includes("--skip-ui")) run("tests/ui.ts");
    } finally {
      child.kill();
      await exited;
    }
  } else {
    const status = await exited;
    process.exitCode = status || 0;
  }
} finally {
  await database.stop();
}
