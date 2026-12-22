// The king: the tallest figure on the board. A crowned, bearded judge in a long mantle, both hands
// on the pommel of a greatsword that stands point down in front of him.
#include "../common.h"

namespace {

const Base base(0.500f, 0.300f, 0.400f);

const float BELT = 1.215f;
const Curve robeR{{0.330f, 0.360f}, {0.42f, 0.341f}, {0.62f, 0.302f}, {0.90f, 0.266f}, {1.10f, 0.243f}, {1.25f, 0.230f}};
const Curve robeZ{{0.33f, 1.0f}, {0.70f, 0.96f}, {1.05f, 0.89f}, {1.25f, 0.84f}};

const V3 SHOULDER(0.252f, 1.690f, -0.014f), ELBOW(0.325f, 1.335f, 0.022f), WRIST(0.088f, 1.492f, 0.246f);
const V3 NECK(0, 1.840f, -0.012f), WAIST(0, 1.222f, 0);

/** Radius and squash of the robe turned into a distance. */
float robe(V3 p, float grow) {
  float r = robeR(p.y) + grow, ez = robeZ(p.y);
  V2 q(p.x, p.z / ez);
  return (len(q) - r) * ez;
}

float lozenges(float u, float v) {
  // A chain of diamonds with a boss in each: returns a height 0..1.
  float a = std::fabs(fract(u) - 0.5f) * 2, b = std::fabs(v);
  float frame = 1 - sat(std::fabs(a + b - 0.86f) / 0.16f);
  float boss = sat((0.34f - std::sqrt(a * a + b * b)) / 0.10f);
  return std::max(frame, boss);
}

S skirt(V3 p) {
  S b = base(p);
  if (p.y > 1.36f) return {std::min(b.d, p.y - 1.29f), STONE};
  float a = bearing(p), ay = std::fabs(p.x);
  float d = robe(p, 0);
  if (d > 0.09f) return uni(b, S{d - 0.045f, STONE});
  // Long pipes, closer and shallower towards the belt.
  Folds f; f.count = 26; f.wander = 0.45f; f.sharp = 2.6f; f.seed = 4;
  float t = smooth(1.22f, 0.36f, p.y);
  float band = p.z > 0 ? smooth(0.062f, 0.075f, ay) : 1;  // the flat orphrey down the front
  float depth = mix(0.010f, 0.030f, t) * band;
  d += depth * (1 - hanging(f, a, p.y)) - 0.006f * t;
  int m = STONE;
  // Orphrey: a raised strip with a chain of lozenges between metal lines.
  if (p.z > 0 && ay < 0.066f) {
    float g = lozenges((p.y - 0.36f) / 0.098f, p.x / 0.047f);
    d -= 0.004f + 0.006f * g * smooth(0.052f, 0.046f, ay);
    if (ay > 0.050f && ay < 0.060f) { d -= 0.004f; m = METAL; }
  }
  // Hem: a border that follows the folds.
  if (p.y < 0.425f) {
    d -= 0.007f * smooth(0.425f, 0.420f, p.y);
    float u = a / TAU * 44;
    float dots = sat((0.36f - std::sqrt(sq((fract(u) - 0.5f)) + sq((p.y - 0.385f) / 0.052f))) / 0.08f);
    d -= 0.005f * dots;
    if (std::fabs(p.y - 0.415f) < 0.0055f || std::fabs(p.y - 0.352f) < 0.0055f) { m = METAL; d -= 0.002f; }
  }
  d = smax(d * 0.72f, 0.334f - p.y + 0.010f * std::sin(a * 9), 0.012f);
  d = smax(d, p.y - 1.29f, 0.02f);
  // Belt.
  const float by = p.y - BELT;
  float belt = std::max(std::fabs(robe(p, 0.006f)) - 0.016f, std::fabs(by) - 0.030f);
  S out{d, m};
  if (belt < 0.03f) {
    float u = a / TAU * 34;
    float stud = sat((0.30f - std::sqrt(sq(fract(u) - 0.5f) + sq(by / 0.052f))) / 0.08f);
    float rim = std::fabs(std::fabs(by) - 0.025f) < 0.0045f ? 1.0f : 0.0f;
    out = uni(out, S{(belt - 0.005f * stud - 0.003f * rim) * 0.85f, rim > 0 || stud > 0.2f ? METAL : STONE});
  }
  return uni(b, out);
}

const Curve mantleR{{0.33f, 0.424f}, {0.50f, 0.400f}, {0.80f, 0.368f}, {1.10f, 0.342f}, {1.45f, 0.322f}, {1.66f, 0.300f}, {1.77f, 0.252f}, {1.83f, 0.190f}};
const Curve mantleZ{{0.33f, 1.0f}, {0.80f, 0.98f}, {1.15f, 0.92f}, {1.55f, 0.84f}, {1.83f, 0.88f}};
const Curve mantleOpen{{0.33f, 48.0f}, {0.66f, 60.0f}, {1.00f, 78.0f}, {1.20f, 97.0f}, {1.45f, 107.0f}, {1.78f, 104.0f}};

S mantle(V3 p) {
  float r = mantleR(p.y), ez = mantleZ(p.y);
  V2 q(p.x, p.z / ez);
  float a = bearing(p), aa = std::fabs(a);
  float shell = (len(q) - r) * ez;
  if (std::fabs(shell) > 0.12f) return {std::fabs(shell) - 0.07f, STONE};
  float open = rad(mantleOpen(p.y));
  float edge = (open - aa) * r;  // positive inside the opening
  Folds f; f.count = 17; f.wander = 0.55f; f.sharp = 2.0f; f.seed = 9;
  float low = smooth(1.70f, 0.45f, p.y);
  float g = hanging(f, a, p.y);
  float away = smooth(0.0f, 0.10f, -edge);
  float push = mix(0.010f, 0.036f, low) * (1 - g) * away;
  // Swags under the collar at the back: curved folds hanging between the shoulders.
  float back = smooth(1.9f, 2.5f, aa) * smooth(1.22f, 1.36f, p.y);
  if (back > 0) {
    float x = p.x / 0.30f;
    float v = (p.y - 0.20f * x * x) / 0.085f;
    push = mix(push, 0.022f * (1 - pipe(v)), back);
  }
  float outer = shell + push;
  float th = 0.030f;
  float d = smax(outer - 0.004f, -(shell + push * 0.5f + th), 0.010f);
  int m = STONE;
  // The metal border down the opening.
  if (edge > -0.040f) {
    d -= 0.005f * smooth(-0.040f, -0.036f, edge);
    float v = p.y / 0.052f;
    float leaf = sat((0.42f - std::fabs(fract(v) - 0.5f) - 0.6f * std::fabs(edge + 0.021f) / 0.018f) / 0.12f);
    d -= 0.004f * leaf;
    if (edge > -0.009f || std::fabs(edge + 0.035f) < 0.004f) m = METAL;
  }
  d = smax(d * 0.74f, edge, 0.014f);
  d = smax(d, 0.340f - p.y + 0.012f * std::sin(a * 7 + 1), 0.014f);
  d = smax(d, p.y - 1.800f, 0.02f);
  return {d, m};
}

float armShape(V3 p) {  // the whole left arm, for the hollow it leaves in the body
  float d = cone(p, SHOULDER, ELBOW, 0.100f, 0.086f);
  return std::min(d, cone(p, ELBOW, WRIST, 0.090f, 0.095f));
}

S torso(V3 p) {
  V3 m(std::fabs(p.x), p.y, p.z);
  S out{1e9f, STONE};
  if (p.y > 1.06f) {
    // Chest and yoke.
    float waist = std::max(robe(p, 0.004f), std::fabs(p.y - 1.27f) - 0.13f);
    float d = smin(waist, ellipsoid(p - V3(0, 1.50f, 0.0f), V3(0.252f, 0.33f, 0.200f)), 0.10f);
    d = smin(d, capsule(p, V3(-0.190f, 1.705f, -0.014f), V3(0.190f, 1.705f, -0.014f), 0.090f), 0.09f);
    d = smin(d, cylinder(p - V3(0, 1.80f, -0.010f), 0.118f, 0.10f, 0.02f), 0.06f);
    // Cloth gathered under the belt.
    float a = bearing(p);
    Folds f; f.count = 22; f.wander = 0.5f; f.sharp = 2.2f; f.seed = 13;
    float cloth = smooth(1.76f, 1.56f, p.y);
    d += 0.016f * cloth * (1 - hanging(f, a, p.y * 1.2f));
    d *= 0.78f;
    float arm = armShape(m) - 0.004f;
    d = bedded(d, std::max(arm, 0.150f - len(m - SHOULDER)), 0.012f);
    out = {d, STONE};
    // The turned collar: a wide beaded disc and a metal ring, as on any chess king.
    V3 c = p - V3(0, 1.806f, -0.010f);
    float ca = std::atan2(c.x, c.z);
    float disc = torusE(c, V2(0.226f, 0.204f), 0.027f);
    float u = 2 * fract(ca / TAU * 36) - 1;
    disc += 0.010f * (1 - std::sqrt(std::max(0.0f, 1 - u * u * 0.94f)));
    disc = smin(disc, std::max(std::fabs(c.y) - 0.012f, len(V2(c.x, c.z * 1.1f)) - 0.215f), 0.010f);
    out = uni(out, S{disc * 0.85f, POLISH}, 0.008f);
    out = uni(out, S{torusE(c - V3(0, 0.036f, 0), V2(0.180f, 0.166f), 0.019f), METAL});
    out = uni(out, S{torusE(c + V3(0, 0.030f, 0), V2(0.206f, 0.186f), 0.012f), METAL});
  }
  return uni(out, mantle(p));
}

// ------------------------------------------------------------------ head

const V3 HEAD(0, 2.092f, 0.020f), OLDNECK(0, 1.905f, -0.012f);
const float HS = 0.355f, GROW = 1.12f;
V3 toHead(V3 p) { return (p - NECK) / GROW + OLDNECK; }
V3 fromHead(V3 p) { return (p - OLDNECK) * GROW + NECK; }

const Curve beardW{{1.620f, 0.024f}, {1.66f, 0.052f}, {1.74f, 0.086f}, {1.84f, 0.112f}, {1.93f, 0.118f}, {2.00f, 0.108f}};
const Curve beardF{{1.620f, 0.268f}, {1.72f, 0.268f}, {1.80f, 0.262f}, {1.87f, 0.246f}, {1.92f, 0.214f}, {1.97f, 0.168f}, {2.02f, 0.132f}};

float beard(V3 p) {
  float w = beardW(p.y), z1 = beardF(p.y);
  float t = 0.040f + 0.040f * smooth(1.76f, 1.97f, p.y);
  float qx = p.x / w, qz = (p.z - (z1 - t)) / t;
  float d = (std::sqrt(qx * qx + qz * qz) - 1) * std::min(w, t);
  if (d > 0.06f) return d - 0.025f;
  // Heavy locks that fan out from the chin and swing as they fall.
  float u = qx * 0.112f;
  float swing = 0.010f * std::sin(p.y * 24 + 7 * u) + 0.005f * std::sin(p.y * 47 + 31 * u);
  float v = (u + swing) / 0.030f;
  float x = 2 * fract(v) - 1;
  int id = (int)std::floor(v);
  float crest = std::sqrt(std::max(0.0f, 1 - 0.96f * x * x));
  float fine = 0.5f + 0.5f * std::cos(TAU * (fract(v) * 3.0f + 0.13f));
  d += 0.015f * (1 - crest) + 0.0028f * (1 - fine) * crest;
  // Each lock ends in its own point.
  float tip = 1.632f + 0.030f * hash1(id, 4, 2, 9) + 0.22f * std::fabs(u) + 0.022f * x * x;
  d = std::max(d, std::max(tip - p.y, p.y - 2.03f));
  return d * 0.62f;
}

float hair(V3 p) {
  float y = p.y;
  float w = mix(0.186f, 0.138f, smooth(1.90f, 2.16f, y));
  V3 c(p.x, 0, p.z + 0.022f);
  float ez = 0.94f;
  float d = (len(V2(c.x, c.z / ez)) - w) * ez;
  d = smax(d, 1.888f - y + 0.03f * std::sin(p.x * 60) * 0.2f, 0.02f);
  d = std::max(d, y - 2.24f);
  if (d > 0.06f) return d - 0.02f;
  float a = std::atan2(p.x, p.z);
  Locks k; k.width = 0.034f; k.wave = 0.013f; k.length = 22; k.seed = 8;
  float h = strands(k, a * 0.165f, y);
  d += 0.017f * (1 - h);
  // Leave the face and the front of the neck free.
  float front = std::max(std::fabs(p.x) - 0.108f, 0.012f - p.z);
  d = smax(d, -front, 0.012f);
  return d * 0.65f;
}

S crown(V3 p) {
  // Brow band, flaring wall with eight ribs, domed cap, orb and cross.
  V3 c = p - V3(0, 0, 0.006f);
  float y = c.y;
  float a = std::atan2(c.x, c.z);
  float k = smooth(2.165f, 2.30f, y);
  float rx = mix(0.136f, 0.150f, k) + 0.050f * sq(sat((y - 2.20f) / 0.22f));
  float rz = mix(0.162f, 0.160f, k) + 0.040f * sq(sat((y - 2.20f) / 0.22f));
  float l = std::sqrt(sq(c.x / rx) + sq(c.z / rz));
  float wall = (l - 1) * std::min(rx, rz);
  float d = smax(smax(wall, y - 2.420f, 0.012f), 2.168f - y, 0.008f);
  int m = POLISH;
  // Panels sunk between the ribs.
  float u = a / TAU * 8;
  float v = std::fabs(fract(u) - 0.5f) * 2;  // 0 mid panel, 1 on a rib
  float panel = smooth(0.80f, 0.74f, v) * smooth(2.238f, 2.250f, y) * smooth(2.392f, 2.380f, y);
  // Each panel is a pointed arch.
  float arch = 2.392f - 0.075f * sq(v / 0.8f);
  panel *= smooth(arch, arch - 0.012f, y);
  d += 0.014f * panel;
  if (y > 2.232f && y < 2.41f && v > 0.84f) { d -= 0.004f; m = METAL; }
  // Band with set stones.
  if (y < 2.232f) {
    d -= 0.006f;
    float w = a / TAU * 16;
    float gem = sat((0.33f - std::sqrt(sq(fract(w) - 0.5f) + sq((y - 2.2f) / 0.056f))) / 0.10f);
    d -= 0.009f * gem;
    if (gem < 0.3f) m = METAL;
  }
  // Rolled rim.
  float rim = torusE(c - V3(0, 2.415f, 0), V2(0.201f, 0.201f), 0.0225f);
  S out{d * 0.8f, m};
  out = uni(out, S{rim, METAL});
  // Points round the rim: low buds between the ribs.
  float bud = 1e9f;
  float s = std::round(u - 0.5f) + 0.5f;
  for (int i = -1; i <= 1; i++) {
    float an = (s + i) / 8 * TAU;
    V3 q = c - V3(std::sin(an) * 0.201f, 2.438f, std::cos(an) * 0.201f);
    bud = std::min(bud, ellipsoid(q, V3(0.017f, 0.026f, 0.017f)));
  }
  out = uni(out, S{bud, POLISH}, 0.006f);
  // Cap.
  float cap = ellipsoid(c - V3(0, 2.405f, 0), V3(0.180f, 0.082f, 0.180f));
  cap += 0.007f * (1 - pipe(u * 2));
  out = uni(out, S{std::max(cap * 0.85f, 2.39f - y), POLISH});
  // Orb and cross.
  out = uni(out, S{sphere(c - V3(0, 2.500f, 0), 0.036f), METAL}, 0.008f);
  V3 q = c - V3(0, 2.636f, 0);
  const float K = 0.114f;
  float x2 = crossPattee(V2(q.x / K, q.y / K), 0.13f) * K;
  float cr = extrude(x2, q.z, 0.0290f, 0.006f);
  float inner = crossPattee(V2(q.x / (K * 0.80f), q.y / (K * 0.80f)), 0.06f) * K;
  if (std::fabs(q.z) > 0.012f) cr += 0.004f * smooth(0.004f, -0.002f, inner);
  out = uni(out, S{cr * 0.9f, METAL});
  out = uni(out, S{sphere(V3(q.x, q.y, std::fabs(q.z) - 0.026f), 0.019f), METAL}, 0.004f);
  return out;
}

S head(V3 p) {
  FaceStyle f;
  f.age = 1.0f, f.gaunt = 0.75f, f.brow = 1.0f, f.mouth = 0.8f, f.nose = 1.0f, f.width = 1.02f, f.lids = 0.55f, f.lips = 0.75f;
  S s = faceSolid((p - HEAD) / HS, f);
  s.d *= HS;
  // Neck.
  s.d = smin(s.d, cylinder(p - V3(0, 1.93f, -0.005f), 0.085f, 0.075f, 0.01f), 0.02f);
  // Beard on the jaw, long beard, moustache.
  V3 m(std::fabs(p.x), p.y, p.z);
  float jaw = ellipsoid(p - V3(0, 1.966f, 0.050f), V3(0.114f, 0.088f, 0.106f));
  Locks k; k.width = 0.024f; k.wave = 0.006f; k.length = 30; k.seed = 15;
  jaw = (jaw + 0.010f * (1 - strands(k, m.x + 0.25f * (p.y - 1.96f), p.y))) * 0.7f;
  jaw = std::max(jaw, -(ellipsoid(p - V3(0, 1.984f, 0.170f), V3(0.040f, 0.0135f, 0.05f))));
  float b = smin(jaw, beard(p), 0.016f);
  // Moustache: four strands a side, combed out and down over the beard.
  float mo = 1e9f;
  for (int i = 0; i < 4; i++) {
    float e = i / 3.0f;
    V3 a0(0.004f, 2.020f - 0.024f * e, 0.172f + 0.006f * (1 - std::fabs(e - 0.5f)));
    V3 a1(0.072f - 0.018f * e, 2.040f - 0.034f * e, 0.178f + 0.006f * e);
    V3 a2(0.122f - 0.040f * e, 1.880f + 0.010f * std::sin(i * 2.1f), 0.186f + 0.026f * e);
    mo = smin(mo, bezierTube(m, a0, a1, a2, 0.0128f, 0.0050f), 0.0045f);
  }
  b = smin(b, mo * 0.9f, 0.005f);
  if (b < s.d) s.m = STONE;
  s.d = smin(s.d, b, 0.006f);
  s = uni(s, S{hair(p), STONE}, 0.008f);
  // Brows with a cut or two in them.
  float eb = bezierTube(m, {0.014f, 2.114f, 0.158f}, {0.050f, 2.150f, 0.160f}, {0.102f, 2.112f, 0.092f}, 0.0095f, 0.0045f);
  eb = smin(eb, bezierTube(m, {0.016f, 2.124f, 0.156f}, {0.050f, 2.160f, 0.156f}, {0.104f, 2.128f, 0.088f}, 0.0080f, 0.0040f), 0.003f);
  s.d = smin(s.d, eb, 0.005f);
  return uni(s, crown(p));
}

S headPlaced(V3 p) {
  S s = head(toHead(p));
  s.d *= GROW;
  return s;
}

// ------------------------------------------------------------------ arms and sword

S upperArm(V3 p) {
  S out{sleeve(p, SHOULDER, ELBOW, 0.100f, 0.086f, 0.017f, 9, 0.9f, 3), STONE};
  // A cap of plate over the joint, with a metal lip and a boss.
  V3 dn = norm(ELBOW - SHOULDER);
  float t = dot(p - SHOULDER, dn);
  float cap = sphere(p - SHOULDER, 0.1130f);
  cap = smax(cap, t - 0.045f, 0.006f);
  cap = std::max(cap, -sphere(p - SHOULDER, 0.080f));
  int m = POLISH;
  if (std::fabs(t - 0.036f) < 0.0065f) cap -= 0.0035f, m = METAL;
  if (std::fabs(t - 0.020f) < 0.0030f) cap += 0.003f;
  out = uni(out, S{cap, m});
  V3 side = norm(V3(1, 0.40f, 0.12f));
  V3 q = alignY(side).inv(p - SHOULDER - side * 0.110f);
  float petals = 0.5f + 0.5f * std::cos(8 * std::atan2(q.x, q.z));
  float bs = ellipsoid(q, V3(0.040f, 0.014f, 0.040f)) + 0.004f * (1 - petals) * smooth(0.008f, 0.02f, len(V2(q.x, q.z)));
  out = uni(out, S{bs * 0.85f, METAL}, 0.002f);
  out = uni(out, S{sphere(q - V3(0, 0.010f, 0), 0.0135f), METAL}, 0.002f);
  return out;
}

S foreArm(V3 p) { return bellSleeve(p, ELBOW, WRIST, V3(0, -1, 0), 0.086f, 0.082f, 0.085f, 0.015f, 7); }

const V3 GRIP(0, 1.322f, 0.312f);
const M3 SWORD = rotX(rad(-3.0f));

S sword(V3 p) {
  V3 q = SWORD.inv(p - GRIP);  // blade along -y, flat facing z
  S out{1e9f, IRON};
  // Blade: a slab, as broad as his hand is long, with a fuller down the middle of it.
  float y = -q.y;
  if (y > 0.05f) {
    float t = sat((y - 0.13f) / 0.98f);
    float w = mix(0.0800f, 0.0540f, t);
    if (y > 0.86f) w *= std::pow(sat((1.075f - y) / 0.215f), 0.66f);
    float th = 0.0225f * mix(1.0f, 0.74f, t);
    float ax = std::fabs(q.x);
    // Flat in the middle, ground to an edge along either side.
    float ground = sat((ax - w * 0.50f) / std::max(w * 0.50f, 0.001f));
    float bevel = std::fabs(q.z) - th * (1 - 0.88f * ground);
    float d = std::max(bevel * 0.90f, std::max((ax - w) * 0.8f, y - 1.075f));
    d = std::max(d, 0.10f - y);
    float full = std::max(ax - 0.0185f, std::max(y - 0.74f, 0.17f - y));
    d = scut(d, std::max(full, 0.0140f - std::fabs(q.z)), 0.005f);
    out = {d, IRON};
  }
  // Guard: a heavy bar that thickens to paws at the ends.
  V3 g = q + V3(0, 0.125f, 0);
  float ax = std::fabs(g.x);
  float gh = 0.0210f + 0.018f * sq(sat((ax - 0.07f) / 0.13f));
  float gd = box(g + V3(0, 0.20f * ax * ax * 1.6f, 0), V3(0.205f, gh, 0.0270f), 0.007f);
  out = uni(out, S{gd * 0.9f, METAL});
  out = uni(out, S{box(turnZ(V3(g.x, g.y, std::fabs(g.z) - 0.024f), PI / 4), V3(0.028f, 0.028f, 0.013f), 0.004f), METAL});
  // Grip, wound with wire.
  float gr = cylinder(q - V3(0, 0.005f, 0), 0.0205f, 0.125f, 0.004f);
  float an = std::atan2(q.x, q.z);
  gr += 0.0022f * (1 - pipe(q.y / 0.017f + an / TAU));
  out = uni(out, S{gr * 0.9f, IRON});
  for (float yy : {-0.095f, 0.0f, 0.105f}) out = uni(out, S{torus(q - V3(0, yy, 0), 0.0205f, 0.0060f), METAL});
  // Wheel pommel.
  V3 w = q - V3(0, 0.162f, 0);
  float pm = extrude(len(V2(w.x, w.y)) - 0.046f, w.z, 0.023f, 0.008f);
  pm = scut(pm, extrude(len(V2(w.x, w.y)) - 0.026f, std::fabs(w.z) - 0.024f, 0.004f, 0.001f), 0.003f);
  out = uni(out, S{pm, METAL});
  return out;
}

}  // namespace

Piece makeKing() {
  Piece k;
  k.name = "king";
  k.height = 2.81f;
  k.radius = 0.50f;
  k.face = {0, 2.05f, 0.08f};
  k.faceSize = 0.80f;
  auto mirrored = [](Field f) -> Field { return [f](V3 p) { return f(flipX(p)); }; };

  Part root{"root", "", {0, 0, 0}, {-0.51f, 0, -0.51f}, {0.51f, 1.31f, 0.51f}, skirt};
  Part tor{"torso", "root", WAIST, {-0.46f, 0.32f, -0.46f}, {0.46f, 1.91f, 0.40f}, torso};
  Part hd{"head", "torso", NECK, fromHead({-0.245f, 1.62f, -0.245f}), fromHead({0.245f, 2.77f, 0.285f}), headPlaced};
  hd.detail = 1.8f;
  hd.tris = 1.8f;
  k.parts = {root, tor, hd};

  V3 lo = {std::min(SHOULDER.x, ELBOW.x) - 0.16f, ELBOW.y - 0.12f, -0.16f}, hi = {ELBOW.x + 0.13f, SHOULDER.y + 0.15f, 0.17f};
  Part ua{"lUpper", "torso", SHOULDER, lo, hi, upperArm};
  Part ub{"rUpper", "torso", flipX(SHOULDER), {-hi.x, lo.y, lo.z}, {-lo.x, hi.y, hi.z}, mirrored(upperArm)};
  V3 flo = {WRIST.x - 0.11f, ELBOW.y - 0.14f, ELBOW.z - 0.12f}, fhi = {ELBOW.x + 0.12f, WRIST.y + 0.12f, WRIST.z + 0.11f};
  Part fa{"lFore", "lUpper", ELBOW, flo, fhi, foreArm};
  Part fb{"rFore", "rUpper", flipX(ELBOW), {-fhi.x, flo.y, flo.z}, {-flo.x, fhi.y, fhi.z}, mirrored(foreArm)};
  k.parts.insert(k.parts.end(), {ua, fa, ub, fb});

  // Hands folded over the pommel, the right over the left.
  HandStyle h;
  h.curl[0] = 0.62f, h.curl[1] = 0.80f, h.curl[2] = 0.45f, h.thumb = 0.25f, h.gaunt = 0.15f, h.spread = 0.02f;
  Place lh = along(WRIST, WRIST + norm(V3(-0.72f, 0.02f, 0.66f)), V3(-0.15f, -1, -0.05f), 1.45f);
  V3 rw = flipX(WRIST) + V3(0, 0.046f, 0.012f);
  Place rh = along(rw, rw + norm(V3(0.76f, -0.02f, 0.62f)), V3(0.15f, -1, -0.05f), 1.45f);
  addHand(k, "lFore", "l", lh, true, h, 0);
  addHand(k, "rFore", "r", rh, false, h, 0);

  Part sw{"sword", "torso", GRIP, {-0.225f, 0.20f, 0.20f}, {0.225f, 1.56f, 0.46f}, sword};
  sw.tris = 1.4f;
  k.parts.push_back(sw);

  k.marks["lShoulder"] = SHOULDER, k.marks["lElbow"] = ELBOW;
  k.marks["rShoulder"] = flipX(SHOULDER), k.marks["rElbow"] = flipX(ELBOW);
  k.marks["neck"] = NECK, k.marks["waist"] = WAIST;
  k.marks["swordGrip"] = GRIP, k.marks["swordTip"] = SWORD * V3(0, -1.075f, 0) + GRIP;
  k.marks["eyes"] = fromHead(HEAD + V3(0, 0, 0.13f));
  return scaled(k, 0.96f);
}
