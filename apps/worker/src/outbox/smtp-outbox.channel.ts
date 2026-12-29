import { Inject, Injectable } from "@nestjs/common";
import nodemailer from "nodemailer";
import type pg from "pg";
import { WORKER_DATABASE_POOL } from "../database/worker-database.module.js";
import type { NotificationChannel, OutboxJob } from "./notification-channel.interface.js";

@Injectable()
export class SmtpOutboxChannel implements NotificationChannel {
  readonly channel = "EMAIL" as const;

  constructor(@Inject(WORKER_DATABASE_POOL) private readonly pool: pg.Pool) {}

  async deliver(job: OutboxJob): Promise<void> {
    const userRes = await this.pool.query<{ email: string; full_name: string }>(
      `SELECT email, full_name FROM user_profiles WHERE id = $1`,
      [job.recipientUserId]
    );
    const recipient = userRes.rows[0];
    if (!recipient) {
      return;
    }

    const host = process.env.SMTP_HOST ?? "127.0.0.1";
    const port = Number(process.env.SMTP_PORT ?? 1025);
    const user = process.env.SMTP_USER?.trim();
    const pass = process.env.SMTP_PASS?.trim();
    const from = process.env.EMAIL_FROM ?? "noreply@foodloop.local";

    const transporter = nodemailer.createTransport({
      host,
      port,
      secure: port === 465,
      connectionTimeout: 3000,
      greetingTimeout: 3000,
      socketTimeout: 5000,
      ...(user && pass ? { auth: { user, pass } } : {}),
    });

    const eventLabel = typeof job.payload.event === "string" ? job.payload.event : "NOTIFICATION";
    const subject =
      typeof job.payload.subject === "string"
        ? job.payload.subject
        : `FoodLoop update: ${eventLabel.replace(/_/g, " ")}`;
    const body =
      typeof job.payload.body === "string"
        ? job.payload.body
        : `Hello ${recipient.full_name},\n\nEvent: ${eventLabel}\nDetails: ${JSON.stringify(job.payload)}`;

    try {
      await transporter.sendMail({
        from,
        to: recipient.email,
        subject,
        text: body,
      });
    } finally {
      transporter.close();
    }
  }
}
