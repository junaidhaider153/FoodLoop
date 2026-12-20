# Deployment Runbook — FoodLoop on Vercel + Supabase

This runbook walks you through deploying FoodLoop to production using **Supabase** (PostgreSQL + Realtime) and **Vercel** (Serverless API + React SPA).

---

## Step 1: Provision Supabase

1. Create a new project at [supabase.com](https://supabase.com) (choose a region closest to your users, e.g., `ap-south-1` Mumbai or `me-central-1` for Pakistan).
2. Navigate to **Project Settings → Database → Connection String (ORMs → Prisma)**:
   - Copy the **Transaction Pooler** string (port `6543`, with `?pgbouncer=true`) → this is `DATABASE_URL`.
   - Copy the **Direct / Session** string (port `5432`) → this is `DIRECT_URL`.
   - *Tip:* URL-encode any special characters in your DB password (`@` → `%40`, `#` → `%23`, etc.).
3. Navigate to **Project Settings → API**:
   - Copy **Project URL** → `SUPABASE_URL` and `VITE_SUPABASE_URL`.
   - Copy **anon public key** → `VITE_SUPABASE_ANON_KEY`.
   - Copy **service_role secret key** → `SUPABASE_SERVICE_ROLE_KEY` (keep strictly server-side!).

---

## Step 2: Initialize Schema, RLS & Seed Data

From your local machine with `backend/.env` populated:

```bash
npm install
npm run prisma:generate -w backend
npm run db:push -w backend
npm run supabase:sql -w backend

# Optional: load demo accounts (bakery@demo.com, hope@demo.com, etc.)
npm run seed
```

Verify in the Supabase Dashboard (**Table Editor**) that `users`, `listings`, `reservations`, and `notifications` exist and show **RLS Enabled**.

---

## Step 3: Deploy to Vercel

1. Push your updated repository to GitHub.
2. Go to [vercel.com/new](https://vercel.com/new) and import the GitHub repo.
3. Leave the **Root Directory** as `./` (uses root `vercel.json`).
4. Add the following **Environment Variables** in Vercel Project Settings:

```env
DATABASE_URL=postgresql://postgres.<ref>:<encoded_pass>@aws-0-<region>.pooler.supabase.com:6543/postgres?pgbouncer=true
DIRECT_URL=postgresql://postgres.<ref>:<encoded_pass>@aws-0-<region>.pooler.supabase.com:5432/postgres
JWT_SECRET=<generate-with-openssl-rand-hex-32>
CRON_SECRET=<generate-with-openssl-rand-hex-32>
CLIENT_ORIGIN=https://<your-project>.vercel.app
GEMINI_API_KEY=<your-gemini-api-key>
GEMINI_MODEL=gemini-2.5-flash
SUPABASE_URL=https://<ref>.supabase.co
SUPABASE_SERVICE_ROLE_KEY=<your-service-role-key>
VITE_SUPABASE_URL=https://<ref>.supabase.co
VITE_SUPABASE_ANON_KEY=<your-anon-key>
```

5. Click **Deploy**.

---

## Step 4: Configure Frequent Expiry Cron (Free-Tier Friendly)

Vercel Hobby tier runs `vercel.json` crons once per day. For **every-5-minute** expiry and 30-minute pickup reminders on the free tier, use **Supabase `pg_cron` + `pg_net`**:

1. In Supabase Dashboard → **Database → Extensions**, enable `pg_cron` and `pg_net`.
2. Open **SQL Editor** and run:

```sql
select cron.schedule(
  'foodloop-expire-every-5m',
  '*/5 * * * *',
  $$
  select net.http_get(
    url := 'https://<your-project>.vercel.app/api/cron/expire',
    headers := jsonb_build_object(
      'Authorization', 'Bearer <YOUR_CRON_SECRET>'
    )
  );
  $$
);
```

---

## Step 5: Post-Deployment Verification

```bash
# 1. Health check
curl https://<your-project>.vercel.app/api/health
# Expected: {"ok":true}

# 2. Public impact stats + Edge cache header check
curl -i https://<your-project>.vercel.app/api/stats/impact
# Expected: 200 OK with Cache-Control: public, s-maxage=60, stale-while-revalidate=120

# 3. Cron auth check (should fail with 401)
curl -i https://<your-project>.vercel.app/api/cron/expire

# 4. Cron execution check (should return 200)
curl -H "Authorization: Bearer <YOUR_CRON_SECRET>" https://<your-project>.vercel.app/api/cron/expire
```

---

## Troubleshooting

- **Prisma `prepared statement already exists` error:** Ensure `DATABASE_URL` includes `?pgbouncer=true`.
- **Interactive `$transaction` timeout on port `6543`:** Switch `DATABASE_URL` to Supabase's **Session Pooler** (port `5432`).
- **Realtime toast not appearing:** Check browser console for Supabase WebSocket connection and verify `SUPABASE_SERVICE_ROLE_KEY` is set on Vercel.
