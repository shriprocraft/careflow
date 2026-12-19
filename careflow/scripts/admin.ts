import "dotenv/config";
import { db } from "../src/server/db";
import { encode } from "../src/server/auth";
import { email, password } from "../src/server/validation";
import { audit } from "../src/server/events";
import { z } from "zod";

if (!process.env.DATABASE_URL) throw Error("DATABASE_URL required.");
const name = z.string().trim().min(2).max(80).parse(process.env.ADMIN_NAME);
const address = email.parse(process.env.ADMIN_EMAIL);
const passwordHash = await encode(password.parse(process.env.ADMIN_PASSWORD));
try {
  await db.$transaction(async (tx) => {
    const user = await tx.user.create({
      data: { name, email: address, role: "SUPER_ADMIN", passwordHash },
    });
    await audit(tx, user.id, "User", user.id, "Admin created", "Account provisioned by operator");
  });
  console.log("Super Admin created.");
} finally {
  await db.$disconnect();
}
