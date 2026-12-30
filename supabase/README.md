# Gridiron 27 online setup (Supabase)

The online features (accounts, cloud saves, Community Files) run on a free Supabase project. The game works
without it: until the keys below are in `src/online/config.js`, the Online menu just says it isn't switched on.

## One-time setup (about 10 minutes)

1. Go to https://supabase.com and click **Start your project**. Sign in with GitHub.
2. Click **New project**. Name: `gridiron27`. Make up a database password and keep it somewhere safe.
   Pick the region closest to you. Free plan. Click **Create new project** and wait about 2 minutes.
3. Left sidebar → **SQL Editor** → **New query**. Paste everything in `supabase/schema.sql`, then click **Run**.
   It should say "Success. No rows returned".
4. Left sidebar → **Authentication** → **Sign In / Providers** → **Email**. Turn **Confirm email** OFF and save.
   (Players sign up with a username, not an email, so nobody could click a confirmation link.)
5. Left sidebar → **Project Settings** → **API Keys** (or **Data API**). Copy:
   - the **Project URL** (looks like `https://abcd1234.supabase.co`)
   - the **anon / public** key (a long string starting with `eyJ` or `sb_publishable_`)

   Both are safe to share and to ship in the game: the database rules in `schema.sql` decide what each player can
   read or change. **Never** share the `service_role` / secret key.
6. Put them in `src/online/config.js` (or send them to Claude to do it), commit, and every build (web, itch, Mac
   app) has online features.

## What's stored

| Table / bucket | What | Who can see it |
|---|---|---|
| `profiles` | username per account | everyone |
| `cloud_saves` + `saves` bucket | your league / franchise saves | only you |
| `community_files` + `community` bucket | shared league files: name, username, downloads, likes | everyone; only the uploader can delete |
| `community_likes`, `community_reports` | one like / report per player per file; 5 reports hide a file | likes: everyone; reports: nobody |

Free plan limits (late 2026): 500 MB database, 1 GB file storage, 5 GB downloads a month, 50,000 monthly users. A
league file is ~0.5-1 MB, so about 1,000 shared leagues fit before storage needs a look.

## Bug reports and feedback

Supabase → **Table Editor** → `error_reports`: crashes from players' games (newest last; `count`, `screen`, `context` say where).
`feedback`: what players sent with Send Feedback (pause menu or home → Settings). Delete rows once read.

## Moderation

Supabase dashboard → **Table Editor** → `community_files`: set `hidden` to true to hide a file, or delete the row.
Delete a player under **Authentication** → **Users**.

## Testing without a project

Add `?mockOnline` to the game's URL (or run `localStorage.setItem('g27.mockOnline', '1')` in the browser console):
the same screens run against a fake server kept in that browser's storage.

## Team looks on Community Files (UPDATE 6.1)

Run `supabase/extras2.sql` once (SQL Editor → New query → paste → Run). It lets Community Files hold team looks (one team's
colors, logo, uniforms and stadium) next to leagues and playbooks. Until then, sharing a team look says it needs this step;
leagues and playbooks work without it.

## Draft classes on Community Files (Dec 2026)

Run `supabase/extras3.sql` once the same way. It lets Community Files hold draft classes. Until then, sharing a draft class
says it needs this step; downloading works for any that are already there.

## Checked league results and recovery codes (Dec 24 2026)

Run `supabase/security.sql` once the same way (after `leagues.sql`). League scores then count only from the two players in the game, a second,
different score marks the game disputed (play it again or let the owner sim it), and players get a recovery code that resets a lost password.
Until then results work as before and the game says recovery codes aren't switched on.

## Safety fixes (Dec 24 2026)

Run `supabase/security2.sql` once the same way, after the files above. Players can then change only the fields the game changes, names
shown on leagues and feedback are the real account names, signed-out visitors can't see when someone was last online, and uploads have limits.

## Private game rooms, Delete Account, Quick Match (Dec 25 2026)

Run `supabase/part6.sql` once the same way, after the files above, then `supabase/quickmatch.sql`. Until the second one has run,
Quick Match says it isn't switched on yet.

## Play by Link (Dec 26 2026)

Run `supabase/linkgames.sql` once the same way. Until then the game says play by link isn't switched on yet.

## Limits per account (Dec 29 2026)

Run `supabase/part7.sql` once the same way, after `part6.sql`. It caps how much one account can store, so nobody can fill the free plan and
switch online play off for everyone. The game behaves the same before and after.

Then run `supabase/part8.sql`: one sender can send 30 reports or feedback messages an hour, so nobody can use up everyone's share.
