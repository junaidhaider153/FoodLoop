import { describe, expect, it } from "vitest";
import {
  ForgotPasswordBodySchema,
  LoginBodySchema,
  RegisterBodySchema,
  ResetPasswordBodySchema,
  UpdateMeBodySchema,
  VerifyEmailBodySchema,
} from "../src/index.js";

describe("auth & user profile contract schemas (T1.1 / T-12 BOPLA)", () => {
  it("normalizes email and accepts valid registration payload", () => {
    const res = RegisterBodySchema.safeParse({
      email: "  Ali.Khan@Example.PK  ",
      password: "StrongPassword123!",
      fullName: "Ali Khan",
      phone: "+923001234567",
    });
    expect(res.success).toBe(true);
    if (res.success) {
      expect(res.data.email).toBe("ali.khan@example.pk");
      expect(res.data.preferredLocale).toBe("en");
    }
  });

  it("rejects privileged BOPLA fields on RegisterBodySchema and UpdateMeBodySchema", () => {
    expect(
      RegisterBodySchema.safeParse({
        email: "attacker@example.com",
        password: "StrongPassword123!",
        fullName: "Attacker",
        systemRole: "ADMIN",
      }).success
    ).toBe(false);

    expect(
      UpdateMeBodySchema.safeParse({
        fullName: "Legit Name",
        systemRole: "SUPER_ADMIN",
      }).success
    ).toBe(false);

    expect(
      UpdateMeBodySchema.safeParse({
        accountStatus: "ACTIVE",
      }).success
    ).toBe(false);

    expect(UpdateMeBodySchema.safeParse({}).success).toBe(false);
    expect(UpdateMeBodySchema.safeParse({ fullName: "Updated Name", preferredLocale: "ur" }).success).toBe(true);
  });

  it("validates login, forgot/reset password, and email verification schemas", () => {
    expect(LoginBodySchema.safeParse({ email: "a@b.pk", password: "x" }).success).toBe(true);
    expect(ForgotPasswordBodySchema.safeParse({ email: "a@b.pk" }).success).toBe(true);
    expect(
      ResetPasswordBodySchema.safeParse({
        token: "a".repeat(32),
        newPassword: "NewStrongPassword1!",
      }).success
    ).toBe(true);
    expect(ResetPasswordBodySchema.safeParse({ token: "short", newPassword: "NewStrongPassword1!" }).success).toBe(
      false
    );
    expect(VerifyEmailBodySchema.safeParse({ token: "b".repeat(32) }).success).toBe(true);
  });
});
