// The pawn: a foot soldier cut down to the bare chess shape. A ball for a head, which is a closed
// great helm with a grim face deep in its slot; a round collar; a cloak falling straight to the base.
// A kite shield covers him in front and a mace hangs at his side.
#include "../common.h"

namespace {

const Base base(0.370f, 0.225f, 0.360f);

const Curve cloakR{{0.320f, 0.280f}, {0.40f, 0.260f}, {0.55f, 0.224f}, {0.75f, 0.190f}, {0.92f, 0.168f}, {1.00f, 0.160f}};

const V3 SHOULDER(0.166f, 0.958f, -0.008f), ELBOW(0.236f, 0.742f, 0.040f), WRIST(0.090f, 0.735f, 0.232f);
const V3 RSHOULDER(-0.166f, 0.958f, -0.008f), RELBOW(-0.248f, 0.735f, 0.010f), RWRIST(-0.262f, 0.690f, 0.172f);
const V3 NECK(0, 1.052f, 0), WAIST(0, 0.700f, 0);

float cloak(V3 p, float grow) { return len(V2(p.x, p.z)) - cloakR(p.y) - grow; }

S skirt(V3 p) {
  S b = base(p);
  if (p.y > 0.80f) return {std::min(b.d, p.y - 0.75f), STONE};
  float a = bearing(p);
  float d = cloak(p, 0);
  if (d > 0.08f) return uni(b, S{d - 0.04f, STONE});
  Folds f; f.count = 18; f.wander = 0.28f; f.sharp = 2.4f; f.seed = 101;
  float t = smooth(0.95f, 0.34f, p.y);
  d += mix(0.010f, 0.030f, t) * (1 - hanging(f, a, p.y)) - 0.006f * t;
  int m = STONE;
  if (p.y < 0.385f) {
    d -= 0.005f * smooth(0.385f, 0.380f, p.y);
    if (std::fabs(p.y - 0.377f) < 0.0055f || std::fabs(p.y - 0.342f) < 0.0055f) m = METAL, d -= 0.002f;
  }
  d = smax(d * 0.70f, 0.322f - p.y + 0.009f * std::sin(a * 9), 0.012f);
  d = smax(d, p.y - 0.755f, 0.02f);
  // Sword belt.
  float y = p.y - 0.690f;
  float belt = std::max(std::fabs(cloak(p, 0.004f)) - 0.013f, std::fabs(y) - 0.024f);
  S out{d, m};
  if (belt < 0.03f) {
    float rim = std::fabs(std::fabs(y) - 0.0195f) < 0.0042f ? 1.0f : 0.0f;
    float u = a / TAU * 22;
    float stud = sat((0.24f - std::sqrt(sq(fract(u) - 0.5f) + sq(y / 0.058f))) / 0.08f);
    out = uni(out, S{(belt - 0.003f * rim - 0.005f * stud) * 0.85f, rim > 0 || stud > 0.2f ? METAL : STONE});
  }
  return uni(b, out);
}

float armShape(V3 p, V3 s, V3 e, V3 w) { return std::min(cone(p, s, e, 0.072f, 0.062f), cone(p, e, w, 0.062f, 0.052f)); }

S torso(V3 p) {
  V3 m(std::fabs(p.x), p.y, p.z);
  float a = bearing(p);
  float d = smax(cloak(p, 0.003f), std::fabs(p.y - 0.86f) - 0.155f, 0.05f);
  d = smin(d, capsule(p, V3(-0.105f, 0.950f, -0.008f), V3(0.105f, 0.950f, -0.008f), 0.074f), 0.05f);
  d = smin(d, cylinder(p - V3(0, 1.02f, 0), 0.105f, 0.06f, 0.02f), 0.04f);
  Folds f; f.count = 18; f.wander = 0.4f; f.sharp = 2.2f; f.seed = 105;
  d += 0.012f * (1 - hanging(f, a, p.y * 1.1f)) * smooth(0.98f, 0.90f, p.y);
  d *= 0.78f;
  float arms = std::min(armShape(p, SHOULDER, ELBOW, WRIST), armShape(p, RSHOULDER, RELBOW, RWRIST)) - 0.004f;
  d = bedded(d, std::max(arms, 0.108f - len(m - SHOULDER)), 0.009f);
  S out{d, STONE};
  // The collar every pawn has: one broad turned disc, dished on top, with a metal edge.
  V3 c = p - V3(0, 1.030f, 0);
  float r = len(V2(c.x, c.z));
  float slope = c.y + 0.16f * (r - 0.12f);
  float disc = smax(std::fabs(slope) - 0.019f, r - 0.252f, 0.022f);
  int mm = POLISH;
  float ca = std::atan2(c.x, c.z);
  if (r > 0.243f) mm = METAL;
  if (r > 0.120f && r < 0.236f && slope > 0) disc += 0.0045f * (1 - pipe(ca / TAU * 24)) * smooth(0.120f, 0.135f, r) * smooth(0.236f, 0.225f, r);
  out = uni(out, S{disc * 0.85f, mm}, 0.004f);
  out = uni(out, S{torus(c - V3(0, 0.026f, 0), 0.128f, 0.0185f), METAL});
  out = uni(out, S{torus(c + V3(0, 0.030f, 0), 0.160f, 0.0140f), POLISH}, 0.006f);
  return out;
}

// ------------------------------------------------------------------ head

const V3 BALL(0, 1.262f, 0.0f);
const float RB = 0.216f;

S head(V3 p) {
  V3 q = p - BALL;
  float r = len(q), ax = std::fabs(q.x);
  float d = r - RB;
  // The faintest keel from front to back, so the light finds an edge on the ball.
  d = std::min(d, smax(r - RB - 0.0075f, ax - 0.0100f, 0.007f));
  int m = POLISH;
  if (ax < 0.0085f && r > RB + 0.001f) m = METAL;
  // Shell with a dark hollow behind the slot.
  float inner = r - (RB - 0.034f);
  // Slot: a level sight across the front and a breath down the middle.
  float bend = q.y - 0.30f * ax * ax;
  float sight = std::max(std::fabs(bend - 0.020f) - 0.0245f, ax - 0.150f);
  float tall = std::max(ax - 0.0230f - 0.13f * std::max(0.0f, -(q.y + 0.03f)), std::max(q.y - 0.02f, -0.172f - q.y));
  float slot = smin(sight, tall, 0.022f);
  float front = -q.z + 0.02f;
  float hole = smax(slot, front, 0.01f);
  // A raised metal frame round the slot.
  float frame = std::max(std::fabs(slot - 0.0100f) - 0.0090f, front);
  if (frame < 0.0f && q.z > 0) d = std::min(d, r - RB - 0.0085f), m = METAL;
  // Nasal: a bar that comes down over the nose.
  float cav = std::max(inner, front - 0.05f);
  d = smax(d, -std::max(hole, -(r - 0.05f)), 0.004f);
  d = std::max(d, -std::max(cav, hole - 0.012f));
  S out{d * 0.9f, m};
  // Breaths: rows of drilled holes on both cheeks.
  if (q.z > 0 && q.y < -0.03f) {
    float u = (ax - 0.082f) / 0.026f, v = (q.y + 0.092f) / 0.026f;
    if (std::fabs(u) < 1.6f && std::fabs(v) < 1.6f) {
      float gx = std::fabs(u - std::round(u)) * 0.026f, gy = std::fabs(v - std::round(v)) * 0.026f;
      out.d = std::max(out.d, -(std::sqrt(gx * gx + gy * gy) - 0.0062f));
    }
  }
  // Band round the ball with rivets.
  float ring = std::max(std::fabs(q.y - 0.076f) - 0.0125f, std::fabs(r - RB) - 0.0065f);
  if (!(ax < 0.012f)) out = uni(out, S{ring, METAL}, 0.002f);
  float an = std::atan2(q.x, q.z), u = an / TAU * 20;
  float ry = std::sqrt(std::max(0.0f, RB * RB - 0.076f * 0.076f));
  float sa = std::round(u) / 20 * TAU;
  out = uni(out, S{sphere(q - V3(std::sin(sa) * (ry + 0.005f), 0.076f, std::cos(sa) * (ry + 0.005f)), 0.0078f), METAL}, 0.002f);
  // Rim where the ball sits on the collar.
  out = uni(out, S{torus(q + V3(0, 0.186f, 0), 0.121f, 0.0145f), METAL});
  // The face inside.
  FaceStyle f;
  f.age = 0.9f, f.gaunt = 0.7f, f.brow = 1.1f, f.mouth = 1.0f, f.nose = 0.85f, f.lids = 0.30f, f.lips = 0.8f;
  const float HS = 0.325f;
  S face = faceSolid((q - V3(0, 0.006f, 0.036f)) / HS, f);
  face.d = std::max(face.d * HS, -(q.z - 0.02f));
  face.d = std::max(face.d, r - (RB - 0.026f));
  out = uni(out, face);
  // Something solid behind the face so the helm is one closed body.
  out.d = std::min(out.d, r - (RB - 0.066f));
  return out;
}

// ------------------------------------------------------------------ arms, shield, mace

S upperArm(V3 p, V3 s, V3 e, uint32_t seed) {
  S out{sleeve(p, s, e, 0.066f, 0.058f, 0.008f, 8, 0.8f, seed), STONE};
  V3 dn = norm(e - s);
  float t = dot(p - s, dn);
  // Two plain plates on the shoulder.
  float cap = smax(sphere(p - s, 0.0830f), t - 0.030f, 0.005f);
  float low = smax(sphere(p - s - dn * 0.022f, 0.0800f), t - 0.066f, 0.005f);
  float in = -sphere(p - s, 0.060f);
  int m = std::fabs(t - 0.0235f) < 0.0055f ? METAL : POLISH;
  out = uni(out, S{std::max(low, in), POLISH});
  out = uni(out, S{std::max(cap - (m == METAL ? 0.0025f : 0.0f), in), m});
  return out;
}

S vambrace(V3 p, V3 e, V3 w, uint32_t seed) {
  V3 dir = norm(w - e);
  float L = len(w - e);
  S out{sleeve(p, e, e + dir * (L * 0.55f), 0.060f, 0.050f, 0.007f, 8, 0.8f, seed), STONE};
  float t = dot(p - e, dir), r = len(p - e - dir * t);
  // A flared iron-bound cuff.
  float R = mix(0.046f, 0.058f, smooth(L * 0.45f, L * 0.98f, t));
  float cuff = std::max(std::fabs(t - L * 0.70f) - L * 0.26f, r - R);
  int m = POLISH;
  if (std::fabs(t - L * 0.90f) < 0.0075f || std::fabs(t - L * 0.49f) < 0.0055f) m = METAL, cuff -= 0.0025f;
  out = uni(out, S{cuff, m}, 0.003f);
  out = uni(out, S{capsule(p, e + dir * (L * 0.6f), w, 0.028f), POLISH});
  // Elbow cop.
  out = uni(out, S{ellipsoid(p - e, V3(0.066f, 0.066f, 0.066f)), POLISH}, 0.004f);
  return out;
}

const V3 SHIELD(0.030f, 0.670f, 0.252f);
const M3 SHIELDR = rotY(rad(4.0f)) * rotX(rad(-7.0f));

S shield(V3 p) {
  V3 q = SHIELDR.inv(p - SHIELD);
  // Outline of a kite: round shoulders, long point.
  float ax = std::fabs(q.x), y = q.y;
  float w = y > 0.10f ? 0.172f * std::sqrt(sat(1 - sq((y - 0.10f) / 0.175f) * 0.96f))
                      : 0.172f * std::pow(sat(1 - (0.10f - y) / 0.475f), 0.62f);
  float o = std::max((ax - w) * 0.80f, std::max(y - 0.274f, -0.372f - y));
  // Curved across and slightly from top to bottom.
  float bow = 0.055f - 1.55f * q.x * q.x - 0.10f * y * y;
  float ridge = 0.010f * (1 - sat(ax / 0.016f));
  float zz = q.z - bow;
  float sheet = std::max(zz - 0.012f - ridge, -zz - 0.014f);
  int m = STONE;
  // Broad metal rim and a boss; between them a carved cross fleury in low relief.
  if (o > -0.022f) sheet -= 0.0060f, m = METAL;
  else if (zz > 0) {
    float arm = std::min(std::max(ax - 0.0135f, std::fabs(y - 0.06f) - 0.150f), std::max(std::fabs(y - 0.075f) - 0.0135f, ax - 0.098f));
    float tips = std::min(len(V2(ax - 0.100f, y - 0.075f)) - 0.023f, std::min(len(V2(q.x, y - 0.212f)) - 0.023f, len(V2(q.x, y + 0.100f)) - 0.023f));
    float cr = std::min(arm, tips);
    if (cr < 0) m = METAL;
    sheet -= 0.0055f * smooth(0.002f, -0.001f, cr);
    // Pecked ground.
    if (cr > 0) sheet += 0.0022f * sat(1 - 3.0f * worley3(q * 62.0f, 7).x);
  }
  S out{smax(sheet, o, 0.006f) * 0.8f, m};
  V3 b = q - V3(0, 0.075f, 0.068f);
  out = uni(out, S{ellipsoid(b, V3(0.046f, 0.046f, 0.030f)), METAL}, 0.004f);
  out = uni(out, S{ellipsoid(b - V3(0, 0, 0.028f), V3(0.014f, 0.014f, 0.016f)), METAL}, 0.004f);
  // Rivets round the rim.
  return out;
}

const V3 GRIP(-0.262f, 0.662f, 0.236f);
const M3 MACE = rotX(rad(4.0f));

S mace(V3 p) {
  V3 q = MACE.inv(p - GRIP);  // head along -y
  float y = -q.y;
  float r = len(V2(q.x, q.z)), an = std::atan2(q.x, q.z);
  float shaft = cylinder(q + V3(0, 0.115f, 0), 0.0170f, 0.235f, 0.004f);
  if (y < 0.055f && y > -0.075f) shaft += 0.0018f * (1 - pipe(q.y / 0.014f + an / TAU));
  S out{shaft * 0.9f, IRON};
  for (float yy : {-0.078f, 0.060f, 0.200f}) out = uni(out, S{torus(q + V3(0, yy, 0), 0.0175f, 0.0065f), METAL});
  out = uni(out, S{sphere(q - V3(0, 0.128f, 0), 0.0275f), METAL}, 0.004f);
  // Head: eight flanges, each a pointed leaf, on a heavy core.
  V3 h = q + V3(0, 0.300f, 0);
  float core = ellipsoid(h, V3(0.036f, 0.070f, 0.036f));
  float u = std::fabs(fract(an / TAU * 8 + 0.5f) - 0.5f) / 8 * TAU;
  float across = r * std::sin(u);
  float hy = std::fabs(h.y);
  float reach = 0.083f - 0.30f * hy - 4.2f * hy * hy;
  float fl = std::max(across - mix(0.0115f, 0.0045f, sat(r / 0.085f)), std::max((r - reach) * 0.75f, hy - 0.078f));
  out = uni(out, S{core, IRON});
  out = uni(out, S{fl * 0.9f, IRON}, 0.005f);
  out = uni(out, S{cone(h, V3(0, -0.060f, 0), V3(0, -0.112f, 0), 0.020f, 0.004f), IRON}, 0.006f);
  return out;
}

}  // namespace

Piece makePawn() {
  Piece k;
  k.name = "pawn";
  k.height = 1.49f;
  k.radius = 0.37f;
  k.face = {0, 1.25f, 0.05f};
  k.faceSize = 0.62f;
  Part root{"root", "", {0, 0, 0}, {-0.38f, 0, -0.38f}, {0.38f, 0.78f, 0.38f}, skirt};
  Part tor{"torso", "root", WAIST, {-0.27f, 0.66f, -0.27f}, {0.27f, 1.11f, 0.27f}, torso};
  Part hd{"head", "torso", NECK, {-0.24f, 1.03f, -0.24f}, {0.24f, 1.50f, 0.25f}, head};
  hd.detail = 1.7f, hd.tris = 1.7f;
  k.parts = {root, tor, hd};
  auto box3 = [](Part &p, V3 a, V3 b, float r) {
    p.lo = {std::min(a.x, b.x) - r, std::min(a.y, b.y) - r, std::min(a.z, b.z) - r};
    p.hi = {std::max(a.x, b.x) + r, std::max(a.y, b.y) + r, std::max(a.z, b.z) + r};
  };
  Part ua{"lUpper", "torso", SHOULDER, {}, {}, [](V3 p) { return upperArm(p, SHOULDER, ELBOW, 111); }};
  Part ub{"rUpper", "torso", RSHOULDER, {}, {}, [](V3 p) { return upperArm(p, RSHOULDER, RELBOW, 112); }};
  Part fa{"lFore", "lUpper", ELBOW, {}, {}, [](V3 p) { return vambrace(p, ELBOW, WRIST, 113); }};
  Part fb{"rFore", "rUpper", RELBOW, {}, {}, [](V3 p) { return vambrace(p, RELBOW, RWRIST, 114); }};
  box3(ua, SHOULDER, ELBOW, 0.095f), box3(ub, RSHOULDER, RELBOW, 0.095f);
  box3(fa, ELBOW, WRIST, 0.075f), box3(fb, RELBOW, RWRIST, 0.075f);
  k.parts.insert(k.parts.end(), {ua, fa, ub, fb});
  HandStyle g;
  g.curl[0] = 1.05f, g.curl[1] = 1.45f, g.curl[2] = 0.80f, g.thumb = 0.95f, g.gaunt = 0.1f, g.spread = 0.0f;
  Place rh = along(RWRIST, RWRIST + V3(0.02f, -0.35f, 1), V3(1, 0.0f, 0.0f), 1.02f);
  rh.t = GRIP - rh.dir(V3(0, 0.083f, 0.0f) * 1.02f) - V3(0.026f, 0, 0);
  addHand(k, "rFore", "r", rh, false, g, 0);
  Part mc{"mace", "torso", GRIP, {GRIP.x - 0.10f, 0.22f, GRIP.z - 0.13f}, {GRIP.x + 0.10f, 0.83f, GRIP.z + 0.13f}, mace};
  mc.tris = 1.4f;
  Part sh{"shield", "torso", SHIELD - V3(0, 0, 0.03f), {-0.17f, 0.27f, 0.11f}, {0.23f, 0.97f, 0.39f}, shield};
  sh.tris = 1.2f, sh.detail = 1.2f;
  k.parts.push_back(mc);
  k.parts.push_back(sh);
  k.marks["lShoulder"] = SHOULDER, k.marks["lElbow"] = ELBOW, k.marks["lWrist"] = WRIST;
  k.marks["rShoulder"] = RSHOULDER, k.marks["rElbow"] = RELBOW;
  k.marks["neck"] = NECK, k.marks["waist"] = WAIST;
  k.marks["maceGrip"] = GRIP, k.marks["maceHead"] = MACE * V3(0, -0.300f, 0) + GRIP;
  k.marks["shield"] = SHIELD;
  k.marks["eyes"] = BALL + V3(0, 0.02f, 0.13f);
  return k;
}
