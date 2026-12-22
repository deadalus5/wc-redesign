// The bishop: tall and gaunt, a chasuble falling in deep curved folds, the mitre with the
// slanting cut that every chess bishop has, and a heavy crozier planted at his side.
#include "../common.h"

namespace {

const Base base(0.440f, 0.265f, 0.400f);

const Curve albR{{0.330f, 0.315f}, {0.42f, 0.298f}, {0.65f, 0.262f}, {0.95f, 0.236f}, {1.20f, 0.220f}, {1.35f, 0.212f}};
const Curve albZ{{0.33f, 1.0f}, {0.80f, 0.94f}, {1.20f, 0.86f}};

const V3 SHOULDER(0.205f, 1.590f, -0.012f), ELBOW(0.292f, 1.262f, 0.020f), WRIST(0.100f, 1.372f, 0.232f);
// The right hand holds the crozier, so that arm rests differently.
const V3 RSHOULDER(-0.205f, 1.590f, -0.012f), RELBOW(-0.330f, 1.285f, 0.015f), RWRIST(-0.312f, 1.330f, 0.300f);
const V3 NECK(0, 1.728f, -0.002f), WAIST(0, 1.160f, 0);

float alb(V3 p, float grow) {
  float ez = albZ(p.y);
  return (len(V2(p.x, p.z / ez)) - albR(p.y) - grow) * ez;
}

S skirt(V3 p) {
  S b = base(p);
  if (p.y > 1.30f) return {std::min(b.d, p.y - 1.265f), STONE};
  float a = bearing(p), ax = std::fabs(p.x);
  float d = alb(p, 0);
  if (d > 0.09f) return uni(b, S{d - 0.045f, STONE});
  Folds f; f.count = 30; f.wander = 0.35f; f.sharp = 2.4f; f.seed = 81;
  float t = smooth(1.2f, 0.36f, p.y);
  d += mix(0.012f, 0.026f, t) * (1 - hanging(f, a, p.y)) - 0.004f * t;
  int m = STONE;
  // Apparel: the square of embroidery bishops wear at the hem, front and back.
  float panel = std::max(ax - 0.120f, std::fabs(p.y - 0.455f) - 0.066f);
  if (panel < 0.0f) {
    d = alb(p, 0.004f);
    float g = 0;
    float u = p.x / 0.060f, v = (p.y - 0.455f) / 0.060f;
    float cx = std::fabs(fract(u) - 0.5f), cy = std::fabs(fract(v) - 0.5f);
    float ring = std::fabs(std::sqrt(cx * cx + cy * cy) - 0.33f);
    g = sat((0.09f - ring) / 0.05f) + sat((0.12f - std::sqrt(cx * cx + cy * cy)) / 0.05f);
    d -= 0.005f * g;
    if (panel > -0.010f) m = METAL, d -= 0.004f;
  }
  if (p.y < 0.372f) { d -= 0.005f; if (std::fabs(p.y - 0.366f) < 0.006f) m = METAL; }
  d = smax(d * 0.70f, 0.334f - p.y + 0.008f * std::sin(a * 11), 0.012f);
  d = smax(d, p.y - 1.27f, 0.02f);
  return uni(b, S{d, m});
}

float armShape(V3 p, V3 s, V3 e, V3 w) {
  return std::min(cone(p, s, e, 0.082f, 0.070f), cone(p, e, w, 0.072f, 0.080f));
}

const Curve chasubleR{{0.75f, 0.296f}, {0.95f, 0.280f}, {1.15f, 0.258f}, {1.35f, 0.234f}, {1.50f, 0.208f}, {1.60f, 0.172f}, {1.66f, 0.128f}, {1.70f, 0.100f}};

S torso(V3 p) {
  float a = bearing(p);
  V3 m(std::fabs(p.x), p.y, p.z);
  // Body under the vestments.
  float d = smin(std::max(alb(p, 0.004f), std::fabs(p.y - 1.22f) - 0.12f), ellipsoid(p - V3(0, 1.42f, 0), V3(0.205f, 0.30f, 0.165f)), 0.10f);
  d = smin(d, capsule(p, V3(-0.150f, 1.600f, -0.012f), V3(0.150f, 1.600f, -0.012f), 0.074f), 0.08f);
  d = smin(d, cylinder(p - V3(0, 1.68f, -0.005f), 0.085f, 0.10f, 0.02f), 0.05f);
  // Chasuble: a great pointed shield of cloth before and behind, open at the arms.
  float side = std::fabs(p.x);
  float zdir = p.z >= 0 ? 1.0f : -1.0f;
  float R = chasubleR(p.y);
  float ez = 0.92f;
  float shell = (len(V2(p.x, p.z / ez)) - R) * ez;
  float top = smin(shell, 0.2f, 0.01f);
  (void)top;
  // Curved folds: nested V shapes hanging from the shoulders, narrow ridges with slack cloth between.
  float x = p.x / 0.20f, xa = std::sqrt(x * x + 0.02f);
  float drop = p.y - 0.150f * xa * xa - 0.055f * xa + 0.012f * noise3(V3(p.x * 9, p.y * 5, zdir), 5);
  float v = drop / 0.098f;
  float idx = std::floor(v), fv = fract(v);
  // A ridge leans over: steep below, a long slope above.
  float ridge = fv < 0.30f ? fv / 0.30f : 1 - (fv - 0.30f) / 0.70f;
  ridge = std::pow(ridge, 1.7f) * (0.75f + 0.25f * hash1((int)idx, zdir > 0 ? 1 : 2, 3));
  float fade = smooth(1.60f, 1.46f, p.y);
  float cloth = shell + 0.022f * (1 - ridge) * fade;
  // Outline of the panel: an oval drawn to a point below.
  float yb = 0.800f + 0.045f * (zdir < 0 ? -1 : 0);
  float w = 0.205f * std::sqrt(sat((p.y - yb) / 0.46f)) * (1 - 0.18f * smooth(1.25f, 1.60f, p.y));
  float outline = (side - w) * 0.80f;
  int mm = STONE;
  // The orphrey: a straight band down the middle with a fork to the shoulders.
  float strip = side - 0.026f;
  float fork = std::fabs(side - 0.80f * (p.y - 1.340f)) * 0.78f - 0.017f;
  if (p.y < 1.345f) fork = 1;
  // Behind, the band is a plain cross instead.
  bool behind = zdir < 0;
  if (behind) {
    strip = std::max(side - 0.036f, std::fabs(p.y - 1.270f) - 0.270f);
    fork = std::max(side - 0.124f, std::fabs(p.y - 1.385f) - 0.036f);
  }
  float orph = std::min(strip, fork), line = behind ? 0.0115f : 0.0060f;
  if (orph < 0.004f && fade > 0.02f) {
    float base2 = shell - 0.006f;
    cloth = mix(cloth, base2, smooth(0.004f, 0.000f, orph));
    float vv = p.y / 0.052f;
    float cross = std::min(std::fabs(p.x) , std::fabs(fract(vv) - 0.5f) * 0.052f);
    if (behind && orph <= -line) mm = POLISH;
    else if (strip < -0.006f) cloth -= 0.004f * sat((0.0055f - cross) / 0.003f);
    if (orph > -line) { cloth -= 0.003f; mm = METAL; }
  }
  if (outline > -0.020f) {
    cloth = mix(cloth, shell - 0.004f, smooth(-0.020f, -0.016f, outline));
    if (outline > -0.007f || std::fabs(outline + 0.018f) < 0.0025f) mm = METAL;
  }
  float ch = smax(smax(cloth, -(shell + 0.052f), 0.006f) * 0.72f, outline, 0.008f);
  ch = smax(ch, p.y - 1.690f, 0.02f);
  ch = std::max(ch, 0.03f - std::fabs(p.z));
  S out{d * 0.85f, STONE};
  out = uni(out, S{ch, mm}, 0.006f);
  // Yoke of the chasuble over the shoulders.
  float yoke = smin(capsule(p, V3(-0.140f, 1.612f, -0.010f), V3(0.140f, 1.612f, -0.010f), 0.086f), ellipsoid(p - V3(0, 1.55f, 0), V3(0.205f, 0.13f, 0.185f)), 0.05f);
  Folds f; f.count = 24; f.seed = 86; f.wander = 0.4f;
  yoke += 0.008f * (1 - hanging(f, a, p.y));
  out = uni(out, S{yoke * 0.8f, STONE}, 0.02f);
  float arms = std::min(armShape(p, SHOULDER, ELBOW, WRIST), armShape(p, RSHOULDER, RELBOW, RWRIST)) - 0.004f;
  out.d = bedded(out.d, std::max(arms, 0.125f - len(m - SHOULDER)), 0.011f);
  // Amice: a thick rolled hood round the neck, then the collar rings.
  V3 c = p - V3(0, 1.700f, -0.004f);
  float ca = std::atan2(c.x, c.z);
  float roll = torusE(c + V3(0, 0.010f + 0.018f * std::cos(ca), 0), V2(0.122f, 0.118f), 0.036f);
  roll += 0.006f * (1 - pipe(ca / TAU * 9 + c.y * 14));
  out = uni(out, S{roll * 0.85f, STONE}, 0.01f);
  out = uni(out, S{torusE(c - V3(0, 0.040f, 0), V2(0.112f, 0.110f), 0.0150f), METAL});
  float ux = 2 * fract(ca / TAU * 30) - 1;
  float beads = torusE(c - V3(0, 0.016f, 0), V2(0.140f, 0.136f), 0.0150f) + 0.007f * (1 - std::sqrt(std::max(0.0f, 1 - 0.94f * ux * ux)));
  out = uni(out, S{beads * 0.85f, POLISH});
  // Pectoral cross.
  V3 q = p - V3(0, 1.500f, 0.212f);
  (void)q;
  return out;
}

// ------------------------------------------------------------------ head

const V3 HEAD(0, 1.935f, 0.014f);
const float HS = 0.345f;

const Curve mitreR{{2.000f, 0.146f}, {2.05f, 0.153f}, {2.12f, 0.160f}, {2.20f, 0.156f}, {2.29f, 0.128f}, {2.36f, 0.084f}, {2.42f, 0.034f}, {2.44f, 0.006f}};

/** The mitre is drawn at one size and worn a little larger, so that it reads from the player's seat. */
const float WORN = 1.13f;

S mitre(V3 world) {
  const V3 brow(0, 2.004f, -0.004f);
  V3 p = (world - brow) / WORN + brow;
  float y = p.y, a = std::atan2(p.x, p.z);
  float r = mitreR(y);
  float ez = mix(1.10f, 0.96f, smooth(2.02f, 2.25f, y));
  V3 c = p - V3(0, 0, -0.004f);
  float l = len(V2(c.x, c.z / ez));
  // Slope of the outline makes the raw difference too long near the point.
  float slope = (mitreR(y + 0.004f) - mitreR(y - 0.004f)) / 0.008f;
  float wall = (l - r) * ez / std::sqrt(1 + slope * slope);
  float d = smax(smax(wall, 2.004f - y, 0.006f), y - 2.440f, 0.004f);
  int m = POLISH;
  // Circlet at the brow and an upright band front and back.
  float band = std::fabs(y - 2.038f) - 0.032f;
  float up = std::max(std::fabs(c.x) - 0.024f, 2.05f - y);
  if (band < 0) {
    d -= 0.007f;
    float u = a / TAU * 20, gx = fract(u) - 0.5f;
    float gem = sat((0.32f - std::sqrt(gx * gx + sq((y - 2.038f) / 0.056f))) / 0.09f);
    d -= 0.006f * gem;
    if (gem < 0.2f) m = METAL;
  } else if (up < 0 && y < 2.40f) {
    d -= 0.006f * smooth(0, -0.003f, up);
    float v = (y - 2.05f) / 0.060f;
    float cr = std::max(std::fabs(c.x) / 0.0165f, std::fabs(fract(v) - 0.5f) * 2.6f);
    if (cr > 1.0f) m = METAL;
    else d -= 0.003f;
  } else {
    // Shallow scales of embroidery on the panels.
    float u = a * r / 0.036f, v = y / 0.036f;
    float row = std::floor(v);
    float gx = fract(u + 0.5f * std::fmod(row, 2.0f)) - 0.5f, gy = fract(v) - 0.5f;
    float ring = std::fabs(std::sqrt(gx * gx + sq(gy + 0.1f)) - 0.40f);
    d += 0.0022f * sat((0.10f - ring) / 0.06f) * smooth(0.0f, 0.02f, std::min(up, band)) * smooth(2.36f, 2.30f, y);
  }
  // The cut: a slanting slot, up to the right. It runs all the way round as a dark channel between
  // two metal lips, and goes deep at the front quarter.
  V3 cn = norm(V3(0.60f, 0.86f, 0.36f));
  float across = std::fabs(dot(p - V3(0.030f, 2.262f, 0.0f), cn));
  float slot = across - 0.0190f;
  V3 open = norm(V3(0.78f, -0.45f, 0.42f));
  slot = std::max(slot, -0.012f - dot(p - V3(0, 2.262f, 0), open));
  d = scut(d, slot, 0.006f);
  if (across < 0.0370f) d -= 0.005f, m = METAL;
  d = scut(d, std::max(across - 0.0190f, -0.030f - wall), 0.004f);
  if (across < 0.0180f) m = IRON;
  S out{d * 0.85f, m};
  // Button on top, large enough to be seen from across the board.
  out = uni(out, S{torus(p - V3(0, 2.410f, -0.004f), 0.038f, 0.0120f), METAL});
  out = uni(out, S{sphere(p - V3(0, 2.460f, -0.004f), 0.0520f), METAL});
  out.d *= WORN;
  return out;
}

S head(V3 p) {
  FaceStyle f;
  f.age = 1.15f, f.gaunt = 1.15f, f.brow = 0.85f, f.mouth = 1.0f, f.nose = 1.35f, f.width = 0.92f, f.lids = 0.42f, f.lips = 0.55f, f.jaw = 0.90f;
  S s = faceSolid((p - HEAD) / HS, f);
  s.d *= HS;
  s.d = smin(s.d, cylinder(p - V3(0, 1.765f, -0.002f), 0.068f, 0.08f, 0.01f), 0.02f);
  V3 m(std::fabs(p.x), p.y, p.z);
  // Cords in the neck.
  s.d = smin(s.d, cone(m, V3(0.020f, 1.735f, 0.070f), V3(0.062f, 1.850f, 0.010f), 0.010f, 0.012f), 0.015f);
  float eb = bezierTube(m, {0.014f, 1.958f, 0.150f}, {0.048f, 1.994f, 0.152f}, {0.094f, 1.956f, 0.088f}, 0.0080f, 0.0030f);
  s.d = smin(s.d, eb, 0.005f);
  // Ears and a rim of cropped hair.
  V3 e = m - V3(0.112f, 1.925f, -0.012f);
  float ear = std::max(ellipsoid(turnY(e, -0.35f), V3(0.014f, 0.040f, 0.024f)), -ellipsoid(turnY(e, -0.35f) - V3(0.012f, 0.004f, 0.004f), V3(0.009f, 0.026f, 0.014f)));
  s.d = smin(s.d, ear, 0.006f);
  float hair = ellipsoid(p - V3(0, 1.955f, -0.030f), V3(0.121f, 0.125f, 0.132f));
  hair = std::max(hair, std::max(p.z - 0.010f + 0.4f * std::fabs(p.y - 1.99f), 1.875f - p.y));
  float curls = 0.5f + 0.5f * std::sin(std::atan2(p.x, p.z) * 42 + 3 * std::sin(p.y * 90));
  s = uni(s, S{(hair + 0.004f * curls) * 0.8f, STONE}, 0.004f);
  // Lappets: two ribbons down the back of the neck.
  {
    V3 q(std::fabs(p.x) - 0.045f, p.y, p.z);
    float zc = -0.158f - 0.020f * smooth(2.0f, 1.80f, p.y) + 0.006f * std::sin(p.y * 40);
    float rib = box(V3(q.x, p.y - 1.875f, p.z - zc), V3(0.022f, 0.150f, 0.0095f), 0.004f);
    int mm = p.y < 1.748f || std::fabs(p.y - 1.772f) < 0.004f ? METAL : STONE;
    if (p.y < 1.748f) rib += 0.004f * (1 - pipe(q.x / 0.0085f));
    s = uni(s, S{rib * 0.9f, mm});
  }
  return uni(s, mitre(p));
}

// ------------------------------------------------------------------ arms and crozier

S upperArm(V3 p, V3 s, V3 e) {
  S out{sleeve(p, s, e, 0.084f, 0.070f, 0.013f, 9, 0.9f, 91), STONE};
  return out;
}

const V3 STAFF(-0.330f, 1.290f, 0.352f);  // where the hand holds it

S crozier(V3 p) {
  V3 q = turnY(p - STAFF, rad(38.0f));  // upright: +y towards the crook, which faces forward and out
  const float bottom = -1.080f, top = 0.52f;
  float r = std::sqrt(q.x * q.x + q.z * q.z), an = std::atan2(q.x, q.z);
  S out{std::max(r - 0.060f, std::max(bottom - 0.04f - q.y, q.y - top - 0.06f)), IRON};
  if (r < 0.10f && q.y < top + 0.1f) {
    float shaft = std::max(r - 0.0195f, std::max(bottom + 0.10f - q.y, q.y - top));
    // A slow twist runs up the iron.
    shaft += 0.0022f * (1 - pipe(an / TAU * 6 + q.y * 3.2f));
    out = {shaft * 0.85f, IRON};
    // Ferrule spike.
    float sp = cone(q, V3(0, bottom + 0.13f, 0), V3(0, bottom, 0), 0.0265f, 0.0030f);
    float ed = 0.0035f * std::cos(an * 4);
    out = uni(out, S{(sp + ed) * 0.9f, METAL});
    for (float y : {bottom + 0.150f, -0.44f, -0.115f, 0.115f, top - 0.02f}) out = uni(out, S{torus(q - V3(0, y, 0), 0.021f, 0.0085f), METAL});
    // The knot under the crook: a lantern of eight small niches.
    V3 k = q - V3(0, top + 0.045f, 0);
    float body = ellipsoid(k, V3(0.052f, 0.056f, 0.052f));
    float u = an / TAU * 8;
    body += 0.010f * sat((0.30f - std::fabs(fract(u) - 0.5f)) / 0.08f) * smooth(0.038f, 0.028f, std::fabs(k.y));
    out = uni(out, S{body * 0.8f, METAL}, 0.004f);
    out = uni(out, S{torus(k - V3(0, 0.056f, 0), 0.026f, 0.0095f), METAL}, 0.003f);
  }
  // The crook: a spiral of square iron that closes on itself, crockets along its back.
  {
    const V3 c(0.000f, top + 0.300f, 0);
    V2 s(q.z - c.z - 0.0f, q.y - c.y);
    // It starts straight up from the knot, then winds forward (+z) and in.
    float ang = std::atan2(s.y, -s.x);        // 0 at the back, grows over the top to the front
    float rr = len(s);
    float best = 1e9f, bestT = 0;
    for (int k = -1; k <= 2; k++) {
      float t = ang + k * TAU;                 // total turn
      if (t < -0.25f || t > 8.2f) continue;
      float R = 0.150f - 0.0142f * t;
      float dd = std::fabs(rr - R);
      if (dd < best) best = dd, bestT = t;
    }
    if (best < 1e8f) {
      float w = mix(0.0225f, 0.0120f, sat(bestT / 8.0f));
      float dx = std::max(best - w, std::fabs(q.x) - w * 0.95f);
      float bev = (best + std::fabs(q.x) - w * 1.45f) * 0.70710678f;
      float ck = std::max(dx, bev);
      out = uni(out, S{ck * 0.85f, METAL}, 0.004f);
      // Crockets: little hooked leaves on the outside of the first turn.
      if (bestT < 5.2f && rr > 0.05f) {
        float n = std::round(bestT / 0.62f) * 0.62f;
        if (n > 0.2f && n < 5.1f) {
          float R = 0.150f - 0.0142f * n + 0.026f;
          V2 at(-std::cos(n) * R, std::sin(n) * R);
          V3 lp(q.x, s.y - at.y, s.x - at.x);
          out = uni(out, S{ellipsoid(turnX(lp, 0.6f - n), V3(0.0105f, 0.013f, 0.020f)), METAL}, 0.006f);
        }
      }
    }
    // The stem from the knot to the start of the spiral.
    V3 a(0, top + 0.09f, 0), b(0, top + 0.300f, -0.150f), ctl(0, top + 0.20f, -0.120f);
    out = uni(out, S{bezierTube(q, a, ctl, b, 0.0240f, 0.0225f), METAL}, 0.006f);
    // A small cross in the eye of the spiral.
    V3 e(q.x, s.y, s.x);
    float cr = extrude(crossPattee(V2(e.z / 0.030f, e.y / 0.030f), 0.16f) * 0.030f, e.x, 0.011f, 0.003f);
    out = uni(out, S{cr, METAL});
  }
  return out;
}

}  // namespace

Piece makeBishop() {
  Piece k;
  k.name = "bishop";
  k.height = 2.58f;
  k.radius = 0.44f;
  k.face = {0, 1.99f, 0.05f};
  k.faceSize = 0.78f;
  Part root{"root", "", {0, 0, 0}, {-0.45f, 0, -0.45f}, {0.45f, 1.29f, 0.45f}, skirt};
  Part tor{"torso", "root", WAIST, {-0.31f, 0.72f, -0.31f}, {0.31f, 1.80f, 0.31f}, torso};
  Part hd{"head", "torso", NECK, {-0.23f, 1.68f, -0.25f}, {0.23f, 2.60f, 0.25f}, head};
  hd.detail = 1.8f, hd.tris = 1.8f;
  k.parts = {root, tor, hd};
  auto box3 = [](Part &p, V3 a, V3 b, float r) {
    p.lo = {std::min(a.x, b.x) - r, std::min(a.y, b.y) - r, std::min(a.z, b.z) - r};
    p.hi = {std::max(a.x, b.x) + r, std::max(a.y, b.y) + r, std::max(a.z, b.z) + r};
  };
  Part ua{"lUpper", "torso", SHOULDER, {}, {}, [](V3 p) { return upperArm(p, SHOULDER, ELBOW); }};
  Part ub{"rUpper", "torso", RSHOULDER, {}, {}, [](V3 p) { return upperArm(p, RSHOULDER, RELBOW); }};
  Part fa{"lFore", "lUpper", ELBOW, {}, {}, [](V3 p) { return bellSleeve(p, ELBOW, WRIST, V3(0, -1, 0), 0.072f, 0.078f, 0.120f, 0.014f, 95); }};
  Part fb{"rFore", "rUpper", RELBOW, {}, {}, [](V3 p) { return bellSleeve(p, RELBOW, RWRIST, V3(0, -1, 0), 0.072f, 0.078f, 0.120f, 0.014f, 97); }};
  box3(ua, SHOULDER, ELBOW, 0.10f), box3(ub, RSHOULDER, RELBOW, 0.10f);
  box3(fa, ELBOW, WRIST, 0.13f), box3(fb, RELBOW, RWRIST, 0.13f);
  fa.lo.y -= 0.12f, fb.lo.y -= 0.12f;
  k.parts.insert(k.parts.end(), {ua, fa, ub, fb});

  // Left hand flat on the breast; right hand round the staff.
  HandStyle h;
  h.curl[0] = 0.10f, h.curl[1] = 0.22f, h.curl[2] = 0.15f, h.thumb = 0.0f, h.gaunt = 0.8f, h.spread = 0.02f;
  Place lh = along(WRIST, WRIST + norm(V3(-0.78f, 0.58f, 0.02f)), V3(0.05f, -0.12f, -1), 1.30f);
  addHand(k, "lFore", "l", lh, true, h, 0);
  HandStyle g;
  g.curl[0] = 1.10f, g.curl[1] = 1.45f, g.curl[2] = 0.75f, g.thumb = 0.95f, g.gaunt = 0.7f, g.spread = 0.0f;
  // Fingers forward, palm towards the body's middle: the staff runs up through the fist.
  Place rh = along(RWRIST, RWRIST + V3(0.10f, -0.05f, 1), V3(1, 0.0f, -0.10f), 1.30f);
  rh.t = STAFF - rh.dir(V3(0, 0.083f, 0.0f) * 1.30f) - V3(0.032f, 0, 0);
  addHand(k, "rFore", "r", rh, false, g, 0);

  Part st{"staff", "torso", STAFF, {STAFF.x - 0.17f, 0.20f, STAFF.z - 0.17f}, {STAFF.x + 0.17f, STAFF.y + 1.03f, STAFF.z + 0.17f}, crozier};
  st.tris = 1.6f;
  k.parts.push_back(st);

  k.marks["lShoulder"] = SHOULDER, k.marks["lElbow"] = ELBOW;
  k.marks["rShoulder"] = RSHOULDER, k.marks["rElbow"] = RELBOW;
  k.marks["neck"] = NECK, k.marks["waist"] = WAIST;
  k.marks["staffGrip"] = STAFF, k.marks["staffFoot"] = STAFF + V3(0, -1.08f, 0), k.marks["staffHead"] = STAFF + V3(0, 0.82f, 0);
  k.marks["eyes"] = HEAD + V3(0, 0, 0.13f);
  return scaled(k, 0.87f);
}
