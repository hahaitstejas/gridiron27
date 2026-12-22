# Gridiron 27 on Roblox (0.1)

Run the ball, break tackles, score. A small Luau game of its own; it shares nothing with the web game's code.

## Try it

1. Install Roblox Studio from roblox.com (free) and sign in.
2. Open `Gridiron27.rbxl`.
3. Press **F5** (Play). You are running after 2 seconds.

Controls: move as usual. Shift sprint, Q / E juke, R spin, F truck, C stiff arm, Space dive.
Controller: RT sprint, LB / RB juke, X spin, Y truck, B stiff arm, A dive. Phones get buttons.

If something breaks: **View → Output**, copy the red lines and send them.

## Publish (ages 16+, free)

1. In Studio: **File → Publish to Roblox**. Name it `Gridiron 27`, genre Sports.
2. **Game Settings → Security**: turn on **Enable Studio Access to API Services** (saves best scores while testing).
3. On create.roblox.com, open the game:
   - server size **8**
   - upload `art/icon.png` and `art/thumbnail.png`
   - paste the description below
4. Make it public. The content form asks first about age-restricted content: answer **No**.

You need an age check on your account first. All ages (under 16) needs more: government ID, 2-step login,
a 1,000 Robux fee or a Roblox Plus / Premium plan, and a review.

### Description

> Take the handoff and go. Four downs to get ten yards, juke, spin, truck and stiff-arm your way past tacklers who
> get faster every first down. Heavy hits send you flying. Beat your longest drive and climb the touchdown board.
> Version 0.1: tell us what to add.

## Work on it

```bash
rojo build default.project.json -o Gridiron27.rbxl
```

```bash
lune run tests/run
```

`node art/make.mjs art` redraws the icon and thumbnail.

- `src/shared`: `Config` (all numbers), `Rules` (downs, saving), `Play` (tacklers and hits). Pure, tested.
- `src/server`: `Game.server` (the server decides downs, scores and hits), `Field`.
- `src/client`: `Client.client` (controls, camera, HUD, tackler bodies).
