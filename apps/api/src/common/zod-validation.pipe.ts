import type { PipeTransform } from "@nestjs/common";
import type { ZodType } from "zod";
import { AppException } from "./app-exception.js";

export class ZodValidationPipe<T> implements PipeTransform<unknown, T> {
  constructor(private readonly schema: ZodType<T>) {}

  transform(value: unknown): T {
    const parsed = this.schema.safeParse(value);
    if (!parsed.success) {
      const issues = parsed.error.issues.map((i) => ({
        path: i.path.join("."),
        message: i.message,
      }));
      throw new AppException(
        400,
        "VALIDATION_ERROR",
        issues[0]?.message ?? "Request validation failed.",
        { details: { issues } }
      );
    }
    return parsed.data;
  }
}
