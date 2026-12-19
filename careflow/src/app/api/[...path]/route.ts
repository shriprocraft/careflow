import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db, atomic, Fault, check } from "@/server/db";
import {
  configOrigin,
  cookieName,
  identify,
  login,
  logout,
  sessionCookie,
  admin,
  encode,
  validateOldPassword,
} from "@/server/auth";
import { doctorBody, querySchema, passwordBody, uuid } from "@/server/validation";
import * as read from "@/server/queries";
import { saveBranch, saveDoctor, savePatient } from "@/server/directory";
import { book, editVisit, setStatus, transfer, choices } from "@/server/scheduling";
import { signal, audit } from "@/server/events";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
type Context = { params: Promise<{ path: string[] }> };
const json = (data: unknown, status = 200) =>
  NextResponse.json(data, { status, headers: { "Cache-Control": "private, no-store" } });

async function payload(req: NextRequest) {
  check(
    req.headers.get("origin") === configOrigin() && req.headers.get("x-careflow") === "1",
    403,
    "Invalid request origin.",
  );
  check(req.headers.get("content-type")?.split(";")[0] === "application/json", 415, "JSON is required.");
  const stream = req.body?.getReader();
  check(stream, 400, "Missing request.");
  const bytes = [];
  let n = 0;
  while (true) {
    const { done, value } = await stream.read();
    if (done) break;
    n += value.byteLength;
    if (n > 32768) {
      await stream.cancel();
      throw new Fault(413, "Request is too large.");
    }
    bytes.push(value);
  }
  try {
    return JSON.parse(Buffer.concat(bytes).toString("utf8")) as unknown;
  } catch {
    throw new Fault(400, "Invalid JSON.");
  }
}
async function handler(req: NextRequest, ctx: Context) {
  try {
    const token = req.cookies.get(cookieName())?.value;
    const { path } = await ctx.params;
    const [resource, id, operation] = path;
    const method = req.method;
    check(path.length <= 3, 404, "Unknown endpoint.");
    if (method === "GET") {
      const q = querySchema.parse(Object.fromEntries(req.nextUrl.searchParams));
      const data = await db.$transaction(
        async (tx) => {
          const a = await identify(tx, token);
          if (resource === "patients" && id && !operation) return read.onePatient(tx, a, uuid.parse(id));
          if (resource === "appointments" && id) {
            uuid.parse(id);
            if (operation === "eligible") return choices(tx, a, id);
            if (!operation) return read.appointment(tx, a, id);
          }
          check(!id, 404, "Unknown endpoint.");
          switch (resource) {
            case "me":
              return a;
            case "branches":
              return read.branches(tx, a, q);
            case "doctors":
              return read.doctors(tx, a, q);
            case "patients":
              return read.patients(tx, a, q);
            case "appointments":
              return read.appointments(tx, a, q);
            case "transfers":
              return read.transfers(tx, a, q);
            case "notifications":
              return read.inbox(tx, a, q);
            case "audit":
              return read.auditHistory(tx, a, q);
            case "dashboard":
              return read.dashboard(tx, a);
            default:
              throw new Fault(404, "Unknown endpoint.");
          }
        },
        { isolationLevel: "RepeatableRead", timeout: 12000 },
      );
      return json(data);
    }
    const body = await payload(req);
    if (resource === "auth" && method === "POST" && !operation) {
      if (id === "login") {
        const { token: newToken, expiresAt } = await login(
          body,
          req.headers.get("x-careflow-ip") || "unknown",
          token,
        );
        const response = json({ ok: true });
        response.cookies.set(cookieName(), newToken, { ...sessionCookie(), expires: expiresAt });
        return response;
      }
      if (id === "logout") {
        await logout(token);
        const response = json({ ok: true });
        response.cookies.set(cookieName(), "", { ...sessionCookie(), maxAge: 0 });
        return response;
      }
      if (id === "password") {
        const a = await identify(db, token);
        const { current, password } = passwordBody.parse(body);
        const oldHash = await validateOldPassword(a, current);
        check(current !== password, 400, "Choose a different password.");
        const passwordHash = await encode(password);
        await atomic(async (tx) => {
          const fresh = await identify(tx, token);
          const result = await tx.user.updateMany({
            where: { id: fresh.id, passwordHash: oldHash },
            data: { passwordHash },
          });
          check(result.count, 409, "Password has changed. Please sign in again.");
          await tx.session.deleteMany({ where: { userId: fresh.id } });
          await audit(tx, a.id, "User", a.id, "Password changed", "All sessions revoked");
          await signal(tx, a.id);
        });
        const response = json({ ok: true });
        response.cookies.set(cookieName(), "", { ...sessionCookie(), maxAge: 0 });
        return response;
      }
    }
    if (id) uuid.parse(id);
    const create = method === "POST" && !id;
    const update = method === "PATCH" && !!id && !operation;
    const doctor =
      resource === "doctors" && (create || update)
        ? await (async () => {
            admin(await identify(db, token));
            const data = doctorBody.parse(body);
            return { data, hash: data.password ? await encode(data.password) : undefined };
          })()
        : null;
    const result = await atomic(async (tx) => {
      const a = await identify(tx, token);
      if (create || update) {
        if (resource === "branches") return saveBranch(tx, a, id, body);
        if (resource === "doctors" && doctor) return saveDoctor(tx, a, id, doctor.data, doctor.hash);
        if (resource === "patients") return savePatient(tx, a, id, body);
        if (resource === "appointments") return id ? editVisit(tx, a, id, body) : book(tx, a, body);
      }
      if (resource === "appointments" && id) {
        if (operation === "transfer" && method === "POST") return transfer(tx, a, id, body);
        if (operation === "status" && method === "PATCH") return setStatus(tx, a, id, body);
      }
      if (resource === "notifications" && method === "PATCH" && operation === "read") {
        const result = await tx.notification.updateMany({
          where: { id, ...read.inboxScope(a), readAt: null },
          data: { readAt: new Date() },
        });
        if (result.count) await signal(tx, a.id);
        return { ok: true };
      }
      throw new Fault(404, "Unknown endpoint.");
    });
    return json(result, create ? 201 : 200);
  } catch (error) {
    if (error instanceof Fault) return json({ error: error.message }, error.status);
    if (error instanceof z.ZodError) {
      const issue = error.issues[0];
      return json({ error: issue.message, field: issue.path[0] }, 400);
    }
    console.error(
      "Request failed",
      error instanceof Error ? error.name : "Unknown",
      (error as { code?: string })?.code,
    );
    return json({ error: "The server could not complete this request. Please retry." }, 500);
  }
}
export { handler as GET, handler as POST, handler as PATCH };
