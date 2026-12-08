# Admin Panel: Backend Notes

Supabase project "Glime 1". Last updated 2026-12-08.

## 1. Already done in Supabase (migration `admin_scalable_read_rpcs`)

All are read-only, `security definer`, check `is_glime_admin()` (admin email + 2FA `aal2`) inside the function,
and are callable only by signed-in users (not `anon`).

| Function | Used for |
| --- | --- |
| `admin_session_status()` | Browser asks the SERVER who is the admin. No admin email or user id is kept in browser code any more. |
| `admin_clients_page(p_search, p_status, p_limit, p_offset)` | Clients page: search + status filter + paging on the server. Returns `{ total, rows }`. Max 100 rows per call. Each row also has `_instagram` / `_whatsapp` connection status. |
| `admin_modules_summary()` | Modules page: per module counts (enabled / active / trial / expired). |
| `admin_client_modules(p_client_id)` | Modules tab inside one client. |
| `admin_grants_page(p_limit, p_offset)` | Reward History, paged. |
| `admin_safety_stats()` | Safety Monitor totals (exact below 100,000 rows, estimate above, shown with "~"). |
| `admin_client_storage(p_client_id)` / `admin_storage_page(p_limit, p_offset)` | Storage tab of a client, and the biggest-first storage list. |

The Overview now uses the existing `admin_dashboard_summary()` (one call, counted in the database).

## 2. Recommended next (when the client count grows)

1. **Indexes.** At thousands of clients add these. Search by name/email uses `position()` on lower-cased text, which is fine up to a few tens of thousands of rows; after that add `pg_trgm` indexes on `client_data (lower(email))`, `(lower(business_name))`, `(lower(full_name))`.
2. **Safety Monitor.** `whatsapp_messages` and `instagram_messages` need an index on `(created_at desc)` and on `(client_id, created_at desc)` for fast paging and the client filter.
3. **Server-side admin allow-list.** `is_glime_admin()` and `admin_get_voice_agent_provider*` still compare to the admin email / user id inside the database (that is the correct place). If you ever want a second admin, store admins in a table (`glime_admin_users(user_id, role)`) and make `is_glime_admin()` read it, so no code change is needed in the browser.
4. **Revenue card.** `admin_revenue_summary(p_from, p_to)` already exists; a Revenue card can be added to the Overview when you want it.
5. **Audit coverage.** Make sure `admin_client_account_action` and `admin_client_profile_update` write to `audit_log` (the browser-side audit wrappers were removed on 2026-12-08).

## 3. Needs your decision

- **`reset-admin.html`.** It is linked from nowhere and hardcoded to `admin@glime.online`. Keep it only if you want a password-reset path; if you keep it, set a rate limit on reset emails in the Supabase dashboard and add `{{ .Token }}` to the recovery email template.
- **Partner status values.** The Partners tab assumes `active`, `pending`, `suspended`, `rejected` in `glime_partners.status`.
