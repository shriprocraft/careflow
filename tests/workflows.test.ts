import "dotenv/config";
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { randomUUID } from "node:crypto";
import { WebSocket } from "ws";
import { DateTime } from "luxon";
import { db, atomic } from "../src/server/db";
import { identify } from "../src/server/auth";
import { transfer, interval } from "../src/server/scheduling";

const base = process.env.APP_ORIGIN!;
if (
  !/^http:\/\/127\.0\.0\.1:\d+$/.test(base) ||
  process.env.LOCAL_DEMO !== "yes" ||
  new URL(process.env.DATABASE_URL!).pathname !== "/careflow_demo"
)
  throw new Error("Tests require the disposable local demo database.");
after(() => db.$disconnect());

async function request(path: string, cookie = "", method = "GET", body?: object, origin = base) {
  const response = await fetch(base + "/api/" + path, {
    method,
    headers: { Cookie: cookie, Origin: origin, "Content-Type": "application/json", "X-Careflow": "1" },
    body: method !== "GET" ? JSON.stringify(body || {}) : undefined,
  });
  const json = await response.json();
  return { code: response.status, data: json, cookie: response.headers.get("set-cookie") || "" };
}
async function ok(path: string, cookie: string, method = "GET", body?: object) {
  const response = await request(path, cookie, method, body);
  assert.ok(
    [200, 201].includes(response.code),
    path + " " + response.code + " " + JSON.stringify(response.data),
  );
  return response.data;
}
async function sign(id: string) {
  const r = await request("auth/login", "", "POST", {
    email: id + "@example.test",
    password: "Careflow-Demo-27",
  });
  assert.equal(r.code, 200, JSON.stringify(r.data));
  assert.match(r.cookie, /httponly/i);
  assert.match(r.cookie, /samesite=strict/i);
  return r.cookie.split(";")[0];
}

test("reject ambiguous civil times and missing DST hour", () => {
  assert.throws(
    () => interval({ date: "2090-03-12", time: "02:15", minutes: 30 }, "America/New_York"),
    /ambiguous/,
  );
  const d = DateTime.fromISO("2090-11-01").startOf("month");
  const sunday = d.plus({ days: 7 - d.weekday }).toISODate()!;
  assert.throws(
    () => interval({ date: sunday, time: "01:15", minutes: 30 }, "America/New_York"),
    /ambiguous/,
  );
});

test("Phase 1 on PostgreSQL and the running HTTP server", { timeout: 120000 }, async (t) => {
  const suffix = randomUUID().slice(0, 8);
  const date = DateTime.now()
    .setZone("Asia/Kolkata")
    .plus({ days: 15 + Math.floor(Math.random() * 5000) })
    .toISODate()!;
  assert.equal((await request("me")).code, 401);
  assert.equal((await request("auth/login", "", "POST", {}, "https://unrelated.invalid")).code, 403);
  const admin = await sign("admin"),
    asha = await sign("asha"),
    kavin = await sign("kavin"),
    other = await sign("vijay");
  const a = await ok("me", asha),
    b = await ok("me", kavin),
    c = await ok("me", other);
  const branchId = b.branchIds[0],
    doctorId = a.doctorId;
  const b2 = a.branchIds.find((id: string) => id !== branchId);
  const add = async (i: number) =>
    ok("patients", admin, "POST", {
      fullName: "Test Patient " + suffix + i,
      phone: "0000098888",
      gender: "Other",
      address: "Example Street",
      dateOfBirth: "1998-10-15",
    });
  const patient = await add(0),
    p2 = await add(1),
    p3 = await add(2);
  const data = {
    date,
    time: "09:00",
    minutes: 30,
    doctorId,
    patientId: patient.id,
    branchId,
    notes: "Visit",
  };
  const visit = await ok("appointments", admin, "POST", data);
  const path = "appointments/" + visit.id;
  await t.test("dashboard, admin scopes and isolation", async () => {
    assert.equal((await ok("dashboard", admin)).role, "SUPER_ADMIN");
    assert.equal((await ok("dashboard", asha)).role, "DOCTOR");
    assert.equal((await request("audit", asha)).code, 403);
    assert.equal((await request("doctors", asha)).code, 403);
    assert.equal((await request("branches", asha, "POST", {})).code, 403);
    assert.equal((await request("patients", asha, "POST", {})).code, 403);
    assert.equal((await request("appointments", asha, "POST", data)).code, 403);
    assert.equal((await request(path, other)).code, 404);
    assert.equal((await request(path + "/eligible", other)).code, 404);
    assert.equal(
      (await request(path + "/transfer", other, "POST", { doctorId: b.doctorId, revision: 1 })).code,
      404,
    );
    assert.equal((await ok("appointments?doctorId=" + doctorId + "&date=" + date, other)).total, 0);
    assert.equal((await ok("patients?q=" + patient.patientNumber, other)).total, 0);
    assert.equal((await ok("patients?q=" + patient.patientNumber, asha)).total, 1);
    assert.equal((await ok("branches", kavin)).total, 1);
    assert.equal((await request(path, asha, "PATCH", { doctorId: b.doctorId })).code, 403);
    assert.equal((await request(path, admin, "PATCH", { ...data, revision: 1 })).code, 400);
    assert.equal(
      (await request(path + "/transfer", asha, "POST", { doctorId: c.doctorId, revision: 1 })).code,
      409,
    );
    await assert.rejects(add(0), /409/);
  });
  await t.test(
    "locks slots across branches, rejects simultaneous and patient conflicts, allows adjacent visits",
    async () => {
      const race = await Promise.all(
        [p2, p3].map((p) =>
          request("appointments", admin, "POST", { ...data, patientId: p.id, time: "10:00" }),
        ),
      );
      assert.deepEqual(race.map((r) => r.code).sort(), [201, 409]);
      assert.equal(
        (
          await request("appointments", admin, "POST", {
            ...data,
            branchId: b2,
            time: "09:15",
            patientId: p2.id,
          })
        ).code,
        409,
      );
      assert.equal(
        (await request("appointments", admin, "POST", { ...data, doctorId: b.doctorId })).code,
        409,
      );
      await ok("appointments", admin, "POST", { ...data, time: "09:30" });
      const block = await ok("appointments", admin, "POST", {
        ...data,
        patientId: p2.id,
        doctorId: b.doctorId,
      });
      const choices = await ok(path + "/eligible", asha);
      assert.ok(!choices.some((x: { id: string }) => x.id === b.doctorId));
      assert.equal(
        (await request(path + "/transfer", asha, "POST", { revision: 1, doctorId: b.doctorId })).code,
        409,
      );
      await ok("appointments/" + block.id + "/status", admin, "PATCH", {
        status: "CANCELLED",
        revision: 1,
      });
    },
  );
  await t.test("rollback removes transfer, inbox and audit writes", async () => {
    const before = await db.auditLog.count({ where: { entityId: visit.id } });
    await assert.rejects(
      atomic(async (tx) => {
        const actor = await identify(tx, asha.split("=")[1]);
        await transfer(tx, actor, visit.id, { doctorId: b.doctorId, revision: 1 });
        throw Error("simulated downstream failure");
      }),
      /simulated downstream/,
    );
    assert.equal((await ok(path, asha)).doctorId, doctorId);
    assert.equal(await db.appointmentTransfer.count({ where: { appointmentId: visit.id } }), 0);
    assert.equal(
      await db.notification.count({
        where: { appointmentId: visit.id, type: "TRANSFERRED", recipientUserId: b.id },
      }),
      0,
    );
    assert.equal(await db.auditLog.count({ where: { entityId: visit.id } }), before);
  });
  await t.test(
    "concurrent transfer is single-use, notifies and updates both dashboards after commit",
    async () => {
      const ws = new WebSocket(base.replace("http", "ws") + "/live", {
        origin: base,
        headers: { Cookie: kavin },
      });
      const ac = AbortSignal.timeout(12000);
      try {
        await once(ws, "message", { signal: ac });
        const onCommit = once(ws, "message", { signal: ac }).then(async () => {
          assert.equal((await ok(path, kavin)).id, visit.id);
        });
        const entries = await Promise.all(
          [1, 2].map(() =>
            request(path + "/transfer", asha, "POST", {
              doctorId: b.doctorId,
              revision: 1,
              reason: "Cover",
            }),
          ),
        );
        assert.equal(entries.filter((e) => e.code === 200).length, 1, JSON.stringify(entries));
        await onCommit;
        assert.equal((await request(path, asha)).code, 404);
        const now = await ok(path, kavin);
        assert.equal(now.revision, 2);
        assert.equal(now.transfers.length, 1);
        assert.equal(now.transfers[0].reason, "Cover");
        assert.equal(
          await db.appointment.count({
            where: { patientId: patient.id, startsAt: new Date(now.startsAt) },
          }),
          1,
        );
        assert.equal(
          (await ok("appointments?date=" + date + "&patientId=" + patient.id, asha)).items.some(
            (v: { id: string }) => v.id === visit.id,
          ),
          false,
        );
        assert.equal(
          (await ok("appointments?date=" + date + "&patientId=" + patient.id, kavin)).items[0].id,
          visit.id,
        );
        assert.ok((await ok("transfers", asha)).total > 0);
        assert.equal((await ok("transfers?branchId=" + branchId, other)).total, 0);
        assert.equal((await ok("audit?q=transferred", admin)).items[0].entityId, visit.id);
        assert.equal((await ok("notifications", admin)).items[0].appointmentId, visit.id);
        const note = (await ok("notifications", kavin)).items[0];
        assert.equal(note.appointmentId, visit.id);
        assert.equal(note.type, "TRANSFERRED");
        await ok("notifications/" + note.id + "/read", asha, "PATCH");
        assert.equal((await ok("notifications", kavin)).items[0].readAt, null);
        await ok("notifications/" + note.id + "/read", kavin, "PATCH");
        assert.ok((await ok("notifications", kavin)).items[0].readAt);
      } finally {
        ws.close();
      }
    },
  );
  await t.test("stale revision, reschedule, cancellation and immutable history", async () => {
    const patch = { date, branchId, time: "14:00", minutes: 20, notes: "Updated" };
    assert.equal((await request(path, admin, "PATCH", { ...patch, revision: 1 })).code, 409);
    await ok(path, admin, "PATCH", { ...patch, revision: 2 });
    assert.equal((await ok("notifications", kavin)).items[0].type, "UPDATED");
    await ok(path + "/status", admin, "PATCH", { status: "CANCELLED", revision: 3 });
    assert.equal((await ok("notifications", kavin)).items[0].type, "CANCELLED");
    assert.equal((await request(path + "/transfer", admin, "POST", { doctorId, revision: 4 })).code, 409);
    await assert.rejects(db.auditLog.deleteMany({ where: { entityId: visit.id } }));
    await assert.rejects(db.appointmentTransfer.deleteMany({ where: { appointmentId: visit.id } }));
  });
  await t.test("multi-branch account setup, deactivation and revocation", async () => {
    const branch = {
      name: "Branch " + suffix,
      address: "Test Road",
      phone: "0000000888",
      timezone: "Asia/Kolkata",
      isActive: true,
    };
    const newBranch = await ok("branches", admin, "POST", branch);
    const doc = {
      name: "Dr. Test " + suffix,
      email: suffix + "@example.test",
      password: "Careflow-Demo-27",
      registrationNumber: "T-" + suffix,
      specialization: "Family medicine",
      isActive: true,
      branchIds: [newBranch.id, branchId],
    };
    const newDoctor = await ok("doctors", admin, "POST", doc);
    const session = await sign(suffix);
    assert.equal((await ok("branches", session)).total, 2);
    const row = (await ok("doctors?q=" + suffix, admin)).items[0];
    assert.ok(!("passwordHash" in row.user));
    await ok("doctors/" + newDoctor.id, admin, "PATCH", {
      ...doc,
      isActive: false,
      updatedAt: row.updatedAt,
    });
    assert.equal((await request("me", session)).code, 401);
    const br = (await ok("branches?q=" + suffix, admin)).items[0];
    await ok("branches/" + newBranch.id, admin, "PATCH", {
      ...branch,
      isActive: false,
      updatedAt: br.updatedAt,
    });
    await ok("auth/logout", asha, "POST");
    assert.equal((await request("me", asha)).code, 401);
  });
  await t.test("authentication throttling", async () => {
    for (let i = 0; i < 9; i++) {
      const r = await request("auth/login", "", "POST", {
        email: suffix + "x@example.test",
        password: "deliberately incorrect",
      });
      assert.equal(r.code, i === 8 ? 429 : 401);
    }
  });
});
