import "dotenv/config";
import { DateTime } from "luxon";
import { db } from "../src/server/db";
import { encode } from "../src/server/auth";
import { audit, notify, scheduleRelations } from "../src/server/events";

const connection = new URL(process.env.DATABASE_URL || "");
if (
  connection.hostname !== "127.0.0.1" ||
  connection.pathname !== "/careflow_demo" ||
  process.env.LOCAL_DEMO !== "yes"
)
  throw Error("Demo data requires a dedicated temporary local database.");
const demoPassword = "Careflow-Demo-27";
const doctors = [
  ["Asha Rao", "General medicine", "asha", 0, 1],
  ["Kavin Raj", "Cardiology", "kavin", 0],
  ["Meera Iyer", "Paediatrics", "meera", 1, 0],
  ["Rohan Shah", "Orthopaedics", "rohan", 2, 0],
  ["Tara Nair", "Dermatology", "tara", 1],
  ["Vijay Kumar", "General medicine", "vijay", 2],
  ["Yamini Das", "Neurology", "yamini", 0],
] as const;
const people = [
  "Ananya Ravi",
  "Arjun Menon",
  "Priya Suresh",
  "Dev Narayan",
  "Nila Rajan",
  "Nikhil Roy",
  "Diya Menon",
  "Arun Kumar",
  "Kavya Rao",
  "Aditya Jain",
  "Leena Shah",
  "Ravi Kumar",
  "Vani Devi",
  "Abhinav Kapur",
  "Sahana Arun",
  "Amir Ali",
  "Maya Pillai",
  "Bharat Raj",
  "Lakshmi Anand",
  "Jai Patel",
  "Varsha Paul",
  "Charan Reddy",
  "Riya Gopal",
  "Rahul Verma",
  "Neha Das",
  "Hari Sekar",
  "Kiran Devi",
  "Varun Singh",
  "Shreya Iyer",
  "Sam Khan",
  "Sneha Dutt",
  "Karthik Ram",
  "Indu Ravi",
  "Naveen Rao",
  "Anu Bala",
  "Gaurav Das",
  "Sudha Prasad",
  "Rohit Nair",
  "Kavya Ram",
  "Ari Kumar",
  "Veda Mohan",
  "Aravind Raj",
];
const hashes = await Promise.all([0, 1].map(() => encode(demoPassword)));
const today = DateTime.now().setZone("Asia/Kolkata").startOf("day");
const now = DateTime.now().setZone("Asia/Kolkata");
try {
  await db.$transaction(
    async (tx) => {
      if (await tx.user.count()) throw Error("Seed requires an empty database.");
      const admin = await tx.user.create({
        data: {
          role: "SUPER_ADMIN",
          name: "Anika Raman",
          email: "admin@example.test",
          passwordHash: hashes[0],
        },
      });
      const branches = await Promise.all(
        ["RS Puram", "Gandhipuram", "Peelamedu"].map((name, i) =>
          tx.branch.create({
            data: {
              name,
              address: 10 + i + " Example Road, Coimbatore",
              phone: "000000000" + i,
            },
          }),
        ),
      );
      const profiles = await Promise.all(
        doctors.map(([name, specialization, alias, ...ids], i) =>
          tx.doctor.create({
            data: {
              registrationNumber: "DEMO-00" + (i + 1),
              specialization,
              user: {
                create: {
                  name: "Dr. " + name,
                  email: alias + "@example.test",
                  passwordHash: hashes[1],
                  role: "DOCTOR",
                },
              },
              assignments: { create: ids.map((i) => ({ branchId: branches[i].id })) },
            },
          }),
        ),
      );
      const patients = await tx.patient.createManyAndReturn({
        data: people.map((fullName, i) => ({
          fullName,
          dateOfBirth: new Date(Date.UTC(1975 + (i % 32), i % 12, 1 + (i % 27))),
          gender: i % 2 === 0 ? "Female" : "Male",
          phone: "000001" + String(i).padStart(4, "0"),
          address: 100 + i + " Sample Street, Coimbatore",
        })),
      });
      const rows = [];
      const volume = [
        6, 9, 7, 11, 12, 7, 9, 15, 13, 9, 12, 6, 7, 10, 8, 11, 12, 9, 15, 16, 8, 9, 12, 7, 14, 10, 17, 12,
        15, 11,
      ];
      for (let day = -29; day <= 5; day++) {
        const count = day < 0 ? volume[day + 29] : day === 0 ? 18 : 10;
        for (let i = 0; i < count; i++) {
          const doc = [0, 1, 2, 0, 3, 4, 0, 5, 1, 0, 2, 3, 0, 1, 2, 0, 3, 4][i];
          const time = today.plus({ days: day, hours: 8, minutes: i * 40 });
          rows.push({
            doctorId: profiles[doc].id,
            branchId: branches[doctors[doc][3]].id,
            patientId: patients[(i + Math.abs(day) * 3) % patients.length].id,
            startsAt: time.toJSDate(),
            endsAt: time.plus({ minutes: 30 }).toJSDate(),
            status: time.plus({ minutes: 30 }) < now ? ("COMPLETED" as const) : ("SCHEDULED" as const),
          });
        }
      }
      await tx.appointment.createMany({ data: rows });
      const future = await tx.appointment.findMany({
        where: { status: "SCHEDULED" },
        orderBy: { startsAt: "asc" },
        take: 10,
        include: scheduleRelations,
      });
      for (const row of future) await notify(tx, "ASSIGNED", row);
      await audit(tx, admin.id, "User", admin.id, "Demo initialized", "Fictional demonstration records");
    },
    { timeout: 30000 },
  );
  console.log("Demo accounts are ready.");
} finally {
  await db.$disconnect();
}
