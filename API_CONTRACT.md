# SEQUENCE LIZ MUSIC — Phase 1 API Contract (`v1`)

## 1. Base URL & Headers

* **Local Base URL:** `http://localhost:4000/api/v1` (configured via frontend `VITE_API_BASE_URL` and backend `PORT` + `API_PREFIX`)
* **Content-Type:** `application/json`
* **Authenticated Routes Header:** `Authorization: Bearer <supabase_access_token>`

### Standard Response Envelopes

**Success (`200` / `201`):**
```json
{
  "success": true,
  "data": { ... }
}
