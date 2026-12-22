#pragma once
// What the whole set shares: turned bases, collars, pleats, faces, hands, chains.
#include "engine.h"
#include <memory>

// ------------------------------------------------------------------ the turned base

/** The base every piece stands on: plinth, heavy torus, step and the sweep up into the body. */
struct Base {
  float R;         ///< radius at the floor
  float top;       ///< height at which the sweep ends
  float neck;      ///< radius at that height
  Lathe turned;
  Lathe inlay;
  Base(float R_, float neck_, float top_);
  S operator()(V3 p) const;
};

/** Fine chisel marks: shallow, slightly irregular facets running round or down a surface. */
float chisel(V3 p, float size, uint32_t seed = 0);
/** Worn edges and small dents: subtract from a distance. */
float wear(V3 p);

// ------------------------------------------------------------------ cloth

struct Folds {
  int count = 14;       ///< folds round the full circle
  float depth = 0.02f;  ///< crest to crease, metres
  float wander = 0.35f;  ///< how much the creases drift sideways
  float sharp = 2.2f;   ///< higher: broader crests, tighter creases
  uint32_t seed = 1;
};
/** Crest-to-crease height (0..1) of hanging folds at bearing `a` and height y (0 top, grows downward). */
float hanging(const Folds &f, float a, float y);

// ------------------------------------------------------------------ faces

struct FaceStyle {
  float gaunt = 0.3f;    ///< hollow cheeks
  float brow = 0.6f;     ///< weight and frown of the brow
  float nose = 1.0f;     ///< length and strength of the nose
  float width = 1.0f;
  float jaw = 1.0f;
  float mouth = 0.0f;    ///< corners down (positive) or level
  float age = 0.3f;      ///< furrows
  float lips = 1.0f;
  float open = 0;        ///< mouth open
  float lids = 0.45f;    ///< how far the lids are closed
};
/** A carved face in head units: chin at -0.5, crown at 0.5, facing +z. */
S faceSolid(V3 p, const FaceStyle &s);

// ------------------------------------------------------------------ hands

struct HandStyle {
  float curl[3] = {0.5f, 0.8f, 0.5f};  ///< bend at knuckle, middle and end joint (radians)
  float spread = 0.06f;
  float thumb = 0.5f;   ///< how far the thumb closes over
  float gaunt = 0;      ///< bony knuckles
};
/**
 * A left hand in hand units of metres at scale 1: wrist at the origin, fingers along +y, palm facing +z,
 * thumb on -x. Mirror x for a right hand.
 */
float handSolid(V3 p, const HandStyle &s);

/** The same piece at another size. */
Piece scaled(Piece p, float s);

/** Mirror for right-hand things. */
inline V3 flipX(V3 p) { return {-p.x, p.y, p.z}; }

/** Where a thing modelled about its own origin stands in the piece. */
struct Place {
  M3 r;
  V3 t;
  float s = 1;
  V3 in(V3 p) const { return r.inv(p - t) / s; }
  V3 out(V3 p) const { return r * (p * s) + t; }
  V3 dir(V3 v) const { return r * v; }
};
/** Frame whose +y runs from a to b and whose +z leans towards `front`. */
Place along(V3 a, V3 b, V3 front, float scale = 1);

/** The pieces of a jointed hand. */
enum class HandBit { Palm, Near, Far, Thumb };
float handBit(V3 p, const HandStyle &s, HandBit bit);
/**
 * Adds a hand (palm, two finger rows, thumb) to a piece, hanging from `parent`.
 * `at` places the hand; `left` picks the side; the joints are recorded for the game.
 */
void addHand(Piece &piece, const std::string &parent, const std::string &tag, Place at, bool left, const HandStyle &style, float cuff, std::function<float(V3)> keepOut = nullptr);

// ------------------------------------------------------------------ hair, limbs, ornament

/** Wavy locks hanging in a row: a surface bundle between two x limits, front at +z. */
struct Locks {
  float width = 0.03f;     ///< spacing of the locks
  float wave = 0.012f;     ///< sideways swing
  float length = 14.0f;    ///< radians of wave per metre
  uint32_t seed = 3;
};
/** Height field 0..1 of strands at sideways position u and height y. */
float strands(const Locks &l, float u, float y);

/** Cloth round a limb from a to b: long folds that spiral slowly and gather towards b. */
float sleeve(V3 p, V3 a, V3 b, float ra, float rb, float depth, int count, float twist, uint32_t seed);
/**
 * A forearm in a wide sleeve that opens at the wrist: `droop` is how far the lower edge hangs below the arm,
 * `flare` the radius of the opening. A tight under-sleeve and the wrist come out of the dark inside it.
 */
S bellSleeve(V3 p, V3 elbow, V3 wrist, V3 down, float re, float flare, float droop, float depth, uint32_t seed);
/** A tight sleeve with a flat drape hanging from it, cut like an angel's wing, `droop` deep at the wrist. */
S wingSleeve(V3 p, V3 elbow, V3 wrist, V3 down, float re, float rw, float droop, uint32_t seed);
/** Loose locks laid side by side as real tubes: `spine(i, t, out, radius)` gives the i-th lock's course. */

/** Cross with flared arms, in the xy plane, centred, half-size 1. */
float crossPattee(V2 p, float waist);
