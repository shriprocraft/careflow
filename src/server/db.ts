import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient, Prisma } from "../generated/prisma/client";

const cache = globalThis as unknown as { careDb?: PrismaClient };
export const db = (cache.careDb ??= new PrismaClient({
  adapter: new PrismaPg({
    connectionString: process.env.DATABASE_URL,
    connectionTimeoutMillis: 6000,
    max: Number(process.env.DB_POOL_SIZE ?? 10),
  }),
}));
export type Tx = Prisma.TransactionClient;

export class Fault extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}
export function check(condition: unknown, status: number, message: string): asserts condition {
  if (!condition) throw new Fault(status, message);
}
export const missing = "This record is unavailable or you no longer have access.";
export const stale = "This record has changed. Close the form and open it again before saving.";
export const overlap =
  "The doctor or patient already has an appointment at that time. Choose another slot.";

export async function atomic<T>(write: (tx: Tx) => Promise<T>): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await db.$transaction(write, {
        isolationLevel: "Serializable",
        maxWait: 6000,
        timeout: 12000,
      });
    } catch (e) {
      const err = e as {
        code?: string;
        message?: string;
        meta?: { code?: string; driverAdapterError?: { cause?: { originalCode?: string } } };
      };
      const postgres = err.meta?.code ?? err.meta?.driverAdapterError?.cause?.originalCode;
      if (err.code === "P2034" || postgres === "40001" || postgres === "40P01") {
        if (attempt >= 3) throw new Fault(409, stale);
        await new Promise((r) => setTimeout(r, 30 * (attempt + 1) + Math.random() * 40));
        continue;
      }
      if (
        postgres === "23P01" ||
        /doctor_schedule|patient_schedule|exclusion constraint/.test(err.message || "")
      )
        throw new Fault(409, overlap);
      if (err.code === "P2002")
        throw new Fault(
          409,
          "A matching record already exists. Check the name, email, registration number or patient details.",
        );
      if (err.code === "P2025" || err.code === "P2003") throw new Fault(404, missing);
      throw e;
    }
  }
}
