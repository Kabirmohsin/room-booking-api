# Room Booking GraphQL API

A backend API for booking shared resources (meeting rooms, desks, projectors).
Built with **Bun + TypeScript (strict)**, **GraphQL Yoga** (schema-first
`.graphql` files), **Prisma**, and **PostgreSQL**.

## What it does

- Create resources (`name`, `capacity`) and bookings (`title`, `startTime`,
  `endTime`, `status`).
- Query resources, a single resource with its bookings, a paginated/filterable
  list of bookings, and resource availability for a given window.
- Create, reschedule, cancel, and delete bookings.
- **Confirmed bookings on the same resource can never overlap.** Cancelled
  bookings are ignored, so their slot is immediately reusable.
- Booking periods are treated as **half-open intervals `[startTime, endTime)`**
  — a booking ending at 11:00 and one starting at 11:00 are back-to-back, not
  overlapping.
- Rescheduling re-runs the conflict check against the *new* time window,
  excluding the booking being moved.
- Concurrent booking requests for the same resource are made safe with a
  **Postgres advisory lock inside a transaction**, so two people can never
  double-book the same slot even if their requests arrive at the same time.
- Cursor-based pagination for bookings (ordered by `startTime`), backed by a
  Postgres index on `(resourceId, startTime)`.

## Project structure

```
room-booking-api/
├── prisma/
│   ├── schema.prisma      # Resource + Booking models
│   └── seed.ts            # optional sample data
├── src/
│   ├── schema/            # .graphql SDL files (schema-first)
│   ├── resolvers/         # query/mutation/field resolvers
│   ├── utils/
│   │   ├── overlap.ts     # the core overlap-detection logic
│   │   └── pagination.ts  # cursor encode/decode
│   ├── context.ts         # Prisma client + GraphQL context
│   └── server.ts          # Bun + GraphQL Yoga entrypoint
├── tests/
│   ├── overlap.test.ts    # pure unit tests (no DB)
│   └── booking.test.ts    # DB-backed tests (overlap, reschedule, concurrency...)
├── .env.example
├── package.json
└── tsconfig.json
```

## 1. Prerequisites

- **Bun** — install from https://bun.sh (`curl -fsSL https://bun.sh/install | bash`)
- **PostgreSQL** running locally (or a free hosted instance — e.g. Neon,
  Supabase, Railway). Easiest local option is Docker:

  ```bash
  docker run --name room-booking-pg -e POSTGRES_PASSWORD=postgres -p 5432:5432 -d postgres:16
  ```

## 2. Install dependencies

```bash
cd room-booking-api
bun install
```

## 3. Configure environment variables

```bash
cp .env.example .env
```

Edit `.env` and set `DATABASE_URL` to your Postgres connection string. It also
defines `TEST_DATABASE_URL` — point this at a **separate** database (e.g.
`room_booking_test`) so running tests never wipes your dev data.

If you're using the Docker command above, create both databases first:

```bash
docker exec -it room-booking-pg psql -U postgres -c "CREATE DATABASE room_booking;"
docker exec -it room-booking-pg psql -U postgres -c "CREATE DATABASE room_booking_test;"
```

## 4. Run Prisma migrations

Apply the schema to your **dev** database:

```bash
bun run prisma:migrate
```

Apply the same schema to your **test** database (no separate migration files
needed — just point Prisma at the test URL):

```bash
DATABASE_URL="$TEST_DATABASE_URL" bunx prisma migrate deploy
```

(`TEST_DATABASE_URL` comes from your `.env` — on macOS/Linux `source .env`
first, or just paste the test connection string directly.)

## 5. (Optional) Seed some sample data

```bash
bun run seed
```

## 6. Start the server

```bash
bun run dev
```

You'll see:

```
🚀 Room Booking GraphQL API ready at http://localhost:4000/graphql
```

Open that URL in a browser — GraphQL Yoga ships a GraphiQL playground you can
use to try queries and mutations interactively.

### Example mutation

```graphql
mutation {
  createResource(input: { name: "Conference Room A", capacity: 8 }) {
    id
    name
  }
}
```

```graphql
mutation {
  createBooking(input: {
    resourceId: "PASTE_RESOURCE_ID_HERE"
    title: "Sprint Planning"
    startTime: "2026-09-01T10:00:00Z"
    endTime: "2026-09-01T11:00:00Z"
  }) {
    id
    status
  }
}
```

### Example query

```graphql
query {
  isResourceAvailable(
    resourceId: "PASTE_RESOURCE_ID_HERE"
    startTime: "2026-09-01T10:00:00Z"
    endTime: "2026-09-01T11:00:00Z"
  )
}
```

## 7. Running the tests

Make sure `TEST_DATABASE_URL` in `.env` points to a real, migrated database
(step 4 above), then:

```bash
bun test
```

This runs:

- `tests/overlap.test.ts` — pure logic unit tests for the half-open interval
  overlap check (no DB needed).
- `tests/booking.test.ts` — DB-backed tests covering:
  - overlapping bookings are rejected
  - back-to-back bookings are allowed
  - two different resources can be booked for the same time
  - a cancelled booking's slot becomes bookable again
  - rescheduling to a valid slot succeeds
  - rescheduling into another booking's slot is rejected
  - **concurrency**: firing two (and then five) simultaneous conflicting
    `createBooking` requests at the same resource/slot results in exactly
    one success — proving the advisory-lock approach prevents double-booking
  - cursor pagination returns pages in order with no duplicates or gaps

## How the concurrency safety works (for your walkthrough video)

`createBooking` and `rescheduleBooking` both run inside a Prisma
`$transaction`. The first thing they do inside that transaction is:

```ts
await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${resourceId}))`;
```

This takes a **Postgres advisory lock scoped to the transaction**, keyed by
the resource's id. If two requests try to book the *same* resource at the
same moment, the second one blocks at this line until the first transaction
commits or rolls back — so the overlap check that follows always sees a
fully up-to-date picture of that resource's bookings. Different resources use
different lock keys, so booking Room A never blocks someone booking Room B.
This is cheaper than locking rows with `SELECT ... FOR UPDATE` and works even
before any conflicting row exists yet (which a row lock can't do, since
there's no row to lock until after the conflict check).

## 8. Push to GitHub

```bash
git init
git add .
git commit -m "Room Booking GraphQL API"
gh repo create room-booking-api --public --source=. --push
# or create the repo on github.com and:
# git remote add origin <your-repo-url>
# git branch -M main
# git push -u origin main
```

Make sure `.env` is **not** committed (it's already in `.gitignore`).

## 9. Record your walkthrough (5–10 min)

Cover, in your own words:

1. Quick tour of the folder structure and how a request flows
   (`server.ts` → `schema/` → `resolvers/`).
2. The `Resource` / `Booking` Prisma models and why `startTime`/`endTime` are
   indexed together.
3. The overlap check (`intervalsOverlap`) and why it's a half-open interval.
4. How `createBooking` and `rescheduleBooking` prevent double-booking under
   concurrency (the advisory lock — explained above).
5. Run `bun test` on camera and briefly explain what the concurrency test
   proves.
6. Any trade-offs or things you'd improve with more time.

## 10. Submit

Submit at **https://burdenoff.com/careersubmissions** with:

- Your GitHub repo link
- Your walkthrough video link (Jam/Loom) or written walkthrough

Use the **exact same email** you applied with, since submissions are matched
to applications by email.
