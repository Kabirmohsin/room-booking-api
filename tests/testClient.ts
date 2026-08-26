import { PrismaClient } from "@prisma/client";

const testDatabaseUrl = process.env.TEST_DATABASE_URL;

if (!testDatabaseUrl) {
  throw new Error(
    "TEST_DATABASE_URL is not set. Copy .env.example to .env and fill it in, " +
      "then make sure that database exists and has migrations applied " +
      "(see README: 'Running the tests')."
  );
}

export const testPrisma = new PrismaClient({
  datasources: { db: { url: testDatabaseUrl } },
});

export async function resetDatabase(): Promise<void> {
  await testPrisma.booking.deleteMany();
  await testPrisma.resource.deleteMany();
}
