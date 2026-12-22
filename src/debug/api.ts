// window.__sw: a scripting surface for look-dev, verification and performance measurement.
// The game does not depend on it.
import * as THREE from 'three';
import type { PieceSymbol } from 'chess.js';
import type { ChessGame } from '../chess/game';
import type { CameraRig } from '../cinema/cameraRig';
import type { Cinema } from '../cinema/cinema';
import type { FrameLoop } from '../core/loop';
import type { GameController } from '../game/controller';
import type { Director } from '../sequence/director';
import type { Effects } from '../fx/effects';
import type { ShatterSystem } from '../fx/shatter';
import { squareCentre, type Side } from '../game/squares';
import * as scoring from '../anim/score';
import * as tracks from '../anim/track';
import type { Actor } from '../pieces/actor';
import type { Cast } from '../pieces/cast';
import type { PieceKit } from '../pieces/kit';
import { captureTuning, lastCapture } from '../sequence/capture';
import type { LightRig } from '../render/lighting';
import type { Markers } from '../render/markers';
import type { Look, Pipeline } from '../render/pipeline';
import { DEFAULT_LOOK } from '../render/pipeline';
import { applyStoneLook, type StoneLook } from '../render/stoneMaterial';
import { audioReport } from './audioReport';
import type { PerfRecorder } from './perf';
import { LEVELS, type Engine, type Level } from '../ai/engine';
import type { Mode, Opponent } from '../ai/opponent';
import type { Online } from '../net/online';
import type { Profile } from '../core/device';
import type { Mobile } from '../core/mobile';

export interface DebugDeps {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  pipeline: Pipeline;
  lights: LightRig;
  cast: Cast;
  kit: PieceKit;
  loop: FrameLoop;
  rig: CameraRig;
  game: ChessGame;
  controller: GameController;
  markers: Markers;
  perf: PerfRecorder;
  stress: { repeat: number };
  director: Director;
  /** Run one frame of the game by hand. */
  frame: (dt: number, now: number) => void;
  shatter: ShatterSystem;
  fx: Effects;
  cinema: Cinema;
  reflection: { strength: number; enabled: boolean } | null;
  /** How long things took while the loading screen was up. */
  boot: { warmUpMs: number };
  engine: Engine;
  opponent: Opponent;
  online: Online;
  /** What the page decided it is running on (desktop, phone or tablet) and what follows from it. */
  profile: Profile;
  /** The touch profile's own state (its interface, the level it draws at); null on the desktop. */
  mobile: Mobile | null;
}

export function installDebugApi(d: DebugDeps): void {
  const { pipeline, cast, loop, rig, game, controller, perf, stress } = d;
  let look: Look = { ...DEFAULT_LOOK };
  const pick = (code: string, n = 0): Actor => {
    const a = cast.living().filter((x) => x.side + x.type === code)[n];
    if (!a) throw new Error(`no piece ${code}[${n}]`);
    return a;
  };
  const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
  let manualNow = performance.now() / 1000;
  const { opponent, engine } = d;
  /** What is wrong with the board after a move: pieces that disagree with chess.js or stand off their squares. */
  const boardProblems = (where: string): string[] => {
    const problems: string[] = [];
    if (!cast.matches(game.board() as Parameters<Cast['matches']>[0])) problems.push(`${where}: pieces disagree with the position`);
    const stray = cast.living().filter((a) => {
      if (a.jolted) return false;
      const c = squareCentre(a.square);
      return Math.hypot(a.root.position.x - c.x, a.root.position.z - c.z) > 0.01 || Math.abs(a.root.position.y) > 0.01;
    });
    if (stray.length) problems.push(`${where}: ${stray.length} piece(s) off their square`);
    return problems;
  };
  /** Record frame times while `run` plays out in real time, listing slow frames. */
  const recordPerf = async (run: () => Promise<void>, renderWidth?: number, tag?: () => Record<string, unknown>): Promise<Record<string, unknown>> => {
    const before = pipeline.renderSize.width;
    if (renderWidth) pipeline.setRenderPixels(renderWidth);
    await sleep(300);
    perf.start();
    const slow: Record<string, unknown>[] = [];
    const t0 = performance.now();
    const push = perf.push.bind(perf);
    perf.push = (s) => {
      // Frames that took long on the CPU, or arrived late, with where in the move they fell.
      if (s.cpu > 5 || s.interval > (1000 / loop.targetFps) * 1.4) slow.push({ at: +((performance.now() - t0) / 1000).toFixed(2), move: +d.director.time.toFixed(2), interval: +s.interval.toFixed(1), cpu: +s.cpu.toFixed(1), ...tag?.() });
      push(s);
    };
    try {
      await run();
      await sleep(600);
    } finally {
      perf.push = push;
    }
    const report = perf.stop();
    const size = pipeline.renderSize;
    if (renderWidth) pipeline.setRenderPixels(before);
    return { size, displayHz: Math.round(loop.displayHz), ...report, slow };
  };
  /** Resolves after the opponent's next `count` moves have played out, or when a game ends. */
  /** Put back what the test helpers change on the opponent. */
  const restoreOpponent = (): void => {
    opponent.restart = true;
    opponent.custom = null;
    opponent.pauseMs = null;
    opponent.maxPlies = 300;
    opponent.resultHoldMs = 6000;
  };
  const engineMoves = (count: number, stopAtGameEnd = true): Promise<void> =>
    new Promise((resolve) => {
      let n = 0;
      const done = (): void => {
        opponent.onMoved = null;
        opponent.onGameOver = null;
        resolve();
      };
      opponent.onMoved = () => {
        if (++n >= count) done();
      };
      if (stopAtGameEnd) opponent.onGameOver = done;
    });

  const api = {
    ...d,
    THREE,
    /** `captureTuning.variant = 0 | 1` makes every capture use that one of the attacker's attacks; null lets it choose. */
    captureTuning,
    /** Which attack the capture planned last chose, and what it chose from. */
    lastCapture,

    // ---------------------------------------------------------------- game
    fen: () => game.fen(),
    status: () => game.status(),
    /** Load a position. */
    load(fen?: string): string {
      controller.start(fen);
      return game.fen();
    },
    /** Play a move in coordinate notation, e.g. "e2e4" or "a7a8q", and wait for it to finish. */
    async move(uci: string): Promise<string> {
      await controller.move(uci.slice(0, 2), uci.slice(2, 4), (uci[4] as PieceSymbol | undefined) || undefined);
      return game.fen();
    },
    /** Play a list of moves in order. */
    async play(moves: string[]): Promise<string> {
      for (const m of moves) await api.move(m);
      return game.fen();
    },
    /**
     * Play whole games quickly and check after every move that the pieces agree with
     * chess.js. Each game is a list of coordinate moves, optionally starting from a FEN.
     */
    async verify(games: { fen?: string; moves: string[] }[], speed = 25): Promise<unknown> {
      // Scripted moves only: the computer sits out.
      opponent.setMode('pass');
      const before = d.director.baseSpeed;
      d.director.baseSpeed = speed;
      const problems: string[] = [];
      let played = 0;
      try {
        for (const [g, gameSpec] of games.entries()) {
          controller.start(gameSpec.fen);
          for (const m of gameSpec.moves) {
            try {
              await api.move(m);
            } catch (e) {
              problems.push(`game ${g} move ${m}: ${String(e)}`);
              break;
            }
            played++;
            problems.push(...boardProblems(`game ${g} after ${m}`));
          }
        }
      } finally {
        d.director.baseSpeed = before;
      }
      return { games: games.length, moves: played, problems };
    },
    /** Simulate a click on a square. */
    click: (square: string | null) => controller.click(square),
    /** True if every piece is where chess.js says it should be. */
    consistent: () => cast.matches(game.board() as Parameters<Cast['matches']>[0]),

    /**
     * Play captures out without drawing them, and report what their blows touched. Every attack
     * the attacker has for that victim is tried. `gap` is in metres, from the weapon to the
     * stone it was meant to hit.
     */
    async rehearse(cases: { fen: string; uci: string }[]): Promise<Record<string, unknown>[]> {
      const rows: Record<string, unknown>[] = [];
      const { variant } = captureTuning;
      const { slowMotionEnabled } = d.director;
      const repeat = stress.repeat;
      const running = loop.isRunning;
      const problems: string[] = [];
      const { error, warn } = console;
      console.error = (...a) => void problems.push(a.map(String).join(' '));
      console.warn = (...a) => void problems.push(a.map(String).join(' '));
      loop.stop();
      opponent.setMode('pass');
      stress.repeat = 0;
      d.director.slowMotionEnabled = false;
      try {
        for (const { fen, uci } of cases) {
          for (let v = 0, n = 1; v < n; v++) {
            captureTuning.variant = v;
            problems.length = 0;
            controller.start(fen);
            await sleep(0);
            let done = false;
            const end = (): void => void (done = true);
            controller.move(uci.slice(0, 2), uci.slice(2, 4), (uci[4] as PieceSymbol | undefined) || undefined).then(end, end);
            n = lastCapture.choices.length;
            const seconds = d.director.remaining;
            for (let i = 0; !done && i < 60 * 30; i++) {
              api.step(1 / 60);
              await null;
            }
            if (!done) problems.push('never ended');
            rows.push({ uci, fen, attack: lastCapture.attack, seconds: +seconds.toFixed(2), contacts: lastCapture.contacts.map((c) => ({ ...c })), problems: [...problems, ...boardProblems(uci)] });
          }
        }
      } finally {
        console.error = error;
        console.warn = warn;
        captureTuning.variant = variant;
        d.director.slowMotionEnabled = slowMotionEnabled;
        stress.repeat = repeat;
        controller.start();
        if (running) loop.start();
      }
      return rows;
    },

    // ---------------------------------------------------------------- stepping
    /**
     * Take over the clock: the game stops advancing on its own and moves only when `step` is
     * called, so any instant of a sequence can be held and photographed.
     */
    manual(on = true): void {
      if (on) loop.stop();
      else loop.start();
    },
    /** Advance the game by `seconds` in fixed sub-steps and render. */
    step(seconds: number, hz = 60): number {
      const dt = 1 / hz;
      const n = Math.max(1, Math.round(seconds * hz));
      for (let i = 0; i < n; i++) {
        manualNow += dt;
        d.frame(dt, manualNow);
      }
      return manualNow;
    },
    /** Start a move without waiting for it (use with `manual` and `step`). */
    begin(uci: string): void {
      void controller.move(uci.slice(0, 2), uci.slice(2, 4), (uci[4] as PieceSymbol | undefined) || undefined).catch((e) => console.error(e));
    },
    busy: () => controller.isBusy,
    // ---------------------------------------------------------------- camera
    /**
     * Fix the camera at (px,py,pz) looking at (tx,ty,tz), and stop cinematic shots taking it
     * over. Call `free()` to return to the orbit and to normal cinematics.
     */
    look(px: number, py: number, pz: number, tx: number, ty: number, tz: number, fov = 30): void {
      d.cinema.release();
      d.cinema.enabled = false;
      rig.override = { position: new THREE.Vector3(px, py, pz), target: new THREE.Vector3(tx, ty, tz), fov };
      pipeline.focus.set(tx, ty, tz);
    },
    free(): void {
      rig.override = null;
      d.cinema.enabled = true;
      pipeline.setDepthOfField(0);
    },
    /** Frame one piece: `at('wk')` is the white king. Angles are relative to the way it faces. */
    at(code: string, n = 0, distance = 4, azimuth = 0.6, height = 1.5, fov = 26, aim = 1.25): void {
      const s = pick(code, n);
      const p = s.root.position;
      const a = s.heading + azimuth;
      api.look(p.x + Math.sin(a) * distance, height, p.z + Math.cos(a) * distance, p.x, aim, p.z, fov);
    },
    orbit(azimuth: number, elevationDeg: number, distance: number): void {
      rig.override = null;
      d.cinema.enabled = true;
      rig.setOrbit(azimuth, THREE.MathUtils.degToRad(elevationDeg), distance, true);
    },

    // ---------------------------------------------------------------- posing
    scoring,
    tracks,
    /**
     * Write a performance for one piece and hold it at `t` seconds: the posing bench. Returns
     * how far each arm falls short of what it was asked to reach, metres.
     */
    pose(code: string, write: (s: scoring.Score) => void, t = 1, n = 0): { l: number; r: number } {
      const a = pick(code, n);
      const s = new scoring.Score(a);
      a.placeOn(a.square);
      s.stand();
      write(s);
      s.play(t);
      return { l: +a.rig.strain.l.toFixed(3), r: +a.rig.strain.r.toFixed(3) };
    },

    // ---------------------------------------------------------------- look
    /** The ember in every piece's eyes. */
    life(ember: number): void {
      for (const a of cast.living()) a.setLife(ember);
    },
    /** Patch one army's stone look and re-apply it. */
    stone(side: Side, patch: Partial<StoneLook>): StoneLook {
      Object.assign(cast.looks[side], patch);
      for (const a of cast.actors) if (a.side === side) applyStoneLook(a.materials.color, cast.looks[side]);
      return cast.looks[side];
    },
    grade(patch: Partial<Look>): Look {
      look = { ...look, ...patch };
      pipeline.applyLook(look);
      return look;
    },
    dof(bokeh: number, range = 6): void {
      pipeline.setDepthOfField(bokeh, range);
    },
    env(intensity: number, rotationY = 0): void {
      d.scene.environmentIntensity = intensity;
      d.scene.environmentRotation.set(0, rotationY, 0);
    },

    // ---------------------------------------------------------------- fracture
    /** Break a piece with a blow from in front (for testing the shatter on its own). */
    smash(code: string, n = 0, power = 4.5, height = 1.2): void {
      const s = pick(code, n);
      const yaw = s.heading;
      const forward = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw));
      const point = s.root.position.clone().addScaledVector(forward, 0.2);
      point.y = height;
      cast.detach(s);
      d.shatter.shatter(s, { point, direction: forward.clone().negate().setY(-0.25), power });
    },

    // ---------------------------------------------------------------- sound
    /** Render every sound offline, measure it, and draw spectrograms over the page. */
    audioReport,
    hideAudioReport(): void {
      document.getElementById('audio-report')?.remove();
    },

    // ---------------------------------------------------------------- performance
    /** Frame-time statistics over `seconds`; optionally at a forced internal width in pixels. */
    async perf(seconds = 3, renderWidth?: number, fps?: number): Promise<unknown> {
      const before = pipeline.renderSize.width;
      const beforeFps = loop.targetFps;
      const beforeAuto = loop.auto;
      if (renderWidth) pipeline.setRenderPixels(renderWidth);
      if (fps) {
        loop.auto = false;
        loop.targetFps = fps;
      }
      await sleep(400);
      const report = await perf.measure(seconds);
      const size = pipeline.renderSize;
      if (renderWidth) pipeline.setRenderPixels(before);
      loop.targetFps = beforeFps;
      loop.auto = beforeAuto;
      return { size, displayHz: Math.round(loop.displayHz), ...report };
    },
    /**
     * Frame-time statistics while a list of moves plays out in real time: the test for
     * hitches at an impact. Optionally at a forced internal width in pixels.
     */
    async perfMoves(moves: string[], renderWidth?: number): Promise<unknown> {
      return recordPerf(async () => {
        for (const m of moves) await api.move(m);
      }, renderWidth);
    },

    // ---------------------------------------------------------------- online play
    /**
     * `online.create('w')` makes a game (as the CREATE button does); `online.state()` gives the
     * session as it stands, with both links and the sync log; `online.drop()` cuts the socket
     * as a network fault would (it reconnects by itself); `online.leave()`.
     */
    online: {
      controller: d.online,
      create: (side: Side | 'random' = 'w') => d.online.create(side),
      leave: () => d.online.leaveGame(),
      drop: () => d.online.session?.drop(),
      state(): unknown {
        const s = d.online.session;
        if (!s) return null;
        return {
          id: s.link.id,
          side: s.side,
          connection: s.connection,
          canMove: s.canMove,
          view: s.view,
          local: game.historyUci(),
          busy: controller.isBusy,
          inputSides: [...controller.inputSides],
          seat: controller.seat,
          log: s.log.slice(-30),
          links: { mine: location.href, address: location.hash },
        };
      },
    },

    // ---------------------------------------------------------------- computer opponent
    engine,
    opponent,
    /**
     * Choose who plays: `ai('pass')`, `ai('computer', { side: 'w', level: 'hard' })`,
     * `ai('auto', { level: 'easy', movetime: 100, pauseMs: 0, restart: false, maxPlies: 120 })`.
     * `skill` / `movetime` override the level (null clears the override); `paused` for auto-play.
     */
    ai(mode: Mode, opts: { side?: Side; level?: Level; skill?: number | null; movetime?: number | null; pauseMs?: number | null; restart?: boolean; maxPlies?: number; resultHoldMs?: number; paused?: boolean } = {}): unknown {
      if (opts.skill !== undefined || opts.movetime !== undefined) {
        const c = { ...(opponent.custom ?? {}) };
        if (opts.skill !== undefined) c.skill = opts.skill ?? undefined;
        if (opts.movetime !== undefined) c.movetime = opts.movetime ?? undefined;
        opponent.custom = c.skill === undefined && c.movetime === undefined ? null : c;
      }
      if (opts.pauseMs !== undefined) opponent.pauseMs = opts.pauseMs;
      if (opts.restart !== undefined) opponent.restart = opts.restart;
      if (opts.maxPlies !== undefined) opponent.maxPlies = opts.maxPlies;
      if (opts.resultHoldMs !== undefined) opponent.resultHoldMs = opts.resultHoldMs;
      if (opts.side) opponent.setSide(opts.side);
      if (opts.level) opponent.setLevel(opts.level);
      opponent.setMode(mode, opts.paused ?? (mode === opponent.mode ? opponent.paused : false));
      return api.aiState();
    },
    aiState(): unknown {
      const t = [...engine.times].sort((a, b) => a - b);
      const q = (f: number): number => Math.round(t[Math.min(t.length - 1, Math.floor(f * t.length))] ?? 0);
      return {
        mode: opponent.mode,
        humanSide: opponent.humanSide,
        level: opponent.level,
        search: { ...LEVELS[opponent.level], ...(opponent.custom ?? {}) },
        paused: opponent.paused,
        loaded: engine.loaded,
        thinking: opponent.thinking,
        generation: controller.generation,
        plies: game.history().length,
        ...opponent.stats,
        searchMs: t.length ? { n: t.length, min: Math.round(t[0]), median: q(0.5), p90: q(0.9), max: Math.round(t[t.length - 1]) } : null,
      };
    },
    /**
     * Auto-play whole games at speed and check the board after every engine move (as `verify`
     * does). Games start from the opening (or `fen`); each ends at mate, a draw or `maxPlies`.
     */
    async autoVerify(o: { games?: number; speed?: number; level?: Level; movetime?: number; maxPlies?: number; fen?: string } = {}): Promise<unknown> {
      const games = o.games ?? 2;
      const before = d.director.baseSpeed;
      const memBefore = { ...pipeline.renderer.info.memory, programs: pipeline.renderer.info.programs?.length };
      d.director.baseSpeed = o.speed ?? 20;
      const problems: string[] = [];
      const results: { result: string; plies: number; san: string }[] = [];
      let moves = 0;
      const kinds = { captures: 0, castles: 0, enPassant: 0, promotions: 0, checks: 0 };
      const t0 = performance.now();
      opponent.setMode('pass');
      api.ai('auto', { level: o.level ?? 'easy', movetime: o.movetime ?? null, pauseMs: 0, restart: false, maxPlies: o.maxPlies ?? 160, paused: true });
      try {
        for (let g = 0; g < games; g++) {
          opponent.newGame(o.fen);
          const finished = new Promise<string>((resolve) => {
            opponent.onGameOver = resolve;
          });
          opponent.onMoved = (uci) => {
            moves++;
            problems.push(...boardProblems(`game ${g} ply ${game.history().length} after ${uci}`));
          };
          opponent.setPaused(false);
          const result = await finished;
          opponent.onMoved = opponent.onGameOver = null;
          opponent.setPaused(true);
          const verbose = game.history();
          results.push({ result, plies: verbose.length, san: verbose.join(' ') });
          for (const san of verbose) {
            if (san.includes('x')) kinds.captures++;
            if (san.startsWith('O-O')) kinds.castles++;
            if (san.includes('=')) kinds.promotions++;
            if (/[+#]/.test(san)) kinds.checks++;
          }
          await sleep(200);
          problems.push(...boardProblems(`game ${g} end`));
        }
      } finally {
        opponent.onMoved = opponent.onGameOver = null;
        d.director.baseSpeed = before;
        opponent.setMode('pass');
        restoreOpponent();
      }
      const memAfter = { ...pipeline.renderer.info.memory, programs: pipeline.renderer.info.programs?.length };
      return { games, moves, seconds: +((performance.now() - t0) / 1000).toFixed(1), kinds, results, problems, memBefore, memAfter, ai: api.aiState() };
    },
    /**
     * Frame times while the engine plays itself in real time for `plies` moves. Each slow frame
     * says whether a search was running then, separating the engine from the cinematics.
     */
    async perfAuto(plies = 12, o: { level?: Level; movetime?: number; renderWidth?: number; fen?: string } = {}): Promise<unknown> {
      opponent.setMode('pass');
      api.ai('auto', { level: o.level ?? 'medium', movetime: o.movetime ?? null, pauseMs: null, restart: false, paused: true });
      opponent.newGame(o.fen);
      let searchFrames = 0;
      let searchSlow = 0;
      const push = perf.push.bind(perf);
      const out = await recordPerf(
        async () => {
          const wrapped = perf.push;
          perf.push = (s) => {
            if (opponent.thinking) {
              searchFrames++;
              if (s.cpu > 5 || s.interval > (1000 / loop.targetFps) * 1.4) searchSlow++;
            }
            wrapped(s);
          };
          const done = engineMoves(plies);
          opponent.setPaused(false);
          await done;
          opponent.setPaused(true);
        },
        o.renderWidth,
        () => ({ searching: opponent.thinking }),
      );
      perf.push = push;
      opponent.setMode('pass');
      restoreOpponent();
      return { ...out, searchFrames, searchSlow, plies: game.history().length, ai: api.aiState() };
    },
    /**
     * Ask the engine for a move, then change the position while it is thinking (new game, undo,
     * mode switch, side switch) and check that no late reply moved a piece.
     */
    async staleTest(movetime = 1500): Promise<unknown> {
      const out: Record<string, unknown> = {};
      const staleBefore = opponent.stats.stale;
      const sideBefore = opponent.humanSide;
      /** Whether the engine was mid-search at the moment of the disturbance. */
      let thinkingAt = false;
      const watch = async (name: string, setup: () => void, disturb: () => void | Promise<void>, expectFen: () => string): Promise<void> => {
        opponent.setMode('pass');
        setup();
        const appliedBefore = opponent.stats.applied;
        await sleep(300);
        thinkingAt = false;
        await disturb();
        const thinking = thinkingAt;
        const fen = expectFen();
        await sleep(movetime + 800);
        out[name] = { wasThinking: thinking, appliedLate: opponent.stats.applied - appliedBefore, fenUnchanged: game.fen() === fen, busy: controller.isBusy, consistent: api.consistent() };
      };
      // Engine to move as Obsidian after 1.e4; then a new game in pass-and-play.
      await watch(
        'newGame',
        () => {
          controller.start();
          api.ai('computer', { side: 'w', movetime, pauseMs: 0 });
          return;
        },
        async () => {
          await api.move('e2e4');
          await sleep(200);
          thinkingAt = opponent.thinking;
          opponent.setMode('pass');
          opponent.newGame();
        },
        () => game.fen(),
      );
      await watch(
        'undo',
        () => {
          controller.start();
          api.ai('computer', { side: 'w', movetime, pauseMs: 0 });
        },
        async () => {
          await api.move('d2d4');
          await sleep(200);
          thinkingAt = opponent.thinking;
          await opponent.undo();
          opponent.setMode('pass');
        },
        () => game.fen(),
      );
      await watch(
        'modeSwitch',
        () => {
          controller.start();
          api.ai('computer', { side: 'w', movetime, pauseMs: 0 });
        },
        async () => {
          await api.move('c2c4');
          await sleep(200);
          thinkingAt = opponent.thinking;
          opponent.setMode('pass');
        },
        () => game.fen(),
      );
      await watch(
        'sideSwitch',
        () => {
          controller.start();
          api.ai('computer', { side: 'w', movetime, pauseMs: 0 });
        },
        async () => {
          await api.move('g1f3');
          await sleep(200);
          thinkingAt = opponent.thinking;
          // Now the human plays Obsidian: the reply in flight was for the old arrangement.
          opponent.setSide('b');
          opponent.setMode('pass');
        },
        () => game.fen(),
      );
      // Raw wrapper: a request superseded by another resolves null, and the second still answers.
      const first = engine.bestMove('rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1', { skill: 20, movetime });
      await sleep(100);
      const second = engine.bestMove('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', { skill: 20, movetime: 200 });
      const [a, b] = await Promise.all([first, second]);
      out.superseded = { first: a, second: b, secondLegalForWhite: b ? /^[a-h][12]/.test(b) : false };
      out.staleDropped = opponent.stats.stale - staleBefore;
      opponent.setSide(sideBefore);
      restoreOpponent();
      return out;
    },
    /**
     * How many times the whole frame can be rendered per display refresh before frames drop:
     * the honest measure of headroom (timer queries mislead while the GPU is clocked down).
     */
    async headroom(max = 16): Promise<unknown> {
      const results: string[] = [];
      let best = 1;
      const base = 1000 / loop.displayHz;
      for (const n of [1, 2, 3, 4, 6, 8, 12, 16].filter((v) => v <= max)) {
        stress.repeat = n;
        await sleep(300);
        const r = await perf.measure(1.2);
        results.push(`x${n}: interval ${r.interval.median} ms, cpu ${r.cpu.median} ms`);
        if (r.interval.median < base * 1.25) best = n;
        else break;
      }
      stress.repeat = 1;
      return { size: pipeline.renderSize, refreshMs: +base.toFixed(2), rendersPerRefresh: best, approxFrameMs: +(base / best).toFixed(2), results };
    },
    info(): unknown {
      return {
        size: pipeline.renderSize,
        calls: pipeline.renderer.info.render.calls,
        triangles: pipeline.renderer.info.render.triangles,
        displayHz: Math.round(loop.displayHz),
        pieces: cast.living().length,
        turn: game.turn(),
      };
    },
  };
  const w = window as unknown as { __sw: typeof api; __swReady: boolean };
  w.__sw = api;
  w.__swReady = true;
}
