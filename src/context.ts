import { PrismaClient } from "@prisma/client";

// A single PrismaClient instance is reused across requests/tests
// (Prisma manages its own internal connection pool).
export const prisma = new PrismaClient();

export interface GraphQLContext {
  prisma: PrismaClient;
}

export function createContext(): GraphQLContext {
  return { prisma };
}
