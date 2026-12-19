import "dotenv/config";
import { chromium, type Page, type Locator } from "playwright";
import { DateTime } from "luxon";
import { randomUUID } from "node:crypto";
import assert from "node:assert/strict";

const base = process.env.APP_ORIGIN!;
if (!/^http:\/\/127\.0\.0\.1:\d+$/.test(base) || process.env.LOCAL_DEMO !== "yes")
  throw Error("Use a disposable demo.");
const browser = await chromium.launch({ executablePath: process.env.CHROME_BIN || undefined });
const errors: string[] = [];
const token = randomUUID().slice(0, 7);
const patient = "Sample " + token;
const appointmentDate = DateTime.now()
  .setZone("Asia/Kolkata")
  .plus({ days: 45 + Math.floor(Math.random() * 5000) })
  .toISODate()!;
const button = (root: Page | Locator, name: string) => root.getByRole("button", { name, exact: true });
const dialog = (p: Page) => p.getByRole("dialog");
async function sign(role: string) {
  const p = await browser.newPage({ viewport: { width: 1440, height: 900 }, timezoneId: "Asia/Kolkata" });
  p.setDefaultTimeout(14000);
  p.on("pageerror", (err) => errors.push(err.message));
  p.on("console", (msg) => {
    if (msg.type() === "error" && msg.text().includes("Content Security Policy")) errors.push(msg.text());
  });
  await p.goto(base, { waitUntil: "networkidle" });
  await button(p, role).click();
  await button(p, "Sign in").click();
  await p.locator(".welcome").waitFor({ timeout: 30000 });
  return p;
}
async function nav(p: Page, label: string) {
  await p.getByRole("link", { name: label, exact: true }).click();
  await p.getByRole("heading", { name: label, exact: true, level: 1 }).waitFor();
}
async function search(p: Page, name: string) {
  const response = p.waitForResponse(
    (r) => r.url().includes("q=" + encodeURIComponent(name).replaceAll("%20", "+")) && r.status() === 200,
  );
  await p.locator(".filter-search input").fill(name);
  await response;
  await p.getByRole("row").filter({ hasText: name }).first().waitFor();
}
async function fits(p: Page) {
  await p.evaluate(() => document.fonts.ready);
  assert.ok(
    await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1),
    "Viewport overflow at " + p.viewportSize()?.width,
  );
}
const snap = async (p: Page, name: string) => {
  if (process.env.INSPECT_UI === "1") await p.screenshot({ path: "../" + name + ".png", fullPage: true });
};
try {
  const owner = await sign("Super Admin");
  for (const [width, height] of [
    [1440, 900],
    [1280, 768],
    [1024, 768],
    [820, 1180],
    [390, 844],
    [320, 650],
  ]) {
    await owner.setViewportSize({ width, height });
    await fits(owner);
  }
  await owner.setViewportSize({ width: 1440, height: 900 });
  await button(owner, "30 days").click();
  assert.equal(await owner.locator(".plot-point").count(), 30);
  await button(owner, "7 days").click();
  await button(owner, "Add branch").click();
  const form = dialog(owner);
  const field = (name: string) => form.locator('[name="' + name + '"]');
  await field("name").fill("Test " + token);
  await field("phone").fill("0000000137");
  await field("address").fill("Sample building");
  await button(form, "Create branch").click();
  await form.waitFor({ state: "hidden" });
  await button(owner, "Add doctor").click();
  await field("name").fill("Dr. Sample " + token);
  await field("email").fill(token + "@example.test");
  await field("registrationNumber").fill(token);
  await field("specialization").fill("Family medicine");
  await field("password").fill("Example-only-" + token);
  await form.getByLabel("Test " + token).check();
  await form.getByLabel("Peelamedu").check();
  await button(form, "Create doctor account").click();
  await form.waitFor({ state: "hidden" });
  await nav(owner, "Doctors");
  await search(owner, token);
  await button(owner.getByRole("row").filter({ hasText: token }), "Edit").click();
  await field("specialization").fill("Family practice");
  await button(form, "Save changes").click();
  await form.waitFor({ state: "hidden" });
  await owner
    .getByRole("row")
    .filter({ hasText: token })
    .getByText("Family practice", { exact: true })
    .waitFor();
  await nav(owner, "Patients");
  await owner.getByRole("table").waitFor();
  await button(owner, "Next page").click();
  await owner.getByText(/^10–18/).waitFor();
  await button(owner, "Patient ID").click();
  await button(owner, "Register patient").click();
  await field("fullName").fill(patient);
  await field("dateOfBirth").fill("1992-06-16");
  await field("gender").selectOption("Female");
  await field("phone").fill("0000000111");
  await field("address").fill("Test street");
  await button(form, "Register patient").click();
  await form.waitFor({ state: "hidden" });
  await search(owner, patient);
  await button(owner, "View").click();
  await button(form, "Book appointment").click();
  await form.getByLabel("Hospital branch").selectOption({ label: "RS Puram" });
  await form.getByLabel("Choose doctor").selectOption({ label: "Dr. Asha Rao · General medicine" });
  await field("date").fill(appointmentDate);
  await field("time").fill("11:00");
  await field("notes").fill("Fictional appointment");
  await snap(owner, "book");
  await button(form, "Book appointment").click();
  await form.waitFor({ state: "hidden" });
  console.log(
    "Admin registration, assignment, editing, pagination, search, booking and viewport checks passed.",
  );
  const sender = await sign("Dr. Asha"),
    recipient = await sign("Dr. Kavin");
  await nav(sender, "Upcoming appointments");
  await search(sender, patient);
  await nav(recipient, "Upcoming appointments");
  await recipient.locator(".filter-search input").fill(patient);
  await recipient.getByText("No matching records.").waitFor();
  await button(sender, "Details").click();
  await button(dialog(sender), "Transfer appointment").click();
  await dialog(sender)
    .getByRole("button", { name: /Kavin Raj/ })
    .click();
  await dialog(sender).locator("textarea").fill("Cover at the same branch");
  await snap(sender, "transfer");
  await button(dialog(sender), "Review transfer").click();
  await button(dialog(sender), "Confirm transfer").click();
  await sender.getByText("No matching records.").waitFor({ timeout: 6000 });
  await recipient.getByRole("row").filter({ hasText: patient }).waitFor({ timeout: 6000 });
  await nav(recipient, "Notifications");
  await recipient
    .getByRole("row")
    .filter({ hasText: "Appointment transferred to you" })
    .first()
    .getByRole("button", { name: "Open" })
    .click();
  await dialog(recipient).getByText(patient, { exact: true }).waitFor();
  await button(dialog(recipient), "Close").click();
  await nav(owner, "Appointments");
  await search(owner, patient);
  await snap(owner, "appointments");
  await button(owner, "Details").click();
  await button(form, "Edit").click();
  await field("time").fill("11:30");
  await button(form, "Save changes").click();
  await form.waitFor({ state: "hidden" });
  await owner
    .getByText(/11:30 AM/)
    .first()
    .waitFor();
  await button(owner, "Details").click();
  await button(form, "Cancel appointment").click();
  await button(form, "Cancel appointment").click();
  await form.waitFor({ state: "hidden" });
  await owner.getByText("Cancelled", { exact: true }).last().waitFor();
  console.log(
    "Three separate signed-in browser contexts verified both live schedules, transfer notification, reschedule and cancel.",
  );
  for (const s of [
    "Branches",
    "Patients",
    "Doctors",
    "Appointments",
    "Transfer history",
    "Notifications",
    "Audit history",
  ]) {
    await nav(owner, s);
    await owner.getByRole("table").waitFor();
    await owner.setViewportSize({ width: 820, height: 1180 });
    await fits(owner);
    await owner.setViewportSize({ width: 390, height: 844 });
    await fits(owner);
    if (s === "Appointments") await snap(owner, "mobile-table");
    await owner.setViewportSize({ width: 1440, height: 900 });
  }
  await owner.setViewportSize({ width: 390, height: 844 });
  await button(owner, "Open navigation").click();
  await dialog(owner).getByRole("link", { name: "Patients", exact: true }).click();
  await button(owner, "Register patient").click();
  await fits(owner);
  await snap(owner, "mobile-form");
  await button(form, "Close").click();
  await button(owner, "Your account").click();
  await button(form, "Sign out").click();
  await button(form, "Sign out").click();
  await button(owner, "Sign in").waitFor({ timeout: 25000 });
  assert.deepEqual(errors, []);
  console.log("All directories, mobile navigation, sign-out and browser error checks passed.");
} catch (error) {
  for (const context of browser.contexts())
    for (const page of context.pages()) {
      console.error(page.url(), (await page.locator("body").innerText()).slice(-550));
    }
  throw error;
} finally {
  await browser.close();
}
