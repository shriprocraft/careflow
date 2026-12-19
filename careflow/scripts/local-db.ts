import EmbeddedPostgres from "embedded-postgres";
import { randomBytes } from "node:crypto";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";

export function prisma(...args: string[]) {
  execFileSync(process.execPath, ["node_modules/prisma/build/index.js", ...args], { stdio: "inherit" });
}
export async function localDatabase(port: number) {
  process.umask(0o077);
  const password = randomBytes(24).toString("hex");
  const server = new EmbeddedPostgres({
    port,
    user: "postgres",
    password,
    authMethod: "scram-sha-256",
    databaseDir: join(mkdtempSync(join(tmpdir(), "cf-")), "data"),
    persistent: false,
    postgresFlags: ["-c", "listen_addresses=127.0.0.1", "-c", "unix_socket_directories="],
    initdbFlags: ["--encoding=UTF8", "--locale=C"],
    autoRehydrateSymlinks: true,
    onLog: () => {},
  });
  await server.initialise();
  await server.start();
  try {
    await server.createDatabase("careflow_demo");
    process.env.DATABASE_URL = `postgresql://postgres:${password}@127.0.0.1:${port}/careflow_demo`;
    process.env.MIGRATION_URL = process.env.DATABASE_URL;
    prisma("migrate", "deploy");
    return server;
  } catch (error) {
    await server.stop();
    throw error;
  }
}
