import { Global, Inject, Module, type OnModuleDestroy } from "@nestjs/common";
import pg from "pg";

const { Pool } = pg;

export const WORKER_DATABASE_POOL = Symbol("WORKER_DATABASE_POOL");

@Global()
@Module({
  providers: [
    {
      provide: WORKER_DATABASE_POOL,
      useFactory: (): pg.Pool => {
        const connectionString =
          process.env.DATABASE_URL ??
          "postgresql://foodloop:foodloop_dev@localhost:5432/foodloop";
        return new Pool({
          connectionString,
          max: 10,
          idleTimeoutMillis: 30_000,
        });
      },
    },
  ],
  exports: [WORKER_DATABASE_POOL],
})
export class WorkerDatabaseModule implements OnModuleDestroy {
  constructor(@Inject(WORKER_DATABASE_POOL) private readonly pool: pg.Pool) {}

  async onModuleDestroy(): Promise<void> {
    await this.pool.end();
  }
}
