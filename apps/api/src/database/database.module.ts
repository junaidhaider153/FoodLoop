import { Global, Inject, Module, type OnModuleDestroy } from "@nestjs/common";
import pg from "pg";

const { Pool } = pg;

export const DATABASE_POOL = Symbol("DATABASE_POOL");

@Global()
@Module({
  providers: [
    {
      provide: DATABASE_POOL,
      useFactory: (): pg.Pool => {
        const connectionString =
          process.env.DATABASE_URL ??
          "postgresql://foodloop:foodloop_dev@localhost:5432/foodloop";
        return new Pool({
          connectionString,
          max: 20,
          idleTimeoutMillis: 30_000,
        });
      },
    },
  ],
  exports: [DATABASE_POOL],
})
export class DatabaseModule implements OnModuleDestroy {
  constructor(@Inject(DATABASE_POOL) private readonly pool: pg.Pool) {}

  async onModuleDestroy(): Promise<void> {
    await this.pool.end();
  }
}
