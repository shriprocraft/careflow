import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { db, check, Fault, type Tx } from "./db";
import { loginBody } from "./validation";
import type { Role } from "../generated/prisma/client";

export type Actor = {
  id: string;
  role: Role;
  name: string;
  email: string;
  doctorId: string | null;
  branchIds: string[];
};
export const configOrigin = () => {
  const origin =
    process.env.APP_ORIGIN || (process.env.NODE_ENV !== "production" ? "http://localhost:3000" : "");
  if (
    !origin ||
    new URL(origin).origin !== origin ||
    (!origin.startsWith("https://") && !/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin))
  )
    throw Error("APP_ORIGIN must be an HTTPS origin or a loopback address");
  return origin;
};
export const cookieName = () =>
  configOrigin().startsWith("https:") ? "__Host-careflow" : "careflow-local";
export const sessionCookie = () => ({
  httpOnly: true,
  secure: configOrigin().startsWith("https:"),
  sameSite: "strict" as const,
  path: "/",
});
const hash = (v: string) => createHash("sha256").update(v).digest("hex");
const derive = (input: string, salt: string) =>
  new Promise<Buffer>((resolve, reject) =>
    scrypt(input, salt, 64, { N: 131072, r: 8, p: 1, maxmem: 192 * 1024 * 1024 }, (e, b) =>
      e ? reject(e) : resolve(b),
    ),
  );
export async function encode(input: string) {
  const salt = randomBytes(24).toString("hex");
  return "scrypt1$" + salt + "$" + (await derive(input, salt)).toString("hex");
}
export async function verify(input: string, encoded?: string) {
  const [alg, salt, ref] = encoded?.split("$") || [];
  const key = await derive(input, salt || randomBytes(24).toString("hex"));
  return alg === "scrypt1" && !!ref && ref.length === 128 && timingSafeEqual(key, Buffer.from(ref, "hex"));
}
export function admin(a: Actor) {
  check(a.role === "SUPER_ADMIN", 403, "Super Admin access is required.");
}
export const isAdmin = (a: Actor) => a.role === "SUPER_ADMIN";
export async function identify(tx: Tx, token?: string): Promise<Actor> {
  const denied = "Sign in to continue.";
  check(token && token.length === 64, 401, denied);
  const session = await tx.session.findUnique({
    where: { tokenHash: hash(token) },
    include: {
      user: {
        select: {
          id: true,
          role: true,
          name: true,
          email: true,
          isActive: true,
          doctor: {
            select: {
              id: true,
              isActive: true,
              assignments: {
                where: { isActive: true, branch: { isActive: true } },
                select: { branchId: true },
              },
            },
          },
        },
      },
    },
  });
  check(session && session.expiresAt.getTime() > Date.now() && session.user.isActive, 401, denied);
  const { id, name, role, email, doctor } = session.user;
  check(role === "SUPER_ADMIN" || doctor?.isActive, 401, denied);
  return {
    id,
    name,
    role,
    email,
    doctorId: doctor?.id ?? null,
    branchIds: doctor?.assignments.map((b) => b.branchId) || [],
  };
}
async function limit(key: string, max: number) {
  const [v] = await db.$queryRaw<{ count: number }[]>`
    INSERT INTO "LoginLimit" ("key","count","resetsAt") VALUES (${hash(key)},1, now()+interval '15 minutes')
    ON CONFLICT ("key") DO UPDATE SET "count"=CASE WHEN "LoginLimit"."resetsAt"<=now() THEN 1 ELSE "LoginLimit"."count"+1 END,
    "resetsAt"=CASE WHEN "LoginLimit"."resetsAt"<=now() THEN now()+interval '15 minutes' ELSE "LoginLimit"."resetsAt" END RETURNING count`;
  check(v.count <= max, 429, "Too many attempts. Try again in 15 minutes.");
}
export async function login(body: unknown, ip: string, oldToken?: string) {
  const { email, password } = loginBody.parse(body);
  await limit("ip:" + ip, 60);
  await limit("login:" + email, 8);
  const user = await db.user.findUnique({
    where: { email },
    include: { doctor: { select: { isActive: true } } },
  });
  const matched = await verify(password, user?.passwordHash);
  const denied = "Email or password is incorrect, or the account is inactive.";
  check(matched && user?.isActive && (user.role === "SUPER_ADMIN" || user.doctor?.isActive), 401, denied);
  const token = randomBytes(32).toString("hex");
  const expiresAt = new Date(Date.now() + 8 * 3600000);
  await db.$transaction(async (tx) => {
    const [current] = await tx.$queryRaw<
      { passwordHash: string; isActive: boolean }[]
    >`SELECT "passwordHash","isActive" FROM "User" WHERE id=${user.id}::uuid FOR UPDATE`;
    check(current?.isActive && current.passwordHash === user.passwordHash, 401, denied);
    await tx.loginLimit.deleteMany({
      where: { OR: [{ key: hash("login:" + email) }, { resetsAt: { lt: new Date() } }] },
    });
    await tx.session.deleteMany({
      where: {
        OR: [{ expiresAt: { lt: new Date() } }, ...(oldToken ? [{ tokenHash: hash(oldToken) }] : [])],
      },
    });
    await tx.session.create({ data: { tokenHash: hash(token), userId: user.id, expiresAt } });
  });
  return { token, expiresAt };
}
export async function logout(token?: string) {
  if (token) await db.session.deleteMany({ where: { tokenHash: hash(token) } });
}
export async function validateOldPassword(actor: Actor, current: string) {
  await limit("change:" + actor.id, 8);
  const user = await db.user.findUniqueOrThrow({ where: { id: actor.id } });
  if (!(await verify(current, user.passwordHash))) throw new Fault(400, "Current password is incorrect.");
  return user.passwordHash;
}
