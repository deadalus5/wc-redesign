# WC Redesign

Wizards Chess, with every piece carved anew. The board, the hall and the rules are those of the
[first version](https://github.com/deadalus5/wizards-chess); the pieces, the way they move and
the way they destroy each other are new from the ground up.

**Play it:** https://deadalus5.github.io/wc-redesign/

![The two armies at the start of a game](docs/armies.jpg)

The idea: a chess piece that comes to life should still be a chess piece. So these are not
people with chess tops on their heads. Each one is a monolithic stone statue on a turned chess
base, with the outline a chess player knows, and it stays that way when it wakes: no legs, no
walking, only great weights that rock, grind, slide and fall.

## The pieces

![Pawn, rook, knight, bishop, queen and king](docs/lineup.jpg)

| Piece | What it is | How it moves | How it kills |
|---|---|---|---|
| Pawn | A ball-headed helm on a broad collar, with shield and mace | Rocked along from edge to edge of its base, as anyone moves a heavy statue | Shoulders it off balance with the shield and brings the mace down; or hits it low, and as it tips forward, up into its face |
| Rook | A tower with battlements, and a portcullis with a ram behind it | Breaks loose of the floor in jerks, runs, and stops dead | The gate goes up and the ram comes out, once to stop it, once to go through it; or it rears its whole height back and falls on it |
| Knight | A horse's head and breast rising from the base, forelegs free | One leap, over whatever stands in between | Rears and beats it to pieces with its feet; or leaves the board altogether and comes down on top of it |
| Bishop | A tall cleft mitre over a robe of stone, with an iron crook | Turns down its diagonal and glides | Hooks it round the neck, hauls until it breaks in two and puts the spike through what lies there; or turns full circle and lets the crook come round |
| Queen | A points-and-pearls crown over a flared gown | Sweeps away at speed and is still at once | Takes it by the throat, lifts it off the board and drives it down into the floor; or spins it round with the back of her hand and breaks it with both fists |
| King | The tallest, under the cross, both hands on his sword | One heavy heave after another | Hacks an arm off, then cleaves it from the crown down; or takes its head off and pushes over what is left |

![A king has just cleaved a rook from the battlements down](docs/fight.jpg)

The fights run five to nine seconds. Stone chips where a blow lands, cracks run from the place,
weapons and arms are torn off, and what is left goes to pieces as real rigid bodies. A pawn that
crosses the board cracks open and something greater rises through the floor. A mated king lets
go of his sword, cracks from the floor up, and goes over like any other king.

## Play

- Click a piece, then one of the glowing squares. Drag to orbit, scroll to zoom.
- Hold **Space** to hurry a move along.
- **Opponent**, top left: two people at one screen, against the computer (Stockfish, four
  levels), the computer against itself, or **online** against someone on another computer: no
  accounts, just two links, one to send and one to keep.
- **Options**, below it: sound, cinematic captures (off keeps your own camera and skips the slow
  motion), follow the side to move, flip the view.
- On a phone or tablet the page switches itself to touch: tap a piece, tap a square; drag to
  turn, pinch to zoom; HURRY does what Space does.

It needs a browser with WebGL 2. It has been checked in Chromium, on a desktop and emulating
phones and tablets.

## Run it

```
npm install
npm run dev      # then open http://localhost:5180
npm test         # rules, rigs, and every fight played out headlessly with real physics
npm run build    # production build in dist/
```

Every push to `main` is tested, built and published to GitHub Pages by
`.github/workflows/deploy.yml`. Online play uses the relay of the first version (`server/`).

## How the pieces are made

There are no downloaded models or motion-capture clips. Each piece is written as a mathematical
solid (a signed distance field) in C++ under `sculpt/`: faces, fingers, folds of cloth, locks of
hair, gadroons and gilding are all formulas. `npm run pieces` turns that into meshes at three
levels of detail, unwraps them, bakes the fine carving and the shade in the hollows into
textures, breaks each piece into 90 to 190 closed lumps of stone for the physics, and packs the
result into about 1.4 MB of geometry a piece.

In the game every part is a rigid stone. A performance says where a weapon or a hand goes; arms
follow by inverse kinematics and the body leans after them. Dust, grinding, knocks and the
shudder of the pieces standing near are not scripted: they come out of the motion itself.

Rules are chess.js, rendering is three.js, rubble is Rapier, and every sound is synthesised in
the browser. Credits and licences are in `CREDITS.md`; notes for working on the code are in
`DEVNOTES.md`.
