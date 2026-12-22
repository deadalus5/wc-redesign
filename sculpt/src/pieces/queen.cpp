// The queen: a narrow waist over a wide gown, a tall pointed coronet, a face like cold water.
// She carries no weapon; her hands are folded in front of her.
#include "../common.h"

namespace {

const Base base(0.470f, 0.300f, 0.400f);

const Curve gownR{{0.330f, 0.388f}, {0.40f, 0.366f}, {0.56f, 0.318f}, {0.80f, 0.256f}, {1.00f, 0.208f}, {1.16f, 0.176f}, {1.30f, 0.152f}, {1.36f, 0.150f}};
const Curve gownZ{{0.33f, 1.0f}, {0.80f, 0.97f}, {1.10f, 0.90f}, {1.30f, 0.82f}};

const V3 SHOULDER(0.196f, 1.650f, -0.012f), ELBOW(0.282f, 1.335f, -0.010f), WRIST(0.076f, 1.262f, 0.214f);
const V3 NECK(0, 1.742f, -0.008f), WAIST(0, 1.300f, 0);

float gown(V3 p, float grow) {
  float ez = gownZ(p.y);
  return (len(V2(p.x, p.z / ez)) - gownR(p.y) - grow) * ez;
}

/** Height of the girdle at a bearing: level behind, dipping to a point in front. */
float girdleY(float a) { return 1.205f - 0.100f * std::pow(0.5f + 0.5f * std::cos(a), 2.2f); }

S skirt(V3 p) {
  S b = base(p);
  if (p.y > 1.42f) return {std::min(b.d, p.y - 1.38f), STONE};
  float a = bearing(p), ax = std::fabs(p.x);
  float d = gown(p, 0);
  if (d > 0.10f) return uni(b, S{d - 0.05f, STONE});
  // Folds that spring from the girdle and open like a fan towards the hem.
  Folds f; f.count = 22; f.wander = 0.30f; f.sharp = 2.3f; f.seed = 31;
  float t = smooth(1.24f, 0.36f, p.y);
  float hipFree = smooth(0.02f, -0.12f, p.y - girdleY(a));
  float depth = mix(0.007f, 0.044f, t) * mix(0.12f, 1.0f, hipFree);
  float g = hanging(f, a + 0.05f * std::sin(p.y * 3), p.y);
  d += depth * (1 - g) - 0.010f * t;
  int m = STONE;
  // Border at the hem: a run of small arches between metal lines.
  if (p.y < 0.445f) {
    d -= 0.006f * smooth(0.445f, 0.440f, p.y);
    float u = a / TAU * 48, x = 2 * fract(u) - 1;
    float arch = std::fabs(std::sqrt(x * x + sq((p.y - 0.372f) / 0.050f)) - 0.86f);
    d -= 0.005f * sat((0.17f - arch) / 0.08f) * smooth(0.362f, 0.370f, p.y);
    if (std::fabs(p.y - 0.433f) < 0.0055f || std::fabs(p.y - 0.352f) < 0.0055f) m = METAL, d -= 0.002f;
  }
  d = smax(d * 0.70f, 0.334f - p.y + 0.012f * std::sin(a * 8), 0.014f);
  d = smax(d, p.y - 1.385f, 0.02f);
  S out{d, m};
  // Girdle of linked plates, and the long end that hangs down the front.
  float gy = p.y - girdleY(a);
  float band = std::max(std::fabs(gown(p, 0.004f)) - 0.014f, std::fabs(gy) - 0.021f);
  if (band < 0.03f) {
    float u = a / TAU * 30, x = 2 * fract(u) - 1;
    float plate = sat((0.92f - std::fabs(x)) / 0.12f);
    float boss = sat((0.40f - std::sqrt(x * x * 0.55f + sq(gy / 0.026f))) / 0.12f);
    out = uni(out, S{(band + 0.006f * (1 - plate) - 0.004f * boss) * 0.85f, METAL});
  }
  if (p.z > 0 && ax < 0.06f && p.y < 1.14f && p.y > 0.44f) {
    float v = (1.105f - p.y) / 0.066f, y = 2 * fract(v) - 1;
    float w = 0.0225f * (0.72f + 0.28f * (1 - y * y));
    float chain = std::max(std::fabs(gown(p, 0.010f + 0.010f * smooth(1.1f, 0.5f, p.y))) - 0.0095f, ax - w);
    chain = smax(chain, 0.545f - p.y, 0.01f);
    float boss = sat((0.55f - std::sqrt(sq(p.x / 0.018f) + y * y)) / 0.15f);
    out = uni(out, S{(chain + 0.004f * sat((std::fabs(y) - 0.86f) / 0.1f) - 0.0045f * boss) * 0.8f, METAL});
    V3 q(p.x, p.y - 0.520f, p.z - 0.330f);
    float drop = smin(ellipsoid(q, V3(0.022f, 0.032f, 0.020f)), sphere(q - V3(0, 0.034f, -0.004f), 0.012f), 0.006f);
    out = uni(out, S{drop, METAL});
  }
  return uni(b, out);
}

float armShape(V3 p) {
  float d = cone(p, SHOULDER, ELBOW, 0.074f, 0.062f);
  return std::min(d, cone(p, ELBOW, WRIST, 0.064f, 0.070f));
}

S torso(V3 p) {
  V3 m(std::fabs(p.x), p.y, p.z);
  float a = bearing(p);
  float waist = smax(gown(p, 0.003f), std::fabs(p.y - 1.36f) - 0.12f, 0.06f);
  float d = smin(waist, ellipsoid(p - V3(0, 1.500f, 0.000f), V3(0.176f, 0.230f, 0.128f)), 0.10f);
  // A stiff stone bodice, not a body: one plane with a ridge down the middle.
  d = smin(d, ellipsoid(p - V3(0, 1.530f, 0.045f), V3(0.150f, 0.105f, 0.110f)), 0.07f);
  d = smin(d, capsule(p, V3(-0.140f, 1.660f, -0.012f), V3(0.140f, 1.660f, -0.012f), 0.064f), 0.07f);
  d = smin(d, cylinder(p - V3(0, 1.72f, -0.008f), 0.080f, 0.10f, 0.02f), 0.05f);
  int mat = STONE;
  // Bodice panels: ribs that meet in a point at the waist.
  if (d < 0.03f && p.y > 1.27f && p.y < 1.66f) {
    float spread = mix(0.030f, 0.080f, smooth(1.28f, 1.60f, p.y));
    float u = m.x / spread * 1.45f;
    float on = smooth(1.29f, 1.33f, p.y) * smooth(1.64f, 1.60f, p.y);
    d += 0.0075f * (1 - pipe(u)) * on;
    // A row of studs down the front seam.
    if (p.z > 0) {
      float v = 2 * fract(p.y / 0.030f) - 1;
      float stud = std::sqrt(sq(p.x / 0.0105f) + sq(v * 0.015f / 0.0105f));
      if (stud < 1) d -= 0.0060f * std::sqrt(1 - stud * stud) * on, mat = on > 0.5f ? METAL : STONE;
    }
  }
  d *= 0.85f;
  float arm = armShape(m) - 0.004f;
  d = bedded(d, std::max(arm, 0.112f - len(m - SHOULDER)), 0.010f);
  S out{d, mat};
  // Shoulder cape of the wimple: a short, close-pleated collar with a metal edge.
  {
    V3 c = p - V3(0, 1.640f, -0.006f);
    float y = c.y;
    float r = mix(0.232f, 0.092f, smooth(-0.045f, 0.105f, y)), rz = r * mix(0.80f, 0.95f, smooth(0, 0.1f, y));
    float l = std::sqrt(sq(c.x / r) + sq(c.z / rz));
    float s = (l - 1) * rz;
    Folds f; f.count = 34; f.wander = 0.2f; f.sharp = 2.2f; f.seed = 44;
    s += 0.009f * (1 - hanging(f, a, p.y)) * smooth(0.09f, -0.02f, y);
    float front = 0.022f * std::cos(a);
    float cut = -0.040f - front - y;  // dips a little in front and behind
    int mm = STONE;
    if (cut > -0.016f) s -= 0.003f, mm = METAL;
    float cape = smax(smax(s * 0.8f, cut, 0.005f), y - 0.105f, 0.01f);
    float open = 0.150f - len(m - SHOULDER - V3(0.05f, 0, 0));
    (void)open;
    out = uni(out, S{cape, mm});
  }
  // Collar rings under the chin.
  V3 c = p - V3(0, 1.735f, -0.008f);
  out = uni(out, S{torusE(c, V2(0.112f, 0.106f), 0.0165f), METAL});
  float ca = std::atan2(c.x, c.z), ux = 2 * fract(ca / TAU * 26) - 1;
  float pearls = torusE(c + V3(0, 0.024f, 0), V2(0.130f, 0.122f), 0.0165f) + 0.008f * (1 - std::sqrt(std::max(0.0f, 1 - 0.94f * ux * ux)));
  out = uni(out, S{pearls * 0.85f, POLISH});
  // The standing collar: a ribbed fan behind the head, its edge drawn out into points.
  {
    V3 q = p - V3(0, 1.690f, -0.075f);
    // Leans back and curls slightly forward at the sides.
    q = turnX(q, 0.42f);
    float ang = std::atan2(q.x, q.y);  // 0 straight up
    float r = std::sqrt(q.x * q.x + q.y * q.y);
    float u = ang / rad(17.0f);
    float x = std::fabs(2 * fract(u + 0.5f) - 1);  // 0 on a rib, 1 between
    x = std::fabs(fract(u + 0.5f) - 0.5f) * 2;
    float R = 0.365f - 0.062f * std::pow(x, 0.75f) - 0.055f * sq(ang / 1.6f);
    float sheet = q.z + 0.024f * r - 0.80f * q.x * q.x + 0.018f * x - 0.010f;
    float th = 0.0105f + 0.0065f * smooth(0.30f, 0.12f, x);
    float fan = smax(std::fabs(sheet) - th, (r - R) * 0.8f, 0.006f);
    fan = std::max(fan, std::fabs(ang) - 1.72f);
    fan = std::max(fan, 0.055f - r);
    int mm = STONE;
    if (r > R - 0.017f) mm = METAL;
    out = uni(out, S{fan * 0.75f, mm});
  }
  return out;
}

// ------------------------------------------------------------------ head

const V3 HEAD(0, 1.960f, 0.014f);
const float HS = 0.350f;

S coronet(V3 p) {
  V3 c = p - V3(0, 0, 0.000f);
  float a = std::atan2(c.x, c.z), y = p.y;
  // The leaves open outwards like a flower, so that from above each one stands clear of the cap.
  float k = sat((y - 2.050f) / 0.305f);
  float rx = 0.130f + 0.138f * std::pow(k, 1.5f), rz = 0.152f + 0.116f * std::pow(k, 1.5f);
  float l = std::sqrt(sq(c.x / rx) + sq(c.z / rz));
  float wall = (l - 1) * std::min(rx, rz);
  const float N = 9;
  float u = a / TAU * N;                   // whole numbers fall on the points
  float x = std::fabs(fract(u + 0.5f) - 0.5f) * 2;  // 0 at a point, 1 in the valley
  float top = 2.348f - 0.140f * std::pow(x, 0.95f);
  float th = 0.0165f;
  float d = std::max(std::fabs(wall + th) - th, 2.050f - y);
  // Bevelled outline and a pierced drop under each point.
  float edge = y - top;
  int m = METAL;
  d = smax(d, edge * 0.62f, 0.006f);
  float hole = ellipsoid(V3(x * (TAU / N) * 0.5f * 0.18f, y - 2.196f, 0), V3(0.013f, 0.030f, 1));
  d = scut(d, hole, 0.004f);
  // Band.
  float band = std::max(std::fabs(wall + 0.004f) - 0.013f, std::fabs(y - 2.078f) - 0.026f);
  float w = a / TAU * 18, gx = fract(w) - 0.5f;
  S out{d * 0.70f, m};
  out = uni(out, S{band, METAL});
  float gem = std::max(std::fabs(wall) - 0.018f, (std::sqrt(sq(gx / 0.30f) + sq((y - 2.078f) / 0.0165f)) - 1) * 0.012f);
  out = uni(out, S{gem * 0.8f, POLISH}, 0.002f);
  for (float yy : {2.050f, 2.106f}) out = uni(out, S{std::max(std::fabs(wall + 0.002f) - 0.0165f, std::fabs(y - yy) - 0.0045f), METAL});
  // Pearls on the points.
  float s = std::round(u);
  for (int i = -1; i <= 1; i++) {
    float an = (s + i) / N * TAU;
    float kk = 1.0f;
    float px = 0.130f + 0.138f * kk, pz = 0.152f + 0.116f * kk;
    out = uni(out, S{sphere(c - V3(std::sin(an) * (px - 0.012f), 2.360f, std::cos(an) * (pz - 0.012f)), 0.0225f), POLISH}, 0.002f);
  }
  // Cap and the ball every chess queen wears.
  float cap = ellipsoid(c - V3(0, 2.135f, 0), V3(0.118f, 0.158f, 0.136f));
  cap += 0.006f * (1 - pipe(u * 2));
  out = uni(out, S{std::max(cap * 0.85f, 2.10f - y), POLISH});
  out = uni(out, S{cylinder(c - V3(0, 2.295f, 0), 0.020f, 0.028f, 0.006f), METAL});
  out = uni(out, S{torus(c - V3(0, 2.300f, 0), 0.026f, 0.009f), METAL});
  out = uni(out, S{sphere(c - V3(0, 2.358f, 0), 0.046f), METAL});
  return out;
}

S head(V3 p) {
  FaceStyle f;
  f.age = 0.0f, f.gaunt = 0.18f, f.brow = 0.42f, f.mouth = 0.40f, f.nose = 0.72f, f.width = 0.93f, f.lids = 0.62f, f.lips = 1.20f, f.jaw = 0.86f;
  S s = faceSolid((p - HEAD) / HS, f);
  s.d *= HS;
  s.d = smin(s.d, cylinder(p - V3(0, 1.79f, -0.002f), 0.070f, 0.085f, 0.01f), 0.02f);
  V3 m(std::fabs(p.x), p.y, p.z);
  // Thin arched eyebrows.
  float eb = bezierTube(m, {0.014f, 1.988f, 0.151f}, {0.048f, 2.026f, 0.152f}, {0.092f, 1.996f, 0.090f}, 0.0052f, 0.0022f);
  s.d = smin(s.d, eb, 0.004f);
  // Wimple: cloth bound tight round the face, under the chin and over the skull.
  float skull = ellipsoid(p - V3(0, 1.985f, -0.012f), V3(0.136f, 0.166f, 0.160f));
  float bind = smin(skull, ellipsoid(p - V3(0, 1.875f, 0.000f), V3(0.112f, 0.115f, 0.125f)), 0.05f);
  bind = smin(bind, cylinder(p - V3(0, 1.80f, -0.004f), 0.086f, 0.09f, 0.02f), 0.05f);
  // Opening for the face: an oval.
  V3 q = p - V3(0, 1.962f, 0.12f);
  float oval = ellipsoid(q, V3(0.086f, 0.150f, 0.16f));
  float layers = 0.0035f * (1 - pipe(len(V2(q.x / 0.086f, q.y / 0.150f)) * 4.0f));
  float w = smax((bind + layers) * 0.85f, -oval, 0.012f);
  S out = uni(s, S{w, STONE});
  // Veil: falls from under the coronet over the sides and the back of the head to the shoulders.
  {
    float y = p.y;
    float vr = mix(0.172f, 0.132f, smooth(1.80f, 2.05f, y)), vz = vr * 1.04f;
    V3 c = p - V3(0, 0, -0.018f);
    float sh = (std::sqrt(sq(c.x / vr) + sq(c.z / vz)) - 1) * vr;
    float a = std::atan2(p.x, p.z);
    Folds fo; fo.count = 20; fo.wander = 0.35f; fo.sharp = 2.0f; fo.seed = 52;
    sh += 0.018f * (1 - hanging(fo, a, y)) * smooth(2.08f, 1.88f, y);
    float d = smax(sh, -(sh + 0.018f), 0.006f);
    d = smax(d, y - 2.090f, 0.01f);
    d = smax(d, 1.792f - y + 0.02f * std::cos(a), 0.01f);
    d = smax(d, 0.022f - p.z * -1.0f + 0.0f - 0.060f + 0.10f * smooth(1.80f, 2.02f, y) * -1.0f + 0.0f, 0.01f);
    out = uni(out, S{d * 0.72f, STONE});
  }
  return uni(out, coronet(p));
}

// ------------------------------------------------------------------ arms

S upperArm(V3 p) {
  S out{sleeve(p, SHOULDER, ELBOW, 0.072f, 0.056f, 0.009f, 8, 0.8f, 61), STONE};
  // A small puffed cap with slashes at the shoulder.
  V3 dn = norm(ELBOW - SHOULDER);
  M3 fr = alignY(dn);
  V3 q = fr.inv(p - SHOULDER);
  float puff = ellipsoid(q - V3(0, 0.030f, 0), V3(0.088f, 0.080f, 0.088f));
  float an = std::atan2(q.x, q.z) / TAU * 11;
  puff += 0.012f * (1 - pipe(an)) * smooth(0.100f, 0.02f, std::fabs(q.y - 0.03f));
  out = uni(out, S{puff * 0.8f, STONE}, 0.004f);
  out = uni(out, S{torus(q - V3(0, 0.103f, 0), 0.066f, 0.0095f), METAL});
  // Elbow band where the hanging sleeve starts.
  out = uni(out, S{torus(q - V3(0, 0.262f, 0), 0.058f, 0.0075f), METAL});
  return out;
}

S foreArm(V3 p) { return wingSleeve(p, ELBOW, WRIST, V3(0.22f, -1, -0.12f), 0.060f, 0.044f, 0.420f, 71); }

}  // namespace

Piece makeQueen() {
  Piece k;
  k.name = "queen";
  k.height = 2.42f;
  k.radius = 0.47f;
  k.face = {0, 2.02f, 0.05f};
  k.faceSize = 0.78f;
  auto mirrored = [](Field f) -> Field { return [f](V3 p) { return f(flipX(p)); }; };
  Part root{"root", "", {0, 0, 0}, {-0.48f, 0, -0.48f}, {0.48f, 1.40f, 0.48f}, skirt};
  Part tor{"torso", "root", WAIST, {-0.38f, 1.21f, -0.36f}, {0.38f, 2.08f, 0.22f}, torso};
  tor.tris = 1.3f;
  Part hd{"head", "torso", NECK, {-0.31f, 1.68f, -0.31f}, {0.31f, 2.43f, 0.31f}, head};
  hd.detail = 1.8f, hd.tris = 1.8f;
  k.parts = {root, tor, hd};
  V3 lo = {SHOULDER.x - 0.13f, ELBOW.y - 0.09f, -0.13f}, hi = {ELBOW.x + 0.10f, SHOULDER.y + 0.12f, 0.12f};
  Part ua{"lUpper", "torso", SHOULDER, lo, hi, upperArm};
  Part ub{"rUpper", "torso", flipX(SHOULDER), {-hi.x, lo.y, lo.z}, {-lo.x, hi.y, hi.z}, mirrored(upperArm)};
  V3 flo = {WRIST.x - 0.09f, WRIST.y - 0.50f, ELBOW.z - 0.16f}, fhi = {ELBOW.x + 0.22f, ELBOW.y + 0.10f, WRIST.z + 0.10f};
  Part fa{"lFore", "lUpper", ELBOW, flo, fhi, foreArm};
  Part fb{"rFore", "rUpper", flipX(ELBOW), {-fhi.x, flo.y, flo.z}, {-flo.x, fhi.y, fhi.z}, mirrored(foreArm)};
  k.parts.insert(k.parts.end(), {ua, fa, ub, fb});

  HandStyle h;
  h.curl[0] = 0.30f, h.curl[1] = 0.40f, h.curl[2] = 0.25f, h.thumb = 0.15f, h.gaunt = 0.55f, h.spread = 0.015f;
  Place lh = along(WRIST, WRIST + norm(V3(-0.88f, -0.16f, 0.30f)), V3(-0.25f, -0.35f, -1), 1.30f);
  V3 rw = flipX(WRIST) + V3(0, 0.014f, 0.036f);
  Place rh = along(rw, rw + norm(V3(0.90f, -0.14f, 0.20f)), V3(0.15f, -0.40f, -1), 1.30f);
  addHand(k, "lFore", "l", lh, true, h, 0);
  addHand(k, "rFore", "r", rh, false, h, 0);

  k.marks["lShoulder"] = SHOULDER, k.marks["lElbow"] = ELBOW;
  k.marks["rShoulder"] = flipX(SHOULDER), k.marks["rElbow"] = flipX(ELBOW);
  k.marks["neck"] = NECK, k.marks["waist"] = WAIST;
  k.marks["eyes"] = HEAD + V3(0, 0, 0.13f);
  return scaled(k, 0.98f);
}
