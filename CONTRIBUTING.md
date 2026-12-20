# Contributing to FoodLoop

Thank you for your interest in contributing to **FoodLoop**! We welcome bug reports, feature proposals, documentation improvements, and pull requests.

## Local Development Setup

1. Fork the repository and clone your fork.
2. Copy `backend/.env.example` → `backend/.env` and `frontend/.env.example` → `frontend/.env`.
3. Fill in your Supabase `DATABASE_URL` and `DIRECT_URL` (see `docs/DEPLOYMENT.md`).
4. Run:
   ```bash
   npm run setup
   npm run dev
   ```

## Branch & Commit Conventions

- Create feature branches from `main`: `feat/<short-name>`, `fix/<short-name>`, or `docs/<short-name>`.
- Use concise, descriptive commit messages (e.g., `feat(cron): add DB-backed reminder deduplication`).

## Pull Request Checklist

Before opening a PR, verify:
- [ ] `npm run build` succeeds with zero TypeScript errors.
- [ ] `npm test` passes completely.
- [ ] New endpoints or business rules include tests in `backend/tests/`.
- [ ] No secrets, `.env` files, or hardcoded credentials are included.
- [ ] Documentation in `docs/` or `README.md` is updated if behavior changed.
