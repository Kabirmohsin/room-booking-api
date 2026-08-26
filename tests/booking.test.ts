import { describe, it, expect, beforeEach, afterAll } from "bun:test";
import { testPrisma, resetDatabase } from "./testClient.js";
import { bookingMutations, bookingQueries } from "../src/resolvers/booking.resolver.js";

const ctx = { prisma: testPrisma };

async function makeResource(name = "Conference Room A", capacity = 8) {
  return testPrisma.resource.create({ data: { name, capacity } });
}

const iso = (s: string) => new Date(s).toISOString();

beforeEach(async () => {
  await resetDatabase();
});

afterAll(async () => {
  await testPrisma.$disconnect();
});

describe("createBooking - overlap handling", () => {
  it("rejects a booking that overlaps an existing confirmed booking", async () => {
    const resource = await makeResource();

    await bookingMutations.createBooking(
      null,
      {
        input: {
          resourceId: resource.id,
          title: "Standup",
          startTime: iso("2026-09-01T10:00:00Z"),
          endTime: iso("2026-09-01T11:00:00Z"),
        },
      },
      ctx
    );

    await expect(
      bookingMutations.createBooking(
        null,
        {
          input: {
            resourceId: resource.id,
            title: "Design Review",
            startTime: iso("2026-09-01T10:30:00Z"),
            endTime: iso("2026-09-01T11:30:00Z"),
          },
        },
        ctx
      )
    ).rejects.toThrow(/already booked/i);
  });

  it("allows back-to-back bookings on the same resource", async () => {
    const resource = await makeResource();

    await bookingMutations.createBooking(
      null,
      {
        input: {
          resourceId: resource.id,
          title: "Standup",
          startTime: iso("2026-09-01T10:00:00Z"),
          endTime: iso("2026-09-01T11:00:00Z"),
        },
      },
      ctx
    );

    const second = await bookingMutations.createBooking(
      null,
      {
        input: {
          resourceId: resource.id,
          title: "1:1",
          startTime: iso("2026-09-01T11:00:00Z"),
          endTime: iso("2026-09-01T12:00:00Z"),
        },
      },
      ctx
    );

    expect(second.id).toBeTruthy();

    const count = await testPrisma.booking.count({
      where: { resourceId: resource.id },
    });
    expect(count).toBe(2);
  });

  it("allows two different resources to be booked for the same time slot", async () => {
    const roomA = await makeResource("Room A");
    const roomB = await makeResource("Room B");

    await bookingMutations.createBooking(
      null,
      {
        input: {
          resourceId: roomA.id,
          title: "Meeting",
          startTime: iso("2026-09-01T10:00:00Z"),
          endTime: iso("2026-09-01T11:00:00Z"),
        },
      },
      ctx
    );

    const bookingB = await bookingMutations.createBooking(
      null,
      {
        input: {
          resourceId: roomB.id,
          title: "Meeting",
          startTime: iso("2026-09-01T10:00:00Z"),
          endTime: iso("2026-09-01T11:00:00Z"),
        },
      },
      ctx
    );

    expect(bookingB.id).toBeTruthy();
  });
});

describe("cancelBooking - freed slots", () => {
  it("lets a new booking reuse a slot freed by cancellation", async () => {
    const resource = await makeResource();

    const original = await bookingMutations.createBooking(
      null,
      {
        input: {
          resourceId: resource.id,
          title: "Old meeting",
          startTime: iso("2026-09-01T10:00:00Z"),
          endTime: iso("2026-09-01T11:00:00Z"),
        },
      },
      ctx
    );

    await bookingMutations.cancelBooking(null, { bookingId: original.id }, ctx);

    const replacement = await bookingMutations.createBooking(
      null,
      {
        input: {
          resourceId: resource.id,
          title: "New meeting",
          startTime: iso("2026-09-01T10:00:00Z"),
          endTime: iso("2026-09-01T11:00:00Z"),
        },
      },
      ctx
    );

    expect(replacement.id).toBeTruthy();
    expect(replacement.status).toBe("CONFIRMED");
  });

  it("isResourceAvailable ignores cancelled bookings", async () => {
    const resource = await makeResource();

    const booking = await bookingMutations.createBooking(
      null,
      {
        input: {
          resourceId: resource.id,
          title: "Meeting",
          startTime: iso("2026-09-01T10:00:00Z"),
          endTime: iso("2026-09-01T11:00:00Z"),
        },
      },
      ctx
    );

    const availableWhileConfirmed = await bookingQueries.isResourceAvailable(
      null,
      {
        resourceId: resource.id,
        startTime: iso("2026-09-01T10:00:00Z"),
        endTime: iso("2026-09-01T11:00:00Z"),
      },
      ctx
    );
    expect(availableWhileConfirmed).toBe(false);

    await bookingMutations.cancelBooking(null, { bookingId: booking.id }, ctx);

    const availableAfterCancel = await bookingQueries.isResourceAvailable(
      null,
      {
        resourceId: resource.id,
        startTime: iso("2026-09-01T10:00:00Z"),
        endTime: iso("2026-09-01T11:00:00Z"),
      },
      ctx
    );
    expect(availableAfterCancel).toBe(true);
  });
});

describe("rescheduleBooking", () => {
  it("allows rescheduling to a slot that overlaps only its own old slot", async () => {
    const resource = await makeResource();

    const booking = await bookingMutations.createBooking(
      null,
      {
        input: {
          resourceId: resource.id,
          title: "Meeting",
          startTime: iso("2026-09-01T10:00:00Z"),
          endTime: iso("2026-09-01T11:00:00Z"),
        },
      },
      ctx
    );

    const rescheduled = await bookingMutations.rescheduleBooking(
      null,
      {
        input: {
          bookingId: booking.id,
          startTime: iso("2026-09-01T10:15:00Z"),
          endTime: iso("2026-09-01T11:15:00Z"),
        },
      },
      ctx
    );

    expect(rescheduled.startTime.toISOString()).toBe(iso("2026-09-01T10:15:00Z"));
  });

  it("rejects a reschedule that would overlap a different booking", async () => {
    const resource = await makeResource();

    await bookingMutations.createBooking(
      null,
      {
        input: {
          resourceId: resource.id,
          title: "Fixed meeting",
          startTime: iso("2026-09-01T12:00:00Z"),
          endTime: iso("2026-09-01T13:00:00Z"),
        },
      },
      ctx
    );

    const movable = await bookingMutations.createBooking(
      null,
      {
        input: {
          resourceId: resource.id,
          title: "Movable meeting",
          startTime: iso("2026-09-01T09:00:00Z"),
          endTime: iso("2026-09-01T10:00:00Z"),
        },
      },
      ctx
    );

    await expect(
      bookingMutations.rescheduleBooking(
        null,
        {
          input: {
            bookingId: movable.id,
            startTime: iso("2026-09-01T12:30:00Z"),
            endTime: iso("2026-09-01T13:30:00Z"),
          },
        },
        ctx
      )
    ).rejects.toThrow(/already booked/i);
  });
});

describe("concurrent booking requests", () => {
  it("only lets one of two simultaneous conflicting requests succeed", async () => {
    const resource = await makeResource();

    const attempt = (title: string) =>
      bookingMutations.createBooking(
        null,
        {
          input: {
            resourceId: resource.id,
            title,
            startTime: iso("2026-09-01T14:00:00Z"),
            endTime: iso("2026-09-01T15:00:00Z"),
          },
        },
        ctx
      );

    const results = await Promise.allSettled([
      attempt("Request A"),
      attempt("Request B"),
    ]);

    const fulfilled = results.filter((r) => r.status === "fulfilled");
    const rejected = results.filter((r) => r.status === "rejected");

    expect(fulfilled.length).toBe(1);
    expect(rejected.length).toBe(1);

    const confirmedCount = await testPrisma.booking.count({
      where: { resourceId: resource.id, status: "CONFIRMED" },
    });
    expect(confirmedCount).toBe(1);
  });

  it("survives a burst of concurrent requests for overlapping slots with no double-booking", async () => {
    const resource = await makeResource();

    const attempt = (i: number) =>
      bookingMutations.createBooking(
        null,
        {
          input: {
            resourceId: resource.id,
            title: `Request ${i}`,
            // All 5 requests target overlapping windows within the same hour.
            startTime: iso("2026-09-02T09:00:00Z"),
            endTime: iso("2026-09-02T10:00:00Z"),
          },
        },
        ctx
      );

    const results = await Promise.allSettled(
      Array.from({ length: 5 }, (_, i) => attempt(i)).map((p) => p)
    );

    const fulfilled = results.filter((r) => r.status === "fulfilled");
    expect(fulfilled.length).toBe(1);

    const confirmedCount = await testPrisma.booking.count({
      where: { resourceId: resource.id, status: "CONFIRMED" },
    });
    expect(confirmedCount).toBe(1);
  });
});

describe("bookings query - cursor pagination", () => {
  it("pages through results in startTime order without gaps or repeats", async () => {
    const resource = await makeResource();

    for (let i = 0; i < 5; i += 1) {
      await bookingMutations.createBooking(
        null,
        {
          input: {
            resourceId: resource.id,
            title: `Meeting ${i}`,
            startTime: new Date(
              Date.UTC(2026, 8, 3, 9 + i, 0, 0)
            ).toISOString(),
            endTime: new Date(
              Date.UTC(2026, 8, 3, 10 + i, 0, 0)
            ).toISOString(),
          },
        },
        ctx
      );
    }

    const firstPage = await bookingQueries.bookings(
      null,
      { resourceId: resource.id, first: 2 },
      ctx
    );
    expect(firstPage.edges.length).toBe(2);
    expect(firstPage.pageInfo.hasNextPage).toBe(true);

    const secondPage = await bookingQueries.bookings(
      null,
      {
        resourceId: resource.id,
        first: 2,
        after: firstPage.pageInfo.endCursor,
      },
      ctx
    );
    expect(secondPage.edges.length).toBe(2);

    const seenTitles = [...firstPage.edges, ...secondPage.edges].map(
      (e) => e.node.title
    );
    expect(new Set(seenTitles).size).toBe(4); // no duplicates across pages
  });
});
