# Ask & Learn: backend spec

Frontend: `ask-and-learn.html`, `ask-and-learn.js` (done). Backend: not built yet.
Supabase project: "Glime 1".

## Goal
A customer asks the price of an Instagram post or story that has no linked offer. GLIME asks the
owner on Telegram and/or WhatsApp. The owner replies with the price. GLIME saves the offer, links
the post and answers the customer. The AI never guesses a price.

## 1. Tables
RLS on for all three. No direct client writes; access only through the RPCs below.

`ask_learn_settings`: `client_id` (PK), `enabled` bool default false, `channel` text check in
('telegram','whatsapp','both') default 'telegram', `owner_whatsapp` text, `updated_at`.

`ask_learn_requests`: `id` uuid PK, `client_id`, `source` ('comment','dm','story'), `ig_media_id`,
`post_id` (nullable, instagram_posts), `question`, `suggested_name`, `status`
('pending','processing','answered','skipped','expired'), `answer_price` numeric, `answer_note`,
`answer_name`, `answered_via` ('telegram','whatsapp','website'), `offer_id`, `telegram_message_id`,
`whatsapp_message_id`, `created_at`, `answered_at`.
Unique index on (`client_id`, `ig_media_id`) where status in ('pending','processing').

`ask_learn_waiters`: `id`, `request_id`, `conversation_id`, `comment_id`, `customer_label`,
`asked_at`, `replied_at`, `error`.

## 2. RPCs
Security definer, `set search_path = public`. Resolve `client_id` from `auth.uid()` through
`client_data`; never accept it from the browser. Call `glime_require_active_access()` in writes.
Revoke from `anon`, grant to `authenticated`.

### `ask_learn_get() returns jsonb`
```json
{
  "enabled": true, "channel": "both", "owner_whatsapp": "919876543210",
  "telegram_ready": true, "telegram_name": "Ramesh", "whatsapp_ready": false,
  "pending": [{ "id": "uuid", "image_url": "https://...", "permalink": "https://...", "caption": "",
    "question": "Price?", "suggested_name": "", "customer_label": "@riya", "waiting_count": 2 }],
  "learned": [{ "name": "Blue kurti", "price": 499, "image_url": "https://...",
    "via": "Telegram", "learned_at": "2026-12-25T10:00:00Z" }]
}
```
- `telegram_ready`: a `telegram_recipients` row with `is_owner`, `enabled`, not `blocked`, `chat_id` set.
- `whatsapp_ready`: business WhatsApp connected and the owner-ask template approved.
- `pending`: oldest first, max 50. `learned`: newest first, max 30.

### `ask_learn_save_settings(p_enabled boolean, p_channel text, p_whatsapp text)`
Validate channel and number (11 to 15 digits). The owner number must not equal the connected
business number.

### `ask_learn_answer(p_request_id uuid, p_price numeric, p_name text, p_note text)`
Owner check, `p_price > 0`, then the shared apply step (section 5) with via = 'website'.

### `ask_learn_skip(p_request_id uuid)`
Pending to skipped. Customers get no price.

## 3. Detect the unknown price
In the Instagram comment, DM and story reply flows (`instagram-webhook`, `instagram-comment-reply`):
1. Settings enabled, the message asks for price or availability, and the post/story has no linked
   active offer with a price.
2. Create the request, or add a waiter to the open one (one question to the owner per post).
3. Tell the customer once: "Let me check the price and get back to you."
4. Limit: 10 owner questions per client per day. Do not ask again for 7 days after a skip.

## 4. Ask the owner and read the reply
### Telegram
- Queue in `telegram_outbox` (kind `ask_learn`, dedupe_key = request id) to the owner recipient.
  `glime-telegram-worker` sends the photo and question and stores `telegram_message_id`.
- `glime-telegram-webhook`: accept a reply only from the linked owner `chat_id`. Match by
  `reply_to_message`. A plain message without reply is accepted only if exactly one request is
  pending; otherwise ask the owner to reply on the photo.

### WhatsApp
- Send from the client's business number to `owner_whatsapp`. Outside the 24-hour window use an
  approved utility template with an image header (Meta decides the category and price).
- `whatsapp-webhook`: check this **before** the sales AI. Only messages from `owner_whatsapp` that
  reply to an ask message (or when exactly one request is pending) are owner answers. They must not
  create a lead or get a sales reply.

### Reading the answer
- `499` or `499, size M L, COD`: first number with a currency mark, else a number at the start,
  is the price. The rest is the note.
- Ranges, several prices or no clear price: ask the owner to send only the price. Never guess.
- `skip`: skip the request.
- Voice notes are not part of this version.

## 5. Apply step (one service-only function for all three channels)
1. Claim atomically: `update ... set status='processing' where id=$1 and status='pending'`.
   The first answer wins; later ones are told it is already answered.
2. Create offer, version and price, then publish. Name: `answer_name`, else first caption line, else
   "Instagram product <date>". `client_publish_offer_version_fast` depends on `auth.uid()`, so write
   an internal equivalent for webhooks. Respect plan limits on offers.
3. Set `instagram_posts.mapped_offer_id`, `mapping_source = 'ask_learn'` (check any constraint on
   this column). For stories upsert `instagram_story_offers`.
4. Reply to every waiter, respecting Meta rules: DM within 24 hours; comment private reply within
   7 days, once per comment. If the window closed, record the error and do not send.
5. Mark answered. On failure set the request back to pending.

Confirm to the owner: "Saved: Blue kurti, Rs 499. 2 customers answered."

## 6. Tests
- Two customers, same post: one owner question, both answered.
- Answer on Telegram and WhatsApp at the same time: one offer only.
- A message from any other number or chat is never treated as an owner answer.
- One client can never read or answer another client's request.
- Disabled setting: current behaviour is unchanged.
