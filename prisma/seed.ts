import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function main(): Promise<void> {
  await prisma.booking.deleteMany();
  await prisma.resource.deleteMany();

  const conferenceRoom = await prisma.resource.create({
    data: { name: "Conference Room A", capacity: 10 },
  });

  const desk = await prisma.resource.create({
    data: { name: "Hot Desk 3", capacity: 1 },
  });

  await prisma.resource.create({
    data: { name: "Projector - Cart 2", capacity: 1 },
  });

  const now = new Date();
  const startOfNextHour = new Date(now);
  startOfNextHour.setMinutes(0, 0, 0);
  startOfNextHour.setHours(startOfNextHour.getHours() + 1);

  const oneHourLater = new Date(startOfNextHour.getTime() + 60 * 60 * 1000);

  await prisma.booking.create({
    data: {
      resourceId: conferenceRoom.id,
      title: "Sprint Planning",
      startTime: startOfNextHour,
      endTime: oneHourLater,
      status: "CONFIRMED",
    },
  });

  await prisma.booking.create({
    data: {
      resourceId: desk.id,
      title: "Cancelled test booking",
      startTime: startOfNextHour,
      endTime: oneHourLater,
      status: "CANCELLED",
    },
  });

  console.log("Seed complete.");
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
