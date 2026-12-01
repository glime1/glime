# YouTube + X Connect inside Creator: Backend Spec

Project: Supabase "Glime 1" (`ufoulgbiqgjriwapuopc`).
Frontend is done and pushed to `main`. **The YouTube backend is built, deployed and tested with a real comment.** X still needs its part (section 6).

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

## 3. How the reply worker behaves

For every connection with `status = 'connected'` and `auto_reply_enabled = true`:

1. Skips the client unless the creator application is approved, the account is active, the AI brain is `active`, and AI credits are above 0. The reason is saved in `youtube_connections.last_error`.
2. Refreshes the access token when needed. If Google says `invalid_grant` the connection is set to `status = 'error'` (the client must reconnect).
3. Reads the newest 30 comment threads of the whole channel (`commentThreads.list`, `allThreadsRelatedToChannelId`).
4. Keeps only comments that are: posted **after the channel was connected**, newer than 72 hours, have no reply yet, are not the owner's own, and are at most 700 characters.
5. Claims each comment in `youtube_comment_log` first, so a comment is never answered twice, even if two runs overlap.
6. **Fixed Q&A first.** It asks `fixed_qa_match` (the client's saved questions and answers). On a match the saved answer is posted exactly as written: no AI call, 0 credits, and the saved answer's `use_count` goes up. The reply is logged with `reply_source = 'fixed_qa'`. The saved answer may contain links (the client wrote it).
7. **Otherwise the AI** (`glime-ai-provider`) writes a 1 to 2 sentence public reply from the client's Knowledge Base (rules, policies, FAQs, general), published offers with prices, tone and the brain's instructions. Spam, abuse, hate, politics and off-topic comments are answered with SKIP and no reply is posted. An AI reply that contains a link of its own is never posted.
8. **WhatsApp chat link.** If the client has a connected WhatsApp number and the viewer shows real interest (asks the price or details, wants to buy, book or talk), the AI adds the control tag `[[WA]]`. The worker removes the tag and appends `https://wa.me/<number>?text=Hi%2C%20I%20saw%20your%20YouTube%20video.` on a new line. The AI never writes a link or a number itself. Without a connected WhatsApp number the reply goes without a link. The viewer taps the link, WhatsApp opens with the message ready, and the existing WhatsApp system creates the lead when the message arrives.
9. Posts the reply with `comments.insert` as the channel and logs it.
10. AI replies are charged like the WhatsApp and Instagram AI (1 credit = 1 token) through `glime_billing_consume_ai_credits`. Fixed Q&A replies cost no credits.

Limits: 5 replies per client per run, 50 per client per day, 25 channels per run.

**YouTube API quota:** the app has 10,000 units a day by default. `commentThreads.list` costs 1 unit per call and `comments.insert` costs 50 units. A poll every 10 minutes is about 144 units a day per channel, so with many channels or many replies the quota can run out. Running the worker more often does not cost money, but it uses this quota faster (every minute would be 1,440 units a day per channel). When Google answers `quotaExceeded` the worker stops and retries on the next run. Ask Google for a higher quota when more creators connect.

Turn auto-reply off for one client: `update youtube_connections set auto_reply_enabled = false where client_id = '...'`. There is no switch on the page yet.

See what it replied: `select created_at, author_name, comment_text, reply_text, reply_source, status, skip_reason, error from youtube_comment_log where client_id = '...' order by created_at desc;`

## 4. Not done yet

- No page where the creator can see replies or switch auto-reply on or off (the table and column exist, the UI does not).
- Replies are posted automatically. There is no approval step.
- YouTube may hold a reply that contains a link or a number as spam. Watch the first few days of replies that carry the WhatsApp link.
- The Fixed Q&A usage is not written to `client_fixed_qa_log` (that table only accepts WhatsApp and Instagram). Only `use_count` and `youtube_comment_log` record it.
- A second connection on the same channel (for example `GLM-0003`, which is not an approved creator and is skipped) would double-reply if that client were ever approved. Remove it if that happens.

## 5. First real test (done)

Client `GLM-0006`, an approved creator, connected the channel `GLIME – AI Business Automation`. A viewer wrote "Price" on a video and the channel replied with the real plan prices. Fixed Q&A and the WhatsApp link were added after that test and are deployed, but have not yet been seen on a live comment.

## 6. X: still to build

Same pieces as YouTube, for X:

- `x-oauth-start` and `x-oauth-callback`: add the approved-creator check, change the callback redirect to `https://glime.online/creator.html` with hash `social`.
- `get_my_x_connection()`: return `{connected:false, reason:'creator_not_approved'}` for non-creators.
- `x-disconnect` (new): approved creators only, revoke at `https://api.x.com/2/oauth2/revoke` (Basic auth with the X client id and secret, form body `token`, `token_type_hint`), then delete the `x_connections` row. Return `{ ok: true }`.
- Until `x-disconnect` exists the Disconnect button on the X card shows "Disconnect is not available yet".

## 7. LinkedIn later (same pattern)

For each platform: `<name>_connections`, `<name>_oauth_states`, `get_my_<name>_connection()`, `<name>-oauth-start`, `<name>-oauth-callback`, `<name>-disconnect`, each with the creator check from section 2, then one entry in `PROVIDERS` in `creator-social-addon.js`. A comment-reply worker is a separate function per platform, kept apart from `client-ai-runtime` (that function and many tables only allow the channels `instagram` and `whatsapp`).
