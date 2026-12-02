# Creator Accounts (YouTube + Facebook Page): Backend Spec

Project: Supabase "Glime 1" (`ufoulgbiqgjriwapuopc`).
Frontend is done and pushed to `main`. **The YouTube backend is built, deployed and tested with a real comment. The Facebook Page backend is built and deployed but NOT yet tested** (it needs the Meta app set up first, see section 6). X (Twitter) was dropped (section 8).

## 0. Important: the project is at its edge-function limit

Supabase refused to create more functions ("Max number of functions reached for project"). Because of that, all Facebook pieces live in ONE function, `facebook-oauth-start`, told apart by path. Anything new (LinkedIn and so on) will need an upgraded Supabase plan or removing functions that are no longer used. After upgrading, the Facebook function can be split into separate functions if you want cleaner names.

## 1. Frontend (done)

- `creator.html` has an **Accounts** tab (`creator.html#social`), built by `creator-social-addon.js`.
- One card each for **YouTube** and **Facebook Page**: Connect / Reconnect and Disconnect.
- A card shows **Coming soon** if its status RPC is missing (the Facebook RPC now exists, so it shows Connect).
- The YouTube and X tabs were removed from `others.html`. An old YouTube or X OAuth return that still lands on `others.html` is forwarded to `creator.html#social`.
- Another platform later: add one entry to `PROVIDERS` in `creator-social-addon.js` and build the same backend pieces (section 7). `disconnect` and `disconnectBody` let a provider use a single shared function.
- `others-youtube-addon.js` and `others-x-addon.js` are no longer loaded. Delete them whenever you like.

## 2. YouTube backend (built)

| Item | Type | What it does |
|---|---|---|
| `youtube_connections` | table | One row per client: tokens, channel, `status`, `auto_reply_enabled` (default true), `last_polled_at`, `last_error`. RLS on, no policies (service role only) |
| `youtube_oauth_states` | table | PKCE state, 10 minute life, single use |
| `youtube_comment_log` | table | One row per handled comment (`unique(client_id, comment_id)`): status, reply text, tokens used, `reply_source` (`ai` or `fixed_qa`) |
| `get_my_youtube_connection()` | RPC | Returns `connected`, channel info. `{connected:false, reason:'creator_not_approved'}` for non-creators |
| `youtube_worker_token_ok(text)` | function | Checks the cron token against the vault secret `glime_youtube_cron_token`. Service role only |
| `youtube-oauth-start` | edge function (JWT) | Returns the Google consent URL. 403 for non-approved creators |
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
5. Claims each comment in `youtube_comment_log` first, so a comment is never answered twice.
6. **Fixed Q&A first** (`fixed_qa_match`): the saved answer is posted exactly as written, no AI call, 0 credits, `use_count` goes up.
7. **Otherwise the AI** (`glime-ai-provider`) writes a 1 to 2 sentence public reply from the client's Knowledge Base, published offers with prices, tone and the brain's instructions. Spam, abuse, hate, politics and off-topic comments get SKIP (no reply). An AI reply that contains a link of its own is never posted.
8. **WhatsApp link.** If the client has a connected WhatsApp number and the viewer shows real interest, the AI adds the control tag `[[WA]]`; the worker removes it and appends `https://wa.me/<number>?text=Hi%2C%20I%20saw%20your%20YouTube%20video.` The AI never writes a link or number itself.
9. Posts with `comments.insert` and logs it. AI replies are charged like the WhatsApp and Instagram AI (1 credit = 1 token). Fixed Q&A replies cost nothing.

Limits: 5 replies per client per run, 50 per client per day, 25 channels per run.

**YouTube API quota:** 10,000 units a day by default. `commentThreads.list` costs 1 unit and `comments.insert` 50 units. A poll every 10 minutes is about 144 units a day per channel. Running the worker more often costs no money but uses the quota faster. On `quotaExceeded` the worker stops and retries on the next run. Ask Google for a higher quota when more creators connect.

Turn auto-reply off for one client: `update youtube_connections set auto_reply_enabled = false where client_id = '...'`.

See what it replied: `select created_at, author_name, comment_text, reply_text, reply_source, status, skip_reason, error from youtube_comment_log where client_id = '...' order by created_at desc;`

## 4. Not done yet (YouTube)

- No page where the creator can see replies or switch auto-reply on or off.
- Replies are posted automatically. There is no approval step.
- YouTube may hold a reply that contains a link as spam. Watch the first few days.
- Fixed Q&A usage is not written to `client_fixed_qa_log` (that table only accepts WhatsApp and Instagram). Only `use_count` and `youtube_comment_log` record it.
- A second connection on the same channel (for example `GLM-0003`, not an approved creator, so skipped) would double-reply if that client were ever approved.

## 5. First real YouTube test (done)

Client `GLM-0006`, an approved creator, connected the channel `GLIME – AI Business Automation`. A viewer wrote "Price" and the channel replied with the real plan prices.

## 6. Facebook Page backend (built, not yet tested)

| Item | Type | What it does |
|---|---|---|
| `facebook_connections` | table | One row per client and Page: `page_id`, `page_name`, `page_access_token`, `status`, `auto_reply_enabled` (default true), `last_error`. RLS on, no policies |
| `facebook_oauth_states` | table | Login state, 10 minute life, single use |
| `facebook_comment_log` | table | One row per handled comment (`comment_id` unique): status, reply text, `reply_source` (`ai` / `fixed_qa`), `private_reply` (`sent` / `failed` / `none`), tokens used |
| `get_my_facebook_connection()` | RPC | `{connected, pages:[{id,name}], connected_at}`; `{connected:false, reason:'creator_not_approved'}` for non-creators |
| `facebook_webhook_verify_ok(text)` | function | Checks Meta's verify token against the vault secret `glime_facebook_webhook_verify_token`. Service role only |
| `facebook-oauth-start` | ONE edge function (verify_jwt off) | Start, disconnect, OAuth callback and Meta webhook, by path (below) |

The function routes by path:

| Call | What it does |
|---|---|
| `POST /facebook-oauth-start` body `{}` | Returns `{url}` (Facebook login). The user token and the approved-creator rule are checked in code. 403 for non-approved creators |
| `POST /facebook-oauth-start` body `{"action":"disconnect"}` | Same checks, unsubscribes each Page from comment events (best effort) and deletes the saved rows |
| `GET /facebook-oauth-start/callback` | Facebook redirect: re-checks approval, makes a long-lived token, lists the Pages the user shared, saves them, subscribes each Page to the `feed` field, redirects to `creator.html?facebook_connected=1&facebook_page=<names>#social` (or `?facebook_error=...`) |
| `GET /facebook-oauth-start/webhook` | Meta webhook verification |
| `POST /facebook-oauth-start/webhook` | Meta Page feed events. `X-Hub-Signature-256` is checked with the app secret. Replies are prepared in the background after answering Meta |

### What happens on a new comment

1. Only top-level comments are handled (not replies to comments), not the Page's own comments, at most 700 characters.
2. Same checks as YouTube: approved creator, active account, AI brain `active`, credits above 0, at most 50 replies per client per day. The reason is saved in `facebook_connections.last_error`.
3. The comment is claimed in `facebook_comment_log` first, so it is never answered twice.
4. **Fixed Q&A first** (exact saved answer, no AI, 0 credits). Otherwise the **AI** writes a short reply from the Knowledge Base and published offers (links are never allowed in AI text).
5. **WhatsApp button.** If the client has a connected WhatsApp number and the visitor shows real interest (the AI adds the control tag `[[WA]]`), the system sends a **private reply on Messenger** (`POST /{page-id}/messages` with `recipient.comment_id`) using a button template with a `web_url` button "Chat on WhatsApp" that opens `https://wa.me/<number>?text=Hi%2C%20I%20saw%20your%20Facebook%20post.` Facebook allows only one private reply per comment, within 7 days, and needs `pages_messaging`.
6. If the private reply fails for any reason, the `wa.me` link is added to the **public** reply instead.
7. The public reply is posted with `POST /{comment-id}/comments` using the Page access token. A token error (code 190) sets the connection to `status = 'error'` so the client must reconnect.
8. AI replies are charged like the other channels (1 credit = 1 token). Fixed Q&A replies cost nothing.

A public comment cannot carry a button. The button is only possible in the private Messenger reply.

### Meta setup you must do (the code cannot do this)

1. **Which Meta app:** the function uses `FACEBOOK_APP_ID` / `FACEBOOK_APP_SECRET`, then `META_APP_ID` / `META_APP_SECRET`, then `WHATSAPP_APP_ID` / `WHATSAPP_APP_SECRET` (the WhatsApp app). If Facebook Pages should use a different Meta app, add `FACEBOOK_APP_ID` and `FACEBOOK_APP_SECRET` to the Supabase secrets.
2. In that Meta app add the products **Facebook Login** and **Webhooks**.
3. **Valid OAuth Redirect URI:** `https://ufoulgbiqgjriwapuopc.supabase.co/functions/v1/facebook-oauth-start/callback`
4. **Webhooks > Page object:** Callback URL `https://ufoulgbiqgjriwapuopc.supabase.co/functions/v1/facebook-oauth-start/webhook`. The verify token is stored in the vault. Read it with: `select decrypted_secret from vault.decrypted_secrets where name = 'glime_facebook_webhook_verify_token';` Subscribe the Page object to the **feed** field.
5. **Permissions** (Meta App Review is needed before real clients can use them; until then only people with a role on the app can test): `pages_show_list`, `pages_read_engagement`, `pages_read_user_content`, `pages_manage_engagement`, `pages_manage_metadata`, `pages_messaging`. Check the names against Meta's current docs when you submit.
6. The Page must be able to receive Messenger messages, and the "private replies" feature must not be switched off, or the WhatsApp button cannot be sent (the link then goes into the public reply).
7. The graph version is `v26.0` (same as WhatsApp). Change it with the `FACEBOOK_GRAPH_VERSION` secret.

### First test

1. Use a client that is an approved creator, has AI active and credits, and has WhatsApp connected.
2. Creator > Accounts > Connect Facebook Page and share a test Page.
3. From another account, comment on a post of that Page, for example "Price kya hai?".
4. Read the result: `select created_at, author_name, comment_text, reply_text, reply_source, private_reply, status, skip_reason, error from facebook_comment_log where client_id = '...' order by created_at desc;` and `select page_name, status, last_error from facebook_connections where client_id = '...';`

### Not done yet (Facebook)

- No page where the creator can see replies or switch auto-reply on or off (`facebook_connections.auto_reply_enabled` exists).
- Replies are posted automatically. There is no approval step.
- Reconnect replaces the list of Pages with the Pages the user shares at that moment.
- Fixed Q&A usage is only recorded in `use_count` and `facebook_comment_log`.

## 7. Another platform later (same pattern)

For each platform: `<name>_connections`, `<name>_oauth_states`, `get_my_<name>_connection()`, start, callback and disconnect (one function if the project is still at its limit), each with the approved-creator check, then one entry in `PROVIDERS` in `creator-social-addon.js`. The comment-reply logic is separate per platform and kept apart from `client-ai-runtime` (that function and many tables only allow the channels `instagram` and `whatsapp`).

## 8. X (Twitter): dropped

X charges for every API read and post (and much more for a post that contains a link), and the Indian market is small for this use. The X card was removed from the Accounts tab. The old tables and functions (`x_connections`, `x_oauth_states`, `get_my_x_connection`, `x-oauth-start`, `x-oauth-callback`) were not touched and still exist.
