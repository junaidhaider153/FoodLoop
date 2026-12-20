import { prisma } from "../db";
import { emitToUser } from "../lib/realtime";

export async function createNotification(params: {
  userId: string;
  message: string;
  type?: string;
  listingId?: string;
}) {
  const notification = await prisma.notification.create({
    data: {
      userId: params.userId,
      message: params.message,
      type: params.type ?? "info",
      listingId: params.listingId ?? null,
    },
  });

  await emitToUser(params.userId, "notification:new", {
    id: notification.id,
    message: notification.message,
    type: notification.type,
    listingId: notification.listingId,
  });
  return notification;
}
