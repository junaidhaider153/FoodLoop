import bcrypt from "bcryptjs";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function main() {
  await prisma.notification.deleteMany();
  await prisma.reservation.deleteMany();
  await prisma.listing.deleteMany();
  await prisma.user.deleteMany();

  const passwordHash = await bcrypt.hash("password123", 10);

  const sunrise = await prisma.user.create({
    data: {
      role: "DONOR",
      name: "Sunrise Bakery",
      businessType: "bakery",
      email: "bakery@demo.com",
      passwordHash,
      phone: "+92-300-1112233",
      address: "D Ground, Peoples Colony No 1, Faisalabad",
      lat: 31.4117,
      lng: 73.1079,
    },
  });

  const alNoor = await prisma.user.create({
    data: {
      role: "DONOR",
      name: "Al-Noor Restaurant",
      businessType: "restaurant",
      email: "restaurant@demo.com",
      passwordHash,
      phone: "+92-300-4445566",
      address: "Susan Road, Madina Town, Faisalabad",
      lat: 31.4256,
      lng: 73.1185,
    },
  });

  await prisma.user.create({
    data: {
      role: "NGO",
      name: "Hope NGO",
      businessType: "Community Kitchen",
      email: "hope@demo.com",
      passwordHash,
      phone: "+92-321-7778899",
      address: "Jinnah Colony, Faisalabad",
      lat: 31.4287,
      lng: 73.0791,
    },
  });

  await prisma.user.create({
    data: {
      role: "NGO",
      name: "Roshni Trust",
      businessType: "Shelter & Relief",
      email: "roshni@demo.com",
      passwordHash,
      phone: "+92-333-9990011",
      address: "Kohinoor City, Faisalabad",
      lat: 31.4153,
      lng: 73.1165,
    },
  });

  const now = Date.now();
  const hoursFromNow = (h: number) => new Date(now + h * 60 * 60 * 1000);

  await prisma.listing.createMany({
    data: [
      {
        donorId: sunrise.id,
        title: "Fresh Croissants & Whole Wheat Loaves",
        description: "Unsold morning batch of butter croissants and whole wheat bread loaves.",
        category: "bakery",
        allergens: JSON.stringify(["gluten", "dairy"]),
        unit: "portions",
        quantityTotal: 15,
        quantityAvailable: 15,
        pickupAddress: sunrise.address!,
        lat: sunrise.lat,
        lng: sunrise.lng,
        deadline: hoursFromNow(3),
        status: "AVAILABLE",
        safetyNote: "Contains wheat and dairy. Best collected within 3 hours.",
      },
      {
        donorId: alNoor.id,
        title: "Chicken Biryani Family Trays",
        description: "Freshly cooked spiced chicken biryani packed in insulated food-grade trays.",
        category: "cooked",
        allergens: JSON.stringify([]),
        unit: "meals",
        quantityTotal: 25,
        quantityAvailable: 25,
        pickupAddress: alNoor.address!,
        lat: alNoor.lat,
        lng: alNoor.lng,
        deadline: hoursFromNow(2),
        status: "AVAILABLE",
        safetyNote: "Keep hot or refrigerate promptly upon collection.",
      },
      {
        donorId: alNoor.id,
        title: "Seasonal Mixed Fruit & Salad Boxes",
        description: "Pre-washed apples, bananas, and garden salad bowls.",
        category: "produce",
        allergens: JSON.stringify([]),
        unit: "boxes",
        quantityTotal: 12,
        quantityAvailable: 12,
        pickupAddress: alNoor.address!,
        lat: alNoor.lat,
        lng: alNoor.lng,
        deadline: hoursFromNow(5),
        status: "AVAILABLE",
        safetyNote: "Store in a cool place.",
      },
      {
        donorId: sunrise.id,
        title: "Sealed Juice Packs & Biscuits",
        description: "Individually sealed fruit juice cartons and tea biscuits.",
        category: "packaged",
        allergens: JSON.stringify(["gluten"]),
        unit: "packs",
        quantityTotal: 30,
        quantityAvailable: 30,
        pickupAddress: sunrise.address!,
        lat: sunrise.lat,
        lng: sunrise.lng,
        deadline: hoursFromNow(6),
        status: "AVAILABLE",
        safetyNote: "Factory sealed, within best-before date.",
      },
    ],
  });

  console.log("Seeded FoodLoop demo data successfully.");
}

main()
  .catch((e) => {
    console.error("Seed error:", e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
