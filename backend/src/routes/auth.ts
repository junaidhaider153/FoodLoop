import { Router } from "express";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { z } from "zod";
import { config } from "../config";
import { prisma } from "../db";
import { ROLES } from "../lib/statuses";
import { requireAuth } from "../middleware/auth";
import { AppError } from "../middleware/error";
import { authRateLimiter } from "../middleware/rateLimit";

export const authRouter = Router();

const registerSchema = z.object({
  role: z.enum([ROLES.DONOR, ROLES.NGO]),
  name: z.string().trim().min(2).max(100),
  businessType: z.string().trim().max(60).optional(),
  email: z.string().trim().email().toLowerCase(),
  password: z.string().min(6).max(100),
  phone: z.string().trim().max(30).optional(),
  address: z.string().trim().max(250).optional(),
  lat: z.number().min(-90).max(90).optional().nullable(),
  lng: z.number().min(-180).max(180).optional().nullable(),
});

const loginSchema = z.object({
  email: z.string().trim().email().toLowerCase(),
  password: z.string().min(1),
});

function sanitizeUser(user: {
  id: string;
  role: string;
  name: string;
  businessType: string | null;
  email: string;
  phone: string | null;
  address: string | null;
  lat: number | null;
  lng: number | null;
  createdAt: Date;
}) {
  return {
    id: user.id,
    role: user.role,
    name: user.name,
    businessType: user.businessType,
    email: user.email,
    phone: user.phone,
    address: user.address,
    lat: user.lat,
    lng: user.lng,
    createdAt: user.createdAt,
  };
}

function signToken(userId: string, role: string) {
  return jwt.sign({ userId, role }, config.jwtSecret, { expiresIn: "7d" });
}

authRouter.post("/register", authRateLimiter, async (req, res, next) => {
  try {
    const data = registerSchema.parse(req.body);

    const existing = await prisma.user.findUnique({
      where: { email: data.email },
    });
    if (existing) {
      throw new AppError(409, "An account with this email already exists");
    }

    const passwordHash = await bcrypt.hash(data.password, 10);
    const user = await prisma.user.create({
      data: {
        role: data.role,
        name: data.name,
        businessType: data.businessType ?? null,
        email: data.email,
        passwordHash,
        phone: data.phone ?? null,
        address: data.address ?? null,
        lat: data.lat ?? null,
        lng: data.lng ?? null,
      },
    });

    const token = signToken(user.id, user.role);
    res.status(201).json({ token, user: sanitizeUser(user) });
  } catch (err) {
    next(err);
  }
});

authRouter.post("/login", authRateLimiter, async (req, res, next) => {
  try {
    const data = loginSchema.parse(req.body);
    const user = await prisma.user.findUnique({
      where: { email: data.email },
    });

    if (!user) {
      throw new AppError(401, "Invalid email or password");
    }

    const valid = await bcrypt.compare(data.password, user.passwordHash);
    if (!valid) {
      throw new AppError(401, "Invalid email or password");
    }

    const token = signToken(user.id, user.role);
    res.json({ token, user: sanitizeUser(user) });
  } catch (err) {
    next(err);
  }
});

authRouter.get("/me", requireAuth, async (req, res, next) => {
  try {
    const user = await prisma.user.findUnique({
      where: { id: req.user!.userId },
    });
    if (!user) {
      throw new AppError(404, "User not found");
    }
    res.json({ user: sanitizeUser(user) });
  } catch (err) {
    next(err);
  }
});
