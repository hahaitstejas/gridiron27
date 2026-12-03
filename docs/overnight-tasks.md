# Overnight tasks (Dec 2 → Dec 3, 2026)

Work window: now → **11:31 AM Central, Dec 3** (hard stop). Check-ins at 1:30 AM and 6:30 AM (usage limit resets).
Workflow per item: test → commit → push → merge to main (pre-approved). Tick items off here as they land.
Rules: no NFL / EA IP, CC0 / CC BY assets only (credit them), never commit `public/local/`, confirm dialogs start on No.

## 1. Smaller fixes and polish
- [x] Offline single file 11.9 MB → 6.3 MB (half-size stadium light maps + no duplicate woff fonts); checked it runs from disk.
- [x] Starred plays per franchise: a franchise keeps its own list (starts as a copy of yours, saved with the franchise).
- [x] Bug sweep: sim (2000 plays: 66% cmp, 2.5% INT, 8.0% sacks, 4.1 yds/carry), 16 games (26.1 pts, 386 yds), fuzz and the
      smoke test all clean, no invariant violations.

## 2. Online game fixes
- [x] Reconnect after a dropped connection: acks + re-sends of lost inputs, the game waits through a dropout (no 25 s
      cut-off) and carries on by itself; tested with 15% message loss + a 3 s blackout, still in sync.
- [ ] Spectators: a friend can watch an online game (read-only; receives the inputs, runs the same sim).

## 3. UPDATE 7.0: online franchise with friends (the big one)
- [ ] Design: one shared league in the cloud (owner + invited friends, each runs a team), stored in Supabase; written up in
      `docs/online-franchise.md`.
- [ ] Backend: `supabase/franchise.sql` (tables + row-level security; the user runs it once), plus the localStorage mock so
      it works with `?mockOnline` and in tests.
- [ ] Screens: create a league / invite friends / join, the shared hub (standings, schedule, whose turn), roster moves for
      your own team only.
- [ ] Games: friend vs friend = an online game (existing lockstep), everything else simmed; results posted to the league.
- [ ] The owner advances the week (once every friend game is played or marked to sim).
- [ ] Tests (mock backend) + a live check with the two test accounts.

## 4. Player model (art/model, Blender script) — renders for the user to review
- [ ] Set up Blender (pip `bpy`) + the MakeHuman data in the container.
- [ ] Neck and the gap between collar and helmet.
- [ ] Glove details (seams, palm, knuckle pads) instead of plain hands.
- [ ] Folds / creases in pants and socks.
- [ ] Rounder tops on the shoulder pads.
- [ ] Send before / after renders. (No animation work until the user signs off the model.)

## Waiting on the user
- Run `supabase/extras2.sql` once (team looks on Community Files), and later `supabase/franchise.sql` for 7.0.
- Delete the test accounts TestFriendA27 / TestFriendB27 in Supabase when done testing.
- "Anonymous play stats": only if the user confirms.
