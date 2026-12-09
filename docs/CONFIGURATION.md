# SEQUENCE LIZ MUSIC — Environment & Configuration Guide

## 1. Security Separation Principle

`SEQUENCE-LIZ-MUSIC-BACKEND` and `SEQUENCE-LIZ-MUSIC-FRONTEND` are strictly isolated repositories with separate environment configurations:

* **Backend (`.env` in `SEQUENCE-LIZ-MUSIC-BACKEND`):** Holds privileged server secrets (`SUPABASE_SECRET_KEY` / `SUPABASE_SERVICE_ROLE_KEY`, `SUPER_ADMIN_CLAIM_SECRET`).
* **Frontend (`.env` in `SEQUENCE-LIZ-MUSIC-FRONTEND`):** Holds **only** browser-safe public variables prefixed with `VITE_` (`VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` or publishable key, `VITE_API_BASE_URL`, `VITE_APP_NAME`).
* **Never** place `SUPABASE_SECRET_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, or `SUPER_ADMIN_CLAIM_SECRET` in any `VITE_*` variable or frontend file.
* **Never** commit `.env` to Git (`.env` is excluded in `.gitignore`).

---

## 2. Backend Environment Variables (`SEQUENCE-LIZ-MUSIC-BACKEND/.env`)

| Variable | Required | Default | Description & Where to Configure |
| :--- | :--- | :--- | :--- |
| `NODE_ENV` | No | `development` | Runtime mode (`development`, `test`, or `production`). Controls JSON vs. human-readable logging. |
| `PORT` | No | `4000` | HTTP port bound by the Express server. |
| `API_PREFIX` | No | `/api/v1` | Base route prefix. Must match the `/api/v1` suffix in frontend `VITE_API_BASE_URL`. |
| `LOG_LEVEL` | No | `info` | Minimum log severity (`debug`, `info`, `warn`, `error`). Sensitive fields are automatically redacted. |
| `FRONTEND_URL` | **Yes** (Prod) | `http://localhost:5173` | Primary origin URL of `SEQUENCE-LIZ-MUSIC-FRONTEND` (no trailing slash). |
| `CORS_ORIGINS` | No | `""` | Optional comma-separated list of additional allowed frontend origins (no trailing slashes). Automatically merged with `FRONTEND_URL`. |
| `SUPABASE_URL` | **Yes** | — | HTTPS URL of the dedicated SEQUENCE LIZ MUSIC Supabase project (`https://axsclwaszlaboetdkunc.supabase.co`). |
| `SUPABASE_PUBLISHABLE_KEY` | **Yes*** | — | Supabase client/publishable key (`sb_publishable_...`). *Fallback: `SUPABASE_ANON_KEY` (legacy `anon` JWT) is accepted if `SUPABASE_PUBLISHABLE_KEY` is unset.* |
| `SUPABASE_SECRET_KEY` | **Yes*** | — | Supabase server-only secret key (`sb_secret_...`) for privileged Auth/DB operations. *Fallback: `SUPABASE_SERVICE_ROLE_KEY` (legacy `service_role` JWT) is accepted.* |
| `SUPER_ADMIN_CLAIM_SECRET` | **Yes** (for claim) | `""` | Cryptographically random secret (minimum 32 characters) required to complete the one-time `/claim-super-admin` setup. Leave blank after claiming to keep claims disabled. |

---

## 3. Frontend Alignment Variables (`SEQUENCE-LIZ-MUSIC-FRONTEND/.env`)

To keep the frontend and backend aligned:

```env
VITE_SUPABASE_URL=[https://axsclwaszlaboetdkunc.supabase.co](https://axsclwaszlaboetdkunc.supabase.co)
VITE_SUPABASE_ANON_KEY=<YOUR_SUPABASE_PUBLISHABLE_OR_ANON_KEY>
VITE_API_BASE_URL=http://localhost:4000/api/v1
VITE_APP_NAME=SEQUENCE LIZ MUSIC
