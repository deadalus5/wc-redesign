# Credits

The six pieces, their textures, their movements and every sound are original work made for this
game; the code that makes them is in `sculpt/`, `src/anim`, `src/sequence` and `src/audio`.

## Textures and light (CC0)

The board and the hall use assets released under CC0 1.0 (public domain dedication). No
attribution is required; the creators are credited here with thanks.

| Asset | Creator | Source |
|---|---|---|
| `Marble006`, `Marble009`, `Marble014` (board and frame) | ambientCG | https://ambientcg.com |
| `medieval_blocks_05`, `monastery_stone_floor` (hall) | Poly Haven | https://polyhaven.com |
| `sepulchral_chapel_basement` (environment light) | Poly Haven | https://polyhaven.com |

## Libraries

In the game: three.js (MIT), postprocessing (Zlib), n8ao (ISC), Rapier (Apache 2.0), chess.js
(BSD 2-Clause), and the typeface Cinzel (SIL Open Font License 1.1).

In the sculpting tool, vendored under `sculpt/third_party` with their licences: xatlas by
Jonathan Young (MIT), meshoptimizer by Arseny Kapoulkine (MIT), stb_image_write by Sean Barrett
(public domain or MIT). Its packing script uses numpy, Pillow and manifold3d, which are not
included here.

## Chess engine (GPL)

The computer opponent is **Stockfish.js 19.0.1**, the "lite single-threaded" build, vendored
unmodified in `public/engine/` (`stockfish-19-lite-single.js` and `.wasm`). It is licensed under
the **GNU General Public License v3**; the licence text is `public/engine/Copying.txt`, served
beside the engine. It runs as a separate program in a Web Worker and talks to the game only
through the UCI protocol.

- Stockfish.js by Nathan Rugg / Chess.com: https://github.com/nmrugg/stockfish.js (source,
  build scripts), npm package `stockfish@19.0.1`
- Stockfish by T. Romstad, M. Costalba, J. Kiiski, G. Linscott and the Stockfish contributors:
  https://github.com/official-stockfish/Stockfish
- Lite network by Chris Bao (sscg13)
