# YouTube + X Connect inside Creator: Backend Spec

Project: Supabase "Glime 1" (`ufoulgbiqgjriwapuopc`).
Frontend is done and pushed to `main`. **The YouTube backend is built and deployed.** X still needs its part (section 6).

## 1. Frontend (done)

- `creator.html` has an **Accounts** tab (`creator.html#social`), built by `creator-social-addon.js`.
- One card each for **YouTube** and **X (Twitter)**: Connect / Reconnect and Disconnect.
- The YouTube and X tabs were removed from `others.html`. An old OAuth return that still lands on `others.html` is forwarded to `creator.html#social`.
- LinkedIn later: add one entry to `PROVIDERS` in `creator-social-addon.js` and build the same backend pieces (section 7).
- `others-youtube-addon.js` and `others-x-addon.js` are no longer loaded. Delete them whenever you like.

## 2. YouTube backend (built)

| Item | Type | What it does |
|---|---|---|
| `youtube_connections` | table | One row per client: tokens, channel, `status`, `auto_reply_enabled` (default true), `last_polled_at`, `last_error`. RLS on, no policies (service role only) |
| `youtube_oauth_states` | table | PKCE state, 10 minute life, single use |
| `youtube_comment_log` | table | One row per handled comment (`unique(client_id, comment_id)`), with status `processing / replied / skipped / failed`, the reply text and tokens used |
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

## 3. How the reply worker behaves

For every connection with `status = 'connected'` and `auto_reply_enabled = true`:

1. Skips the client unless the creator application is approved, the AI brain is `active`, and AI credits are above 0. The reason is saved in `youtube_connections.last_error`.
2. Refreshes the access token when needed. If Google says `invalid_grant` the connection is set to `status = 'error'` (the client must reconnect).
3. Reads the newest 30 comment threads of the whole channel (`commentThreads.list`, `allThreadsRelatedToChannelId`).
4. Keeps only comments that are: posted **after the channel was connected**, newer than 72 hours, have no reply yet, are not the owner's own, and are at most 700 characters.
5. Claims each comment in `youtube_comment_log` first, so a comment is never answered twice, even if two runs overlap.
6. Asks the AI (`glime-ai-provider`) for a 1 to 2 sentence public reply, using the client's Knowledge Base (rules, policies, FAQs, general), published offers with prices, tone and the brain's instructions. Spam, abuse, hate, politics and off-topic comments are answered with SKIP and no reply is posted. Replies with links, or with control tags, are never posted.
7. Posts the reply with `comments.insert` as the channel and logs it.
8. Charges AI credits the same way as the WhatsApp and Instagram AI (1 credit = 1 token) through `glime_billing_consume_ai_credits`.

Limits: 5 replies per client per run, 50 per client per day, 25 channels per run.

**YouTube API quota:** the app has 10,000 units a day by default. `commentThreads.list` costs 1 unit per call and `comments.insert` costs 50 units. A poll every 10 minutes is about 144 units a day per channel, so with many channels or many replies the quota can run out. When Google answers `quotaExceeded` the worker stops and retries on the next run. Ask Google for a higher quota when more creators connect.

Turn auto-reply off for one client: `update youtube_connections set auto_reply_enabled = false where client_id = '...'`. There is no switch on the page yet.

See what it replied: `select created_at, author_name, comment_text, reply_text, status, skip_reason, error from youtube_comment_log where client_id = '...' order by created_at desc;`

## 4. Not done yet

- No page where the creator can see replies or switch auto-reply on or off (the table and column exist, the UI does not).
- Replies are posted automatically. There is no approval step.
- The worker was tested only for security and for "no work to do". The first real reply needs a connected channel whose client is an **approved creator** with a new comment posted after connecting.

## 5. Check list for the first real test

1. Approve the client as a creator in the admin Creators tab (the YouTube account used for testing, client `GLM-0003`, has no creator application yet, so the worker skips it).
2. Open Creator > Accounts and press Reconnect YouTube (so `connected_at` is fresh).
3. Write a new comment on one of the channel's videos from another account.
4. Wait up to 10 minutes, then read `youtube_comment_log`.

## 6. X: still to build

Same pieces as YouTube, for X:

- `x-oauth-start` and `x-oauth-callback`: add the approved-creator check, change the callback redirect to `https://glime.online/creator.html` with hash `social`.
- `get_my_x_connection()`: return `{connected:false, reason:'creator_not_approved'}` for non-creators.
- `x-disconnect` (new): approved creators only, revoke at `https://api.x.com/2/oauth2/revoke` (Basic auth with the X client id and secret, form body `token`, `token_type_hint`), then delete the `x_connections` row. Return `{ ok: true }`.
- Until `x-disconnect` exists the Disconnect button on the X card shows "Disconnect is not available yet".

## 7. LinkedIn later (same pattern)

For each platform: `<name>_connections`, `<name>_oauth_states`, `get_my_<name>_connection()`, `<name>-oauth-start`, `<name>-oauth-callback`, `<name>-disconnect`, each with the creator check from section 2, then one entry in `PROVIDERS` in `creator-social-addon.js`. A comment-reply worker is a separate function per platform, kept apart from `client-ai-runtime` (that function and many tables only allow the channels `instagram` and `whatsapp`).
