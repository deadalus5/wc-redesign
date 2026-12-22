# WC Redesign — developer notes

Working notes for whoever continues this build (human or agent): what exists, how to verify it,
what was measured, and what is left. Update it when any of that changes.

This is the second version of Wizards Chess. The [first](https://github.com/deadalus5/wizards-chess)
had retargeted human figures with chess tops on their heads. Here the pieces, their animation,
the captures and the special moves are new; the board, the hall, the interface, the rules
wrapper, the computer opponent, online play and the touch profile are the first version's,
little changed. For the history of those parts read the first version's `DEVNOTES.md`.

## Ground rules from the owner

- Every piece must read as its chess piece at a glance, and never as a costumed human. Asked for
  (2026-12-22): **carved stone figures, closer to the film's set**. King, queen, bishop and pawn
  are monolithic statues with stern carved faces and arms, fused into a chess-piece base; the
  rook is a tower and the knight a horse.
- **Fights are heavy and brutal:** pure weight and impact, grinding stone, sudden violence,
  everything smashed. Very little visible magic (an ember in the eyes is all there is).
- Captures stay long (about 7 to 10 s), longer where the moment deserves it.
- Light, materials and camera may change so that the pieces look their best, the black army
  above all. Board, hall and menus stay as they are.
- Rules come from chess.js; do not hand-roll rules. Do not write a chess engine: the computer is
  Stockfish, and every move it proposes is checked by chess.js.
- Original sculpts: inspired by the idea of the film's set, not copies of its designs.
- Look at what is built (stills, strips) and measure frame rate; iterate until it is good.

## Hosting

- https://github.com/deadalus5/wc-redesign, live at https://deadalus5.github.io/wc-redesign/ via
  GitHub Pages (source: GitHub Actions). `.github/workflows/deploy.yml` runs `npm ci`, `npm
  test`, `npm run build` and deploys `dist/` on every push to `main`.
- Vite's `base` is `/wc-redesign/` for builds only. Any new runtime URL must be built from
  `import.meta.env.BASE_URL` (see `ASSETS` in `src/pieces/assets.ts`) or it 404s on Pages.
- `public/assets` is committed, the pieces included: CI does not run the sculpting tool.
- **The online relay is shared with the first version** (`DEPLOYED` in `src/net/config.ts`).
  `server/` is an unchanged copy; `npm run relay:deploy` from here would replace the relay both
  games use, so deploy from one place and keep the protocol compatible.
- Browser storage keys start with `wcr.`, because both games live on one origin and must not
  read each other's.

## Run and check

```
npm run dev          # Vite on http://localhost:5180 (strict port)
npm test             # vitest, about 10 s: see "Tests"
npm run build        # typecheck (src, tests), then dist/
npm run pieces       # rebuild the six pieces; `scripts/build-pieces.sh king` for one (about 25 s)
npm run relay        # the online relay on http://localhost:8787 (needs `npm --prefix server install`)
```

`?dev` skips the title. The debug API `window.__sw` (`src/debug/api.ts`) is always installed.

### The test browser

The Playwright MCP cannot launch here. Use a separate Chrome for Testing over CDP:

```
"$HOME/Library/Caches/ms-playwright/chromium-1254/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing" \
  --user-data-dir=<scratch>/chrome-profile --remote-debugging-port=9333 --no-first-run --no-default-browser-check \
  --window-size=1600,1000 --disable-backgrounding-occluded-windows --disable-renderer-backgrounding \
  --disable-background-timer-throttling --disable-features=CalculateNativeWinOcclusion --hide-crash-restore-bubble \
  "http://localhost:5180/?dev"
```

- `scripts/browser.mjs`: `goto <url>`, `shot <file> [--w --h]`, `eval "<js>"` (async body, use
  `return`), `click x y`, `key K`, `resize w h`, `console`.
- `scripts/strip.mjs out.png --size WxH --cols N --setup "<js>" --shot "<js>" ...` (or `--frames N
  --dt s`): moments of the game tiled into one picture, stepping the clock by hand. This is how
  everything here was looked at.
- `scripts/rehearse.mjs [--by kqbnrp] [--on qbnrp] [--black] [--all] [--tab]`: every attack against
  every victim by several ways in, in the real page; prints seconds and, for each blow, metres
  between the weapon and the stone. With `--tab` it opens its own tab, so four can run at once
  (`--by kqb`, `--by nrp`, each with and without `--black`): the whole set is 334 fights.
- `scripts/verify.mjs [passes] [speed]`: 30 scripted games; the board must agree with chess.js
  after every move and the renderer's counts must not grow.
- `scripts/mobile.mjs check | quality | shots | capture | webkit`: the game as a phone or tablet.
- `scripts/regress.mjs capture <dir>` / `compare <a> <b>`: stills with every clock stopped.
- **Editing any file under `src/` reloads the page:** never edit while a browser job is running.
- `__sw` highlights: `load(fen)`, `move(uci)`, `begin(uci)` + `manual(true)` + `step(seconds)`,
  `look(px,py,pz, tx,ty,tz, fov)` / `free()`, `at('wk')`, `pose('wk', s => ...)` (try a pose on
  a piece and get back how far its hands fall short), `smash('wn')`, `captureTuning.variant = 0 |
  1 | null`, `lastCapture`, `stone('b', {...})` (edit an army's stone live), `rehearse(cases)`,
  `verify(games, speed)`, `autoVerify({games, speed, level})`, `staleTest()`, `perf(seconds)`,
  `perfMoves([uci])`, `headroom()`, `audioReport()`, `info()`.
- Frame cost: GPU timer queries mislead on this machine (it clocks down under light load); use
  `__sw.headroom()`.

### Tests

`tests/support/hall.ts` opens the game without a browser: the real packed pieces, rigs,
choreography, director, rubble and Rapier; only light, sound, dust and camera are missing.

- `tests/fights/*.test.ts` play **every attack of every piece against every victim** and fail if
  a blow lands more than 22 cm from the stone it is meant for, if a hand is more than 8 cm from
  what it holds, if anything ends off its square, askew or out of its carved pose, or if a fight
  is shorter than 4.5 s or longer than 11 s. Change a sculpt or a fight and these tell you in ten
  seconds what `rehearse.mjs` tells you in minutes.
- `tests/special.test.ts`: quiet moves, the knight's clearance, castling (king and tower never
  touch), en passant, promotions, mates including a smothered one, rubble clearing.
- `tests/pieces.test.ts`: the packed files (parts, triangles, lumps closed and of the right
  volume, size budget). `rig`, `track`, `gaits`: the animation pieces one by one.
- The rest (rules, camera, loop, opponent, online, touch) came with the first version.

## Conventions

- A square is 1.25 m; files along +x; White's back rank at +z; White faces -z (yaw pi).
- Piece space: metres, +y up, the piece faces +z, and **+x is its own left**.
- A turn of the body is `[to its left, bow forwards, tilt to its left]`, radians.
- A place in a scene is a `Spot`: `[metres ahead, metres to the left]` of where the piece began.
- Which way a piece rests on a square is `restYaw` (`game/squares.ts`): knights stand turned
  towards the middle, or from either seat they would be seen from behind.

## How the pieces are made (`sculpt/`)

Each piece is a set of rigid stone parts, each a signed distance field written in C++, modelled
in place at rest. `src/pieces/<name>.cpp` holds one piece; `common.cpp` what the set shares
(turned base, hanging folds, carved face, hands, locks of hair, chains, crosses); `sdf.h` the
primitives. Part tree: `root` (base and skirts) > `torso` > `head`, arms (`lUpper`, `lFore`,
`lHand`, fingers `lNear`, `lFar`, `lThumb`), and weapons; the horse has `neck`, `head`, `jaw`,
`lLeg`, `rLeg`; the tower `eyes` and `crown` (its two upper drums), `gate`, `ram`.

`scripts/build-pieces.sh`:

1. `sculpt build`: samples each part on a sparse grid, meshes it, drops what can never be seen,
   simplifies to three levels (about 42,000 / 17,000 / 5,000 triangles; the pawn less),
   unwraps with xatlas, and bakes from the exact field: normals (with tool marks, dents, hammer
   marks), the shade in the hollows, and masks (metal, iron, polish, wear).
2. `pack.py`: breaks each part along warped cells into closed lumps (manifold3d), 89 to 187 a
   piece, with volumes, hulls and which lump touches which; writes `<name>.wcr` (gzipped,
   delta-coded, 0.9 to 1.5 MB) and the textures, plus half-size ones for touch devices. It also
   measures where the eyes are, for the shader. (`sculpt/raw` keeps step 1's output, so a change
   to the packer alone takes 3 s: run the `uv` line of the script.)

Look at a sculpt before building it: `cd sculpt && ./build.sh && .build/sculpt preview king out.png
--views=front,quarter,side,mid --cell=0.004 --w=480 --h=900`; `--pose=apart` draws the limbs off
to the sides to show what they lay on; `.build/sculpt check king` must say "all closed".

- **Limbs lie in a shallow bed** (`bedded` in `sdf.h`): the body gives way under a resting arm by
  a centimetre, no more, so there is still cloth to see once the arm moves.
- `scaled(k, f)` at the end of a `make...()` sets the final size; heights as built are in
  "Measured". `HEIGHTS` in `src/sequence/figures.ts` (where blows are aimed) goes with them.
- **Judge trim from behind.** What tells the pieces apart from the player's own seat is metal seen
  from above and behind: the horse's mane and neck rings, the bishop's ball, the cut that runs all
  round his mitre and the cross on his back, the queen's open leaves, the king's cross and rim, the
  tower's two rings. The owner asked for these to be bold; do not thin them.
- `tests/pieces.test.ts` catches an open or inside-out lump by its volume.

## In the game

**Drawing** (`src/pieces/kit.ts`, `groupField.ts`, `render/stoneMaterial.ts`). `PieceKit`
unpacks the six files. Every vertex belongs to one rigid stone; its matrix is a row of a small
float texture (`GroupField`), rows being parts for a whole piece and lumps for a broken one. No
skinning, one draw call a piece. `Actor.choose` picks the level of detail by the size in the
picture; shadows and the mirror take the cheap one. `StoneLook` (`IVORY`, `OBSIDIAN`) is all that
differs between the armies. A crack is a sphere in carved space within which veins open
(`Actor.crack`). The baked shade belongs to the carved pose and fades as a piece leaves it. The
ember in the eyes of a woken piece comes from the mask near by and, when a pixel is too coarse
for that, from the position of the eye itself (`uEye`). `trimLeaf` lets part of the metal's colour
show without a reflection: bare gold mirrors the dark hall and looks brown from behind. The horse's
eyes are metal too (`uEyeGilt`).

**Light** (`src/render/lighting.ts`). Two directional lights are there for the figures, the black
army's faces above all; the board and its frame take only a third of them (`FIGURE_LIGHT_ON_BOARD` in
`board.ts`), or its squares drown in a sheen when seen from low down.

**Posing** (`src/pieces/rig.ts`, `src/anim`). `Rig` turns parts on their joints or places them
outright, and solves two-bone arms. `Score` is a performance for one piece, in seconds:

- Tracks for the waist, neck, single joints, lean on the edge of the base, spin, fingers, elbows.
- **Weapons lead.** A tool has goals (`tool(at, aim, face)`), hands hold tools (`hold`, `grip`) or
  go somewhere (`palm`), and arms follow. `bring(name, at, seconds, goal, ease)` starts from
  wherever the thing is.
- When a hand cannot reach, the upper body leans and turns after it (`stretch`); on the bishop's
  staff the hand slides along the shaft (`slip`). `rig.strain` is what is still missing.
- Eases (`track.ts`): `into` for blows (fastest as they land), `out` for what recoils, `heave`
  for weight, `grind` for stone that sticks and jumps, `past` for overshoot.
- `gaits.ts`: `march` (rocked along from edge to edge, never slipping), `slide`, `leap`, `rock`.
  `score.still` is when the last rocking is over; a move must not end before it.

**Scenes** (`src/sequence`). A move is a `Plan` (scene, mover, end) written by `moves.ts` /
`walks.ts`, `capture.ts` / `fight.ts` / `attacks/*`, or `special.ts` (castling; promotion and
checkmate are added to the plan of the move that causes them), and played by `Director`, which
also owns the beat at a killing blow and Space to hurry.

- **Contact effects are not scripted.** `Scene.feel` watches the motion: a base that slides
  grinds, an edge that comes down knocks, a landing slams, a fast weapon whooshes, neighbours
  rock, and a piece squeezing between two others shoulders them aside.
- `Fight` lays the scene out along the line between the squares, so an attack is written once.
  `standFor(reach, height)` puts the bases where the weapon bites; `blow` lands one (and records
  the gap, which the tests read); `stagger`, `disarm` (tears off a weapon, a shield, a limb),
  `choke`, `strain` (cracks), `kill`, `claim` (shoulders through the rubble to the square),
  `shoot` (camera).
- Each piece has two attacks (`ATTACKS` in `capture.ts`); which one plays depends only on the
  position and the move, so both players of an online game see the same fight.
- Cameras: `scene.film(at, angle, frame)` with `wide`, `hero`, `kill`, `after`; `Cinema.twoShot`
  finds a clear view and keeps to one side of the pair.

**Breaking** (`src/fx/shatter.ts`). `drop(actor, {parts, motion, spin, tough})` lets parts go as
one lump that breaks further when it is stopped hard; `shatter(actor, blow)` runs a wave of
release out from a point; `strike` breaks what already lies there. From the first `drop` the
piece is drawn from its broken geometry. Rubble lies 3.6 s, then crumbles; a mated king's stays.

**Warm-up** (`src/core/warmup.ts`). Behind the loading screen one piece of each design is smashed
in physics, then all six are drawn broken from all four angles with every effect on, so the first
fight of a game does not stutter. A new shader variant or effect must be drawn there too.

**Sound** (`src/audio`): all synthesised. The blows are meant to be the loudest thing in the
hall; check `__sw.audioReport()` after changing a level.

**Computer opponent, online play, touch profile:** as in the first version (its notes describe
them in full). Stockfish is GPL v3: keep `public/engine/Copying.txt` and the CREDITS entry.

## Measured

Machine: Apple M5 Max; test browser at 60 Hz, 3200 x 1800 unless noted.

- Heights / base radii, metres: pawn 1.49 / 0.37, rook 1.71 / 0.46, knight 1.95 / 0.46, bishop
  2.24 / 0.38, queen 2.36 / 0.46, king 2.67 / 0.48.
- Seconds a capture takes: king cleave 7.3-8.8, behead 7.9-9.2; queen throat 6.3-7.2, crush
  6.8-7.7; bishop crook 7.7-9.2, whirl 6.7-8.2; knight trample 7.5-8.0, descend 6.0-6.6; rook ram
  5.0-8.0, topple 6.7-9.3; pawn bash 6.1, uppercut 6.0. The beat at the killing blow adds about
  a second. Promotion adds about 5, checkmate about 9.
- Frame cost: 4 full renders fit in one 60 Hz refresh, both at the opening position and in
  mid-fight. First capture after a fresh load: no missed frame, longest CPU frame 4.7 ms (14.7
  before the warm-up covered it). Warm-up 1.26 s, about 1.1 of it compiling shaders.
- Renderer after loading: 91 geometries, 117 textures, 46 programs; unchanged after 120 scripted
  moves and (118 textures) after 167 moves of the engine against itself.
- `rehearse.mjs`: 334 fights, both armies, no blow more than 0.22 m from its stone (before the trim was
  enlarged; the limit is now 0.23, as re-meshing the tower moved its nearest corner by 5 mm).
- Size: `public/assets` is 72 MB; the pieces are 18 of it. A touch device loads the geometry and
  the 6.5 MB in `lite/`.

## Not done, not known

- Checked in Chromium on one Mac, plus emulated phones and tablets. Not tried: Safari and Firefox
  on a desktop, a real phone. (The first version ran at 16-19 frames a second on a real phone.
  The pieces here cost far less: no skinning, and 5,000 triangles each at board distance instead
  of 20,000 to 34,000. That should help, but it has not been measured on one.)
- The sound has been measured, not listened to.
- Two attacks a piece. A third needs only a new function in `attacks/` and a line in `ATTACKS`;
  the tests pick it up by themselves.
