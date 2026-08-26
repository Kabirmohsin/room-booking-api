import type { Prisma, BookingStatus } from "@prisma/client";
import type { GraphQLContext } from "../context.js";
import { assertValidInterval } from "../utils/overlap.js";
import { decodeCursor, encodeCursor } from "../utils/pagination.js";

type TxClient = Prisma.TransactionClient;

/**
 * Serializes concurrent booking attempts for the SAME resource using a
 * Postgres session-level advisory lock scoped to the transaction
 * (pg_advisory_xact_lock is automatically released when the tx ends).
 *
 * Two requests trying to book the same resource at the same time will run
 * this line one after another, not in parallel — so the overlap check that
 * follows always sees a consistent view of that resource's bookings and
 * double-booking becomes impossible, without locking unrelated resources.
 */
async function lockResourceForBooking(
  tx: TxClient,
  resourceId: string
): Promise<void> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${resourceId}))`;
}

/**
 * Finds a CONFIRMED booking on the same resource whose interval overlaps
 * [startTime, endTime). Cancelled bookings are excluded, so a freed slot is
 * immediately bookable again. Uses the half-open overlap condition:
 *   existing.startTime < newEnd AND newStart < existing.endTime
 */
async function findConflictingBooking(
  tx: TxClient,
  resourceId: string,
  startTime: Date,
  endTime: Date,
  excludeBookingId?: string
) {
  return tx.booking.findFirst({
    where: {
      resourceId,
      status: "CONFIRMED",
      startTime: { lt: endTime },
      endTime: { gt: startTime },
      ...(excludeBookingId ? { id: { not: excludeBookingId } } : {}),
    },
  });
}

interface CreateBookingArgs {
  input: {
    resourceId: string;
    title: string;
    startTime: string;
    endTime: string;
  };
}

interface RescheduleBookingArgs {
  input: { bookingId: string; startTime: string; endTime: string };
}

interface BookingsArgs {
  resourceId?: string | null;
  status?: BookingStatus | null;
  first?: number | null;
  after?: string | null;
}

interface AvailabilityArgs {
  resourceId: string;
  startTime: string;
  endTime: string;
}

export const bookingQueries = {
  isResourceAvailable: async (
    _parent: unknown,
    args: AvailabilityArgs,
    ctx: GraphQLContext
  ) => {
    const startTime = new Date(args.startTime);
    const endTime = new Date(args.endTime);
    assertValidInterval(startTime, endTime);

    const conflict = await findConflictingBooking(
      ctx.prisma,
      args.resourceId,
      startTime,
      endTime
    );
    return conflict === null;
  },

  bookings: async (
    _parent: unknown,
    args: BookingsArgs,
    ctx: GraphQLContext
  ) => {
    const pageSize = Math.min(Math.max(args.first ?? 20, 1), 100);

    const where: Prisma.BookingWhereInput = {
      ...(args.resourceId ? { resourceId: args.resourceId } : {}),
      ...(args.status ? { status: args.status } : {}),
    };

    if (args.after) {
      const cursor = decodeCursor(args.after);
      // Keyset pagination on (startTime, id) so rows with an identical
      // startTime are still paged through deterministically.
      where.OR = [
        { startTime: { gt: cursor.startTime } },
        { startTime: cursor.startTime, id: { gt: cursor.id } },
      ];
    }

    const rows = await ctx.prisma.booking.findMany({
      where,
      orderBy: [{ startTime: "asc" }, { id: "asc" }],
      take: pageSize + 1,
    });

    const hasNextPage = rows.length > pageSize;
    const page = hasNextPage ? rows.slice(0, pageSize) : rows;
    const lastRow = page[page.length - 1];

    return {
      edges: page.map((booking) => ({
        cursor: encodeCursor(booking.startTime, booking.id),
        node: booking,
      })),
      pageInfo: {
        hasNextPage,
        endCursor: lastRow ? encodeCursor(lastRow.startTime, lastRow.id) : null,
      },
    };
  },
};

export const bookingMutations = {
  createBooking: async (
    _parent: unknown,
    args: CreateBookingArgs,
    ctx: GraphQLContext
  ) => {
    const { resourceId, title } = args.input;
    const startTime = new Date(args.input.startTime);
    const endTime = new Date(args.input.endTime);
    assertValidInterval(startTime, endTime);

    if (!title.trim()) {
      throw new Error("Booking title cannot be empty.");
    }

    return ctx.prisma.$transaction(async (tx) => {
      const resource = await tx.resource.findUnique({
        where: { id: resourceId },
      });
      if (!resource) {
        throw new Error(`Resource ${resourceId} does not exist.`);
      }

      await lockResourceForBooking(tx, resourceId);

      const conflict = await findConflictingBooking(
        tx,
        resourceId,
        startTime,
        endTime
      );
      if (conflict) {
        throw new Error(
          `Resource is already booked from ${conflict.startTime.toISOString()} to ${conflict.endTime.toISOString()}.`
        );
      }

      return tx.booking.create({
        data: { resourceId, title, startTime, endTime, status: "CONFIRMED" },
      });
    });
  },

  rescheduleBooking: async (
    _parent: unknown,
    args: RescheduleBookingArgs,
    ctx: GraphQLContext
  ) => {
    const { bookingId } = args.input;
    const startTime = new Date(args.input.startTime);
    const endTime = new Date(args.input.endTime);
    assertValidInterval(startTime, endTime);

    return ctx.prisma.$transaction(async (tx) => {
      const existing = await tx.booking.findUnique({
        where: { id: bookingId },
      });
      if (!existing) {
        throw new Error(`Booking ${bookingId} does not exist.`);
      }
      if (existing.status === "CANCELLED") {
        throw new Error("Cannot reschedule a cancelled booking.");
      }

      await lockResourceForBooking(tx, existing.resourceId);

      // Repeat the conflict check against the new time window, excluding
      // this booking itself so it doesn't "conflict" with its old slot.
      const conflict = await findConflictingBooking(
        tx,
        existing.resourceId,
        startTime,
        endTime,
        bookingId
      );
      if (conflict) {
        throw new Error(
          `Resource is already booked from ${conflict.startTime.toISOString()} to ${conflict.endTime.toISOString()}.`
        );
      }

      return tx.booking.update({
        where: { id: bookingId },
        data: { startTime, endTime },
      });
    });
  },

  cancelBooking: async (
    _parent: unknown,
    args: { bookingId: string },
    ctx: GraphQLContext
  ) => {
    const existing = await ctx.prisma.booking.findUnique({
      where: { id: args.bookingId },
    });
    if (!existing) {
      throw new Error(`Booking ${args.bookingId} does not exist.`);
    }

    return ctx.prisma.booking.update({
      where: { id: args.bookingId },
      data: { status: "CANCELLED" },
    });
  },

  deleteBooking: async (
    _parent: unknown,
    args: { bookingId: string },
    ctx: GraphQLContext
  ) => {
    await ctx.prisma.booking.delete({ where: { id: args.bookingId } });
    return true;
  },
};

export const bookingFieldResolvers = {
  Booking: {
    resource: async (
      parent: { resourceId: string },
      _args: unknown,
      ctx: GraphQLContext
    ) => {
      return ctx.prisma.resource.findUnique({
        where: { id: parent.resourceId },
      });
    },
    startTime: (parent: { startTime: Date }) => parent.startTime.toISOString(),
    endTime: (parent: { endTime: Date }) => parent.endTime.toISOString(),
    createdAt: (parent: { createdAt: Date }) => parent.createdAt.toISOString(),
    updatedAt: (parent: { updatedAt: Date }) => parent.updatedAt.toISOString(),
  },
};
