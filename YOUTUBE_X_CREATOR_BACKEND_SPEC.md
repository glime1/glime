# Creator Accounts (YouTube + Facebook Page): Backend Spec

Project: Supabase "Glime 1" (`ufoulgbiqgjriwapuopc`).
Frontend is done and pushed to `main`. **The YouTube backend is built, deployed and tested with a real comment.** The Facebook Page backend is still to build (section 6). X (Twitter) was dropped (section 8).

## 1. Frontend (done)

- `creator.html` has an **Accounts** tab (`creator.html#social`), built by `creator-social-addon.js`.
- One card each for **YouTube** and **Facebook Page**: Connect / Reconnect and Disconnect.
- The Facebook card shows **Coming soon** until its status RPC exists (it detects the missing function by itself, so no frontend change is needed when the backend goes live).
- The YouTube and X tabs were removed from `others.html`. An old YouTube or X OAuth return that still lands on `others.html` is forwarded to `creator.html#social`.
- Another platform later (LinkedIn, Threads): add one entry to `PROVIDERS` in `creator-social-addon.js` and build the same backend pieces (section 7).
- `others-youtube-addon.js` and `others-x-addon.js` are no longer loaded. Delete them whenever you like.

## 2. YouTube backend (built)

| Item | Type | What it does |
|---|---|---|
| `youtube_connections` | table | One row per client: tokens, channel, `status`, `auto_reply_enabled` (default true), `last_polled_at`, `last_error`. RLS on, no policies (service role only) |
| `youtube_oauth_states` | table | PKCE state, 10 minute life, single use |
| `youtube_comment_log` | table | One row per handled comment (`unique(client_id, comment_id)`): status `processing / replied / skipped / failed`, reply text, tokens used, `reply_source` (`ai` or `fixed_qa`) |
| `get_my_youtube_connection()` | RPC | Returns `connected`, channel info. Returns `{connected:false, reason:'creator_not_approved'}` for non-creators |
| `youtube_worker_token_ok(text)` | function | Checks the cron token against the vault secret `glime_youtube_cron_token`. Service role only |
| `youtube-oauth-start` | edge function (JWT) | Returns the Google consent URL. **403 for non-approved creators** |
| `youtube-oauth-callback` | edge function (no JWT) | Saves the connection, re-checks creator approval, redirects to `creator.html#social` |
| `youtube-disconnect` | edge function (JWT) | Approved creators only. Revokes the token at Google (best effort), then deletes the saved row |
| `youtube-comment-worker` | edge function (no JWT) | Replies to new comments (section 3) |
| `glime-youtube-comment-worker` | pg_cron, every 10 minutes | Calls the worker through `pg_net` with the vault token |

Secrets used: `YOUTUBE_CLIENT_ID` / `YOUTUBE_CLIENT_SECRET`, falling back to `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET`.
Google Cloud redirect URI: `https://ufoulgbiqgjriwapuopc.supabase.co/functions/v1/youtube-oauth-callback`
Scope: `https://www.googleapis.com/auth/youtube.force-ssl`.

## 3. How the YouTube reply worker behaves

For every connection with `status = 'connected'` and `auto_reply_enabled = true`:

1. Skips the client unless the creator application is approved, the account is active, the AI brain is `active`, and AI credits are above 0. The reason is saved in `youtube_connections.last_error`.
2. Refreshes the access token when needed. If Google says `invalid_grant` the connection is set to `status = 'error'` (the client must reconnect).
3. Reads the newest 30 comment threads of the whole channel (`commentThreads.list`, `allThreadsRelatedToChannelId`).
4. Keeps only comments that are: posted **after the channel was connected**, newer than 72 hours, have no reply yet, are not the owner's own, and are at most 700 characters.
5. Claims each comment in `youtube_comment_log` first, so a comment is never answered twice, even if two runs overlap.
6. **Fixed Q&A first.** It asks `fixed_qa_match` (the client's saved questions and answers). On a match the saved answer is posted exactly as written: no AI call, 0 credits, and the saved answer's `use_count` goes up. Logged with `reply_source = 'fixed_qa'`.
7. **Otherwise the AI** (`glime-ai-provider`) writes a 1 to 2 sentence public reply from the client's Knowledge Base, published offers with prices, tone and the brain's instructions. Spam, abuse, hate, politics and off-topic comments are answered with SKIP and no reply is posted. An AI reply that contains a link of its own is never posted.
8. **WhatsApp chat link.** If the client has a connected WhatsApp number and the viewer shows real interest, the AI adds the control tag `[[WA]]`. The worker removes the tag and appends `https://wa.me/<number>?text=Hi%2C%20I%20saw%20your%20YouTube%20video.` on a new line. The AI never writes a link or a number itself. Without a connected WhatsApp number the reply goes without a link.
9. Posts the reply with `comments.insert` as the channel and logs it.
10. AI replies are charged like the WhatsApp and Instagram AI (1 credit = 1 token). Fixed Q&A replies cost no credits.

Limits: 5 replies per client per run, 50 per client per day, 25 channels per run.

**YouTube API quota:** 10,000 units a day by default. `commentThreads.list` costs 1 unit per call and `comments.insert` costs 50 units. A poll every 10 minutes is about 144 units a day per channel. Running the worker more often costs no money but uses the quota faster (every minute would be 1,440 units a day per channel). On `quotaExceeded` the worker stops and retries on the next run. Ask Google for a higher quota when more creators connect.

Turn auto-reply off for one client: `update youtube_connections set auto_reply_enabled = false where client_id = '...'`. There is no switch on the page yet.

See what it replied: `select created_at, author_name, comment_text, reply_text, reply_source, status, skip_reason, error from youtube_comment_log where client_id = '...' order by created_at desc;`

## 4. Not done yet (YouTube)

- No page where the creator can see replies or switch auto-reply on or off (the table and column exist, the UI does not).
- Replies are posted automatically. There is no approval step.
- YouTube may hold a reply that contains a link or a number as spam. Watch the first few days of replies that carry the WhatsApp link.
- Fixed Q&A usage is not written to `client_fixed_qa_log` (that table only accepts WhatsApp and Instagram). Only `use_count` and `youtube_comment_log` record it.
- A second connection on the same channel (for example `GLM-0003`, which is not an approved creator and is skipped) would double-reply if that client were ever approved. Remove it if that happens.
- Fixed Q&A and the WhatsApp link are deployed but have not yet been seen on a live comment.

## 5. First real test (done)

Client `GLM-0006`, an approved creator, connected the channel `GLIME – AI Business Automation`. A viewer wrote "Price" on a video and the channel replied with the real plan prices.

## 6. Facebook Page: backend to build

The frontend card is ready and expects this contract (names must match, otherwise the card stays on "Coming soon" or shows an error):

| Piece | Contract |
|---|---|
| `get_my_facebook_connection()` RPC (`authenticated` only) | `{ "connected": true, "pages": [{"id": "...", "name": "..."}], "connected_at": "..." }`, or `{ "connected": false }`, or `{ "connected": false, "reason": "creator_not_approved" }` for non-creators |
| `facebook-oauth-start` (JWT) | Returns `{ "url": "<Facebook login dialog URL>" }`. For a non-approved creator: HTTP 403 with `{ "error": "Only approved creators can connect Facebook." }` |
| `facebook-oauth-callback` (no JWT) | Saves the connection, then redirects to `https://glime.online/creator.html?facebook_connected=1&facebook_page=<page names>#social`. On failure: `...?facebook_error=<short message>#social` |
| `facebook-disconnect` (JWT) | Approved creators only. Removes the saved tokens and the Page webhook subscription. Returns `{ "ok": true }` |

Suggested design (check the permission names against Meta's current docs before App Review):

- Use the same Meta app as Instagram and WhatsApp.
- Permissions: `pages_show_list`, `pages_read_engagement`, `pages_manage_engagement`, `pages_read_user_content`, and `pages_manage_metadata` (needed to subscribe a Page to the app). These need **Meta App Review**.
- Flow: login dialog with a `state` stored in `facebook_oauth_states` (single use, 10 minutes), exchange the code for a user token, make it long-lived, call `GET /me/accounts` to get the Pages the user chose and their Page access tokens, save them, then subscribe each Page with `POST /{page-id}/subscribed_apps?subscribed_fields=feed`.
- Tables: `facebook_connections` (client_id, page_id, page_name, page_access_token, status, auto_reply_enabled, last_error), `facebook_oauth_states`, `facebook_comment_log`. RLS on, no policies, same as the YouTube tables.
- Comments arrive by **webhook** (`feed` events where the item is a comment and the verb is `add`), so replies can be almost instant and there is no polling quota. Make a function `facebook-comment-webhook` that answers Meta's verification request, checks `X-Hub-Signature-256`, ignores the Page's own comments, claims each comment in `facebook_comment_log`, and then reuses the same pipeline as YouTube: Fixed Q&A first, then the AI, then the wa.me link when the viewer is interested.
- Reply with `POST /{comment-id}/comments` using the Page access token.
- Keep the creator-approved check in all four functions and the RPC, and the account, brain and credits checks in the webhook, exactly as in the YouTube worker.

## 7. Another platform later (same pattern)

For each platform: `<name>_connections`, `<name>_oauth_states`, `get_my_<name>_connection()`, `<name>-oauth-start`, `<name>-oauth-callback`, `<name>-disconnect`, each with the creator check from section 2, then one entry in `PROVIDERS` in `creator-social-addon.js`. The comment-reply function is separate per platform and kept apart from `client-ai-runtime` (that function and many tables only allow the channels `instagram` and `whatsapp`).

## 8. X (Twitter): dropped

X charges for every API read and post (and much more for a post that contains a link), and the Indian market is small for this use. The X card was removed from the Accounts tab. The old tables and functions (`x_connections`, `x_oauth_states`, `get_my_x_connection`, `x-oauth-start`, `x-oauth-callback`) were not touched and still exist.
