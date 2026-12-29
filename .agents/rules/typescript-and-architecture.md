---
trigger: always_on
description: "Modular monolith boundaries, zero-cloud hexagonal adapters, Drizzle + PostGIS rules, and strict TypeScript conventions (ADR-008, ADR-009)."
---
# TypeScript, Monorepo & Modular Monolith Rules

1. **Modular Monolith Only:** Keep `apps/api` as one NestJS 12 modular monolith and `apps/worker` as one background processor. Do NOT introduce microservices, Kafka, or Kubernetes in MVP.
2. **Zero-Cloud Portability (ADR-008):** Wrap Auth (`AuthProvider`), Storage (`StorageProvider`), and Notifications (`NotificationChannel`) behind DI interfaces so `docker compose up -d` works locally with zero cloud accounts.
3. **PostGIS + Drizzle (ADR-009):** Use `geometry(Point, 4326)` in `database/drizzle/schema.ts`, keep `extensionsFilters: ["postgis"]` in `drizzle.config.ts`, and cast `::geography` in `ST_DWithin` queries.
4. **Pure State Machine:** Route every donation and reservation status transition through `packages/contracts/src/state-machine.ts`.
5. **Strict Contracts:** Validate all incoming API payloads via `@foodloop/contracts` Zod schemas; zero `any` leaks; reject privileged client fields (BOPLA protection).
