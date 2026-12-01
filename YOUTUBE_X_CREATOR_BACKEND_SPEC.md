# YouTube + X Connect inside Creator: Backend Spec

Frontend is done and pushed to `main`. This file lists the backend work still needed.
Project: Supabase "Glime 1" (`ufoulgbiqgjriwapuopc`).

## 1. What changed in the frontend

- `creator.html` has a new **Accounts** tab (`creator.html#social`). It is built by `creator-social-addon.js`.
- It shows one card each for **YouTube** and **X (Twitter)**, with **Connect / Reconnect** and **Disconnect** buttons.
- The YouTube and X tabs were **removed from `others.html`**.
- To keep old links working, `others.html` forwards any OAuth return (`?youtube_*=` or `?x_*=`) to `creator.html#social`.
- LinkedIn later: add one more entry to `PROVIDERS` in `creator-social-addon.js` and build the three backend pieces below for it.
- The old files `others-youtube-addon.js` and `others-x-addon.js` are no longer loaded. They can be deleted whenever you want.

## 2. Already built (YouTube)

| Item | Type | Notes |
|---|---|---|
| `youtube_connections` | table | One row per client. Tokens stored here. RLS on, no policies (service role only) |
| `youtube_oauth_states` | table | PKCE state, 10 minute life, single use |
| `get_my_youtube_connection()` | RPC | Returns `connected`, `channel_id`, `channel_title`, `channel_handle`, `connected_at` |
| `youtube-oauth-start` | edge function (JWT on) | Returns `{ url }` for Google consent. Scope: `youtube.force-ssl` |
| `youtube-oauth-callback` | edge function (JWT off) | Exchanges code, reads the channel, saves tokens, redirects back |

Secrets used: `YOUTUBE_CLIENT_ID` / `YOUTUBE_CLIENT_SECRET`, falling back to `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET`.
Google Cloud redirect URI: `https://ufoulgbiqgjriwapuopc.supabase.co/functions/v1/youtube-oauth-callback`

X already has `x_connections`, `x_oauth_states`, `get_my_x_connection()`, `x-oauth-start`, `x-oauth-callback`.

## 3. To build: Creator permission check (server side)

Hiding the tab is not security. The backend must refuse anyone who is not an approved creator.

Rule: the caller's client must have a row in `creator_applications` with `status = 'approved'` (compare case-insensitively, same as the Creator page).

### 3.1 Edge functions `youtube-oauth-start` and `x-oauth-start`

After finding the client from the JWT, add:

```ts
const { data: app } = await admin
  .from("creator_applications")
  .select("status")
  .eq("auth_user_id", userData.user.id)
  .ilike("status", "approved")
  .limit(1)
  .maybeSingle();
if (!app) return json(req, { error: "Only approved creators can connect accounts." }, 403);
```

The frontend shows this `error` text to the user.

### 3.2 RPCs `get_my_youtube_connection()` and `get_my_x_connection()`

If the caller is not an approved creator, return:

```json
{ "connected": false, "reason": "creator_not_approved" }
```

(You can use the existing `creator_is_approved()` helper, or query `creator_applications` for `auth.uid()`.)
The frontend then shows "Locked" and disables the Connect button.

## 4. To build: Disconnect functions

Create `youtube-disconnect` and `x-disconnect`. Both: `verify_jwt = true`, `POST`, same CORS block as `x-oauth-start`.

Steps for each:

1. Read the bearer token, get the user, find `client_id` from `client_data` (same as the start functions).
2. Run the same approved-creator check as section 3.1.
3. Load the saved row for that `client_id` (`youtube_connections` / `x_connections`).
4. Try to **revoke the token at the provider** (ignore failures, but log them):
   - YouTube: `POST https://oauth2.googleapis.com/revoke` with form body `token=<refresh_token or access_token>`.
   - X: `POST https://api.x.com/oauth2/revoke` with Basic auth (`X_CLIENT_ID:X_CLIENT_SECRET`) and form body `token=<token>&token_type_hint=refresh_token`.
5. **Delete the row** (or set `status = 'disconnected'` and null `access_token` / `refresh_token`). Always do this, even if revoke failed.
6. Return `{ "ok": true }`. On a real error return `{ "error": "..." }` with a non-2xx status.

The frontend calls `sb.functions.invoke('youtube-disconnect' | 'x-disconnect', { body: {} })`.
Until these exist, the Disconnect button shows "Disconnect is not available yet." (it handles the 404 safely).

After disconnect, both status RPCs already return `connected: false` (they only report rows with `status = 'connected'`).

## 5. To change: callback redirect target

In `youtube-oauth-callback` and `x-oauth-callback`, change:

```ts
const FRONTEND_URL = "https://glime.online/others.html";   // old
const FRONTEND_URL = "https://glime.online/creator.html";  // new
// and the hash:
url.hash = "social";   // was "youtube" / "x"
```

This is not urgent. `others.html` already forwards the old redirect, but going straight to `creator.html#social` is cleaner.
Query keys stay the same: `youtube_connected`, `youtube_channel`, `youtube_error`, `x_connected`, `x_username`, `x_error`.

## 6. To build later: comment reply worker

Not built yet. Needs one decision first (see chat). Recommended design:

- A separate `youtube-comment-worker` edge function, run by `pg_cron` every few minutes (same pattern as `glime-telegram-worker-tick`).
- For each connected channel: refresh the access token when needed, list new top-level comments (`commentThreads.list`), skip the channel's own comments and already-handled ones.
- Ask the AI for a reply from the client's Knowledge Base and offers, then post it with `comments.insert` as the channel.
- Keep a `youtube_comment_log` table (comment id, status, reply, error) so a comment is never answered twice.
- Keep it separate from `client-ai-runtime`, because that function and many tables only allow the channels `instagram` and `whatsapp`.
- YouTube API quota: `comments.insert` costs 50 units, a daily limit of 10,000 units means roughly 200 replies a day for the whole app unless Google raises the quota.

## 7. LinkedIn later (same pattern)

For each new platform, create: `<name>_connections`, `<name>_oauth_states`, `get_my_<name>_connection()`, `<name>-oauth-start`, `<name>-oauth-callback`, `<name>-disconnect`, all with the creator check from section 3. Then add one entry to `PROVIDERS` in `creator-social-addon.js`.

## 8. Test checklist

- Approved creator: Creator > Accounts shows both cards. Connect works and returns to `creator.html#social` with the channel name.
- Not approved: Connect returns 403 with the message above; the RPC returns `creator_not_approved`.
- Disconnect: tokens are gone from the table, card shows "Not connected", Google no longer lists GLIME under the account's third-party access.
