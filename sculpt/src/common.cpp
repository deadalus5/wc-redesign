#include "common.h"

// ------------------------------------------------------------------ base

static Profile baseProfile(float R, float neck, float top) {
  Profile p;
  p.to(0, 0).to(R - 0.012f, 0).to(R, 0.012f).to(R, 0.058f).to(R - 0.010f, 0.068f).to(R - 0.022f, 0.070f);
  // The heavy torus.
  p.bead(R - 0.045f, 0.176f, 0.036f, 16);
  p.to(R - 0.052f, 0.182f).to(R - 0.052f, 0.198f).to(R - 0.074f, 0.204f);
  // Hollow, then a thin fillet.
  p.curve(R - 0.118f, 0.212f, R - 0.120f, 0.250f, 8);
  p.to(R - 0.104f, 0.254f).bead(R - 0.110f, 0.284f, 0.012f, 8);
  p.to(R - 0.126f, 0.290f);
  p.curve(neck + 0.012f, 0.310f, neck, top, 12);
  p.to(neck, top + 0.05f).to(0, top + 0.05f);
  return p;
}

Base::Base(float R_, float neck_, float top_) : R(R_), top(top_), neck(neck_) {
  turned = Lathe(baseProfile(R, neck, top), 0.004f);
}

float chisel(V3 p, float size, uint32_t seed) {
  V2 w = worley3(p / size, seed);
  return (w.y - w.x);
}

float wear(V3 p) {
  float n = fbm3(p * 5.0f, 3, 11);
  float pits = std::max(0.0f, noise3(p * 34.0f, 21) - 0.62f);
  return 0.0016f * n + 0.004f * pits;
}

S Base::operator()(V3 p) const {
  float r = std::sqrt(p.x * p.x + p.z * p.z);
  float d = turned.at(r, p.y);
  if (d > 0.05f) return {d - 0.01f, POLISH};
  float a = std::atan2(p.x, p.z);
  // Gadroons on the torus: lobes that swell and taper, separated by a cut.
  float n = std::round(TAU * R / 0.082f);
  float u = a / TAU * n;
  float x = 2 * fract(u) - 1;                      // across one lobe
  float yy = (p.y - 0.122f) / 0.050f;             // along it
  float oval = std::pow(std::fabs(x), 2.6f) + std::pow(std::fabs(yy), 3.0f);
  float lobe = std::pow(sat(1 - oval), 0.55f);
  float t = smooth(0.066f, 0.074f, p.y) * (1 - smooth(0.172f, 0.180f, p.y));
  d += t * (0.0135f * (1 - lobe) - 0.003f);
  // Metal ribbon let into the plinth.
  int m = POLISH;
  if (p.y > 0.022f && p.y < 0.048f && r > R - 0.02f) m = METAL;
  float edge = std::min(std::fabs(p.y - 0.022f), std::fabs(p.y - 0.048f));
  if (r > R - 0.02f) d += 0.003f * (1 - sat(edge / 0.0025f));
  // The little bead ring is metal too.
  if (p.y > 0.2545f && p.y < 0.2845f && r > R - 0.113f) m = METAL;
  return {d * 0.86f, m};
}

Piece scaled(Piece p, float s) {
  p.height *= s, p.radius *= s, p.face = p.face * s, p.faceSize *= s;
  for (Part &q : p.parts) {
    Field f = q.f;
    q.f = [f, s](V3 v) { S r = f(v / s); r.d *= s; return r; };
    q.pivot = q.pivot * s, q.lo = q.lo * s, q.hi = q.hi * s;
  }
  // Directions keep their length; everything else is a place.
  for (auto &m : p.marks) if (m.first.find("PalmOut") == std::string::npos && m.first.find("Fingers") == std::string::npos) m.second = m.second * s;
  return p;
}

// ------------------------------------------------------------------ cloth

float hanging(const Folds &f, float a, float y) {
  float t = a / TAU;
  // Closed noise round the figure: sample on a circle.
  V3 c(std::sin(a) * 1.7f, y * 0.9f, std::cos(a) * 1.7f);
  float drift = f.wander * (noise3(c, f.seed) + 0.5f * noise3(c * 2.3f, f.seed + 5));
  float u = t * f.count + drift;
  int id = (int)std::floor(u);
  id = ((id % f.count) + f.count) % f.count;
  float x = std::fabs(2 * fract(u) - 1);
  float crest = 1 - std::pow(x, f.sharp);
  float amp = 0.62f + 0.38f * hash1(id, 3, 7, f.seed);
  // Some folds carry a second, shallower crease.
  float second = hash1(id, 9, 1, f.seed) > 0.55f ? 0.16f * (1 - sat(std::fabs(fract(u) - 0.42f) / 0.10f)) : 0;
  return crest * amp + (1 - amp) * 0.55f - second * crest;
}

// ------------------------------------------------------------------ face

S faceSolid(V3 p, const FaceStyle &s) {
  p.x /= s.width;
  const V3 m(std::fabs(p.x), p.y, p.z);
  const float sx = std::sqrt(p.x * p.x + 0.0009f);  // |x| without a crease on the centre line
  // Skull and jaw.
  float d = ellipsoid(p - V3(0, 0.12f, -0.03f), V3(0.320f, 0.38f, 0.405f));
  if (d > 0.35f) return {(d - 0.12f) * std::min(1.0f, s.width), POLISH};
  d = smin(d, ellipsoid(p - V3(0, -0.14f, 0.055f), V3(0.250f, 0.34f, 0.315f)), 0.10f);
  // Mandible: from the hinge to the chin.
  d = smin(d, cone(m, V3(0.205f * s.jaw, -0.235f, 0.02f), V3(0.045f, -0.415f, 0.255f), 0.055f, 0.070f), 0.075f);
  // The front of the face is two planes that meet on the nose line, the forehead leans back.
  float wedge = dot(V3(sx, p.y, p.z) - V3(0, 0, 0.392f), norm(V3(0.44f, 0.03f, 1.0f)));
  d = smax(d, wedge, 0.05f);
  float fore = dot(p - V3(0, 0.13f, 0.395f), norm(V3(0, 0.30f, 1.0f)));
  d = smax(d, fore, 0.05f);
  // Cheekbones: a high shelf that turns the front of the face to the side.
  d = smin(d, ellipsoid(turnZ(m - V3(0.205f, -0.070f, 0.200f), 0.35f), V3(0.105f, 0.050f, 0.105f)), 0.085f);
  // Muzzle.
  d = smin(d, ellipsoid(p - V3(0, -0.320f, 0.235f), V3(0.140f, 0.115f, 0.140f)), 0.07f);
  // Hollow cheeks, temples.
  d = scut(d, ellipsoid(turnZ(m - V3(0.270f, -0.225f, 0.285f), 0.25f), V3(0.070f + 0.045f * s.gaunt, 0.135f, 0.115f)), 0.10f);
  d = scut(d, ellipsoid(m - V3(0.385f, 0.13f, 0.17f), V3(0.085f, 0.13f, 0.13f)), 0.07f);
  // Brow: a ledge, low and heavy over the nose.
  const float fr = s.brow;
  const V3 soft(std::sqrt(p.x * p.x + 0.0004f), p.y, p.z);
  float brow = bezierTube(soft, {0.020f, 0.074f - 0.026f * fr, 0.362f}, {0.130f, 0.150f, 0.372f}, {0.285f, 0.062f, 0.185f}, 0.046f + 0.010f * fr, 0.030f);
  d = smin(d, brow, 0.055f);
  // Sockets, cut up under the ledge.
  d = scut(d, ellipsoid(turnZ(m - V3(0.142f, 0.006f, 0.400f), -0.10f), V3(0.104f, 0.064f, 0.112f)), 0.022f);
  // Nose: a straight ridge with flat flanks.
  const float L = s.nose;
  V3 tip(0, -0.170f - 0.02f * L, 0.432f + 0.040f * L);
  float nose = cone(p, V3(0, 0.060f, 0.352f), tip, 0.026f, 0.034f);
  float flank = cone(m, V3(0.026f, 0.030f, 0.318f), V3(0.046f, -0.180f, 0.372f), 0.024f, 0.040f);
  nose = smin(nose, flank, 0.045f);
  nose = smin(nose, ellipsoid(m - V3(0.050f, -0.196f, 0.385f), V3(0.024f, 0.028f, 0.040f)), 0.018f);
  nose = smax(nose, dot(p - V3(0, -0.222f, 0.40f), norm(V3(0, -1, 0.16f))), 0.016f);
  d = smin(d, nose, 0.018f);
  d = scut(d, ellipsoid(m - V3(0.027f, -0.226f, 0.415f), V3(0.013f, 0.014f, 0.024f)), 0.008f);
  // Folds from nose to mouth.
  float fold = bezierTube(m, {0.078f, -0.178f, 0.372f}, {0.128f, -0.230f, 0.362f}, {0.142f, -0.352f, 0.300f}, 0.010f, 0.005f);
  d = scut(d, fold - 0.004f * s.age, 0.032f);
  // Eyes: ball, lids with a real thickness, a drilled pupil so the stare has a direction.
  int mat = POLISH;
  V3 e = m - V3(0.138f, 0.000f, 0.256f);
  float ball = sphere(e, 0.0760f);
  V3 gaze = norm(V3(-0.10f, -0.02f, 1.0f));
  float around = std::sqrt(std::max(0.0f, dot(e, e) - sq(dot(e, gaze))));
  if (e.z > 0) {
    ball += 0.0045f * (1 - sat(std::fabs(around - 0.030f) / 0.0045f));  // the ring of the iris
    ball += 0.026f * (1 - smooth(0.0085f, 0.0145f, around));              // the pupil
  }
  float slack = 0.024f - 0.040f * s.lids;
  float upper = std::max(sphere(e, 0.0860f), dot(e - V3(0, slack, 0), norm(V3(0.10f, -1, 0.02f))));
  float lower = std::max(sphere(e, 0.0830f), dot(e - V3(0, -0.030f, 0), norm(V3(0.02f, 1, 0.05f))));
  float eye = std::min(ball, std::min(upper, lower));
  if (ball < d && ball < upper && ball < lower && around < 0.030f && e.z > 0) mat = EYE;
  d = smin(d, eye, 0.008f);
  // The crease above the upper lid and the bag under the lower.
  d = scut(d, std::max(std::fabs(sphere(e, 0.090f)) - 0.0035f, std::max(-(e.y - 0.030f), e.y - 0.060f)), 0.008f);
  // Mouth: thin, closed, corners down.
  const float my = -0.322f, drop = 0.022f * s.mouth;
  float lipU = bezierTube(m, {0.0f, my + 0.020f, 0.386f}, {0.06f, my + 0.028f, 0.384f}, {0.106f, my - 0.002f - drop, 0.326f}, 0.016f * s.lips, 0.005f);
  float lipL = bezierTube(m, {0.0f, my - 0.026f, 0.380f}, {0.06f, my - 0.026f, 0.376f}, {0.098f, my - 0.008f - drop, 0.326f}, 0.020f * s.lips, 0.005f);
  d = smin(d, std::min(lipU, lipL), 0.018f);
  float line = bezierTube(m, {0.0f, my, 0.405f}, {0.06f, my + 0.004f, 0.394f}, {0.124f, my - 0.006f - drop, 0.326f}, 0.007f, 0.005f);
  d = scut(d, line, 0.010f);
  d = scut(d, bezierTube(p, {0, -0.235f, 0.400f}, {0, -0.26f, 0.398f}, {0, -0.290f, 0.408f}, 0.007f, 0.012f), 0.014f);
  if (s.open > 0) d = scut(d, ellipsoid(p - V3(0, my - 0.03f * s.open, 0.37f), V3(0.075f, 0.015f + 0.05f * s.open, 0.09f)), 0.015f);
  // Under the lip, then the chin.
  d = scut(d, ellipsoid(p - V3(0, -0.386f, 0.402f), V3(0.080f, 0.018f, 0.030f)), 0.030f);
  d = smin(d, ellipsoid(p - V3(0, -0.438f, 0.282f), V3(0.095f * s.jaw, 0.062f, 0.085f)), 0.050f);
  // Furrows.
  if (s.age > 0) {
    const float k = s.age;
    d = scut(d, bezierTube(m, {0.022f, 0.070f, 0.412f}, {0.017f, 0.115f, 0.420f}, {0.026f, 0.170f, 0.392f}, 0.006f * k, 0.002f), 0.012f);
    for (int i = 0; i < 3; i++) {
      float y = 0.195f + i * 0.046f, z = 0.378f - i * 0.016f;
      d = scut(d, bezierTube(m, {0.0f, y - 0.008f, z}, {0.09f, y + 0.012f, z - 0.005f}, {0.19f, y - 0.010f, z - 0.085f}, 0.0045f * k, 0.001f), 0.014f);
    }
    d = scut(d, bezierTube(m, {0.070f, -0.070f, 0.352f}, {0.13f, -0.096f, 0.340f}, {0.20f, -0.075f, 0.290f}, 0.004f * k, 0.002f), 0.016f);
  }
  return {d * std::min(1.0f, s.width) * 0.9f, mat};
}

// ------------------------------------------------------------------ hand

static const float FX[4] = {-0.0315f, -0.0105f, 0.0105f, 0.0305f};
static const float FK[4] = {0.96f, 1.06f, 1.0f, 0.82f};
static const float FY[4] = {0.094f, 0.098f, 0.095f, 0.088f};
static const float FR[4] = {0.0132f, 0.0122f, 0.0112f, 0.0094f};
static const float FL[3] = {0.043f, 0.029f, 0.022f};

float handBit(V3 p, const HandStyle &s, HandBit bit) {
  const float g = s.gaunt;
  if (bit == HandBit::Palm) {
    // Arched back, thick heel, tendons running to the knuckles.
    float d = smax(ellipsoid(p - V3(0, 0.050f, -0.004f), V3(0.047f, 0.066f, 0.0235f)), box(p - V3(0, 0.050f, 0.0f), V3(0.0425f, 0.0500f, 0.030f), 0.006f), 0.012f);
    d = smin(d, ellipsoid(p - V3(0.021f, 0.030f, 0.010f), V3(0.018f, 0.032f, 0.014f)), 0.014f);
    d = smin(d, ellipsoid(p - V3(-0.024f, 0.032f, 0.011f), V3(0.018f, 0.033f, 0.015f)), 0.014f);
    d = smin(d, cone(p, V3(0, -0.030f, -0.002f), V3(0, 0.020f, 0), 0.0235f, 0.0270f), 0.018f);
    if (d > 0.05f) return d - 0.01f;
    for (int i = 0; i < 4; i++) {
      V3 k(FX[i], FY[i], -0.0035f);
      d = smin(d, sphere(p - k, 0.0126f + 0.0012f * g), 0.006f);
      d = smin(d, cone(p, k + V3(0, 0, -0.006f), V3(FX[i] * 0.35f, 0.020f, -0.0200f), 0.0052f + 0.0012f * g, 0.0030f), 0.007f);
    }
    d = smin(d, cone(p, V3(-0.026f, 0.018f, 0.006f), V3(-0.044f, 0.042f, 0.010f), 0.0170f, 0.0150f), 0.012f);
    return d;
  }
  if (bit == HandBit::Thumb) {
    V3 t1 = mix(V3(-0.052f, 0.048f, 0.010f), V3(-0.046f, 0.050f, 0.020f), s.thumb);
    V3 t2 = mix(V3(-0.076f, 0.082f, 0.016f), V3(-0.032f, 0.078f, 0.050f), s.thumb);
    V3 t3 = mix(V3(-0.084f, 0.108f, 0.021f), V3(-0.004f, 0.086f, 0.057f), s.thumb);
    float th = smin(cone(p, t1, t2, 0.0140f, 0.0118f), sphere(p - t2, 0.0128f + 0.001f * g), 0.004f);
    return smin(th, cone(p, t2, t3, 0.0118f, 0.0092f), 0.004f);
  }
  float out = 1e9f;
  for (int i = 0; i < 4; i++) {
    V3 a(FX[i], FY[i], -0.001f);
    float side = (i - 1.5f) * s.spread, ang = 0;
    for (int j = 0; j < 3; j++) {
      ang += s.curl[j];
      V3 dir(std::sin(side) * std::cos(ang), std::cos(side) * std::cos(ang), std::sin(ang));
      V3 b = a + dir * (FL[j] * FK[i]);
      float sh = g * 0.0018f;
      if ((bit == HandBit::Near) == (j == 0)) {
        out = smin(out, cone(p, a, b, FR[j] - sh, FR[j + 1] - sh), 0.0025f);
        if (j < 2) out = smin(out, sphere(p - b, FR[j + 1] + 0.0009f + sh * 0.5f), 0.003f);
      }
      a = b;
    }
  }
  return out;
}

float handSolid(V3 p, const HandStyle &s) {
  float d = smin(handBit(p, s, HandBit::Palm), std::min(handBit(p, s, HandBit::Near), handBit(p, s, HandBit::Far)), 0.004f);
  return smin(d, handBit(p, s, HandBit::Thumb), 0.008f);
}

Place along(V3 a, V3 b, V3 front, float scale) {
  V3 y = norm(b - a), z = norm(front - y * dot(front, y)), x = cross(y, z);
  Place q;
  q.r = {{x.x, y.x, z.x}, {x.y, y.y, z.y}, {x.z, y.z, z.z}};
  q.t = a;
  q.s = scale;
  return q;
}

void addHand(Piece &piece, const std::string &parent, const std::string &tag, Place at, bool left, const HandStyle &style, float cuff, std::function<float(V3)> keepOut) {
  auto side = [left](V3 q) { return left ? q : flipX(q); };
  auto world = [&](V3 q) { return at.out(side(q)); };
  const V3 hinge = norm(world(V3(1, 0, 0)) - world(V3(0, 0, 0)));
  auto bounds = [&](Part &p, std::initializer_list<V3> pts, float pad) {
    p.lo = V3(1e9f, 1e9f, 1e9f), p.hi = V3(-1e9f, -1e9f, -1e9f);
    for (V3 q : pts) {
      V3 w = world(q);
      p.lo = {std::min(p.lo.x, w.x), std::min(p.lo.y, w.y), std::min(p.lo.z, w.z)};
      p.hi = {std::max(p.hi.x, w.x), std::max(p.hi.y, w.y), std::max(p.hi.z, w.z)};
    }
    V3 e(pad, pad, pad);
    p.lo = p.lo - e * at.s, p.hi = p.hi + e * at.s;
  };
  auto field = [=](HandBit bit) -> Field {
    return [=](V3 p) {
      V3 q = side(at.in(p));
      float d = handBit(q, style, bit) * at.s;
      if (bit == HandBit::Palm && cuff > 0) d = std::min(d, 1e9f);
      if (keepOut) d = std::max(d, -keepOut(p));
      return S{d, POLISH};
    };
  };
  V3 k0(0, 0.095f, -0.001f);
  float a0 = style.curl[0], a1 = a0 + style.curl[1], a2 = a1 + style.curl[2];
  V3 k1 = k0 + V3(0, std::cos(a0), std::sin(a0)) * 0.043f;
  V3 k2 = k1 + V3(0, std::cos(a1), std::sin(a1)) * 0.029f;
  V3 k3 = k2 + V3(0, std::cos(a2), std::sin(a2)) * 0.022f;
  Part palm;
  palm.name = tag + "Hand", palm.parent = parent, palm.pivot = world(V3());
  bounds(palm, {V3(-0.055f, -0.05f, -0.03f), V3(0.055f, 0.11f, 0.03f), V3(-0.055f, 0.11f, -0.03f), V3(0.055f, -0.05f, 0.03f), V3(-0.055f, -0.05f, 0.03f), V3(0.055f, 0.11f, -0.03f)}, 0.02f);
  palm.f = field(HandBit::Palm);
  Part nearRow;
  nearRow.name = tag + "Near", nearRow.parent = palm.name, nearRow.pivot = world(k0), nearRow.axis = hinge;
  bounds(nearRow, {k0 + V3(-0.045f, 0, 0), k0 + V3(0.045f, 0, 0), k1 + V3(-0.05f, 0, 0), k1 + V3(0.05f, 0, 0)}, 0.022f);
  nearRow.f = field(HandBit::Near);
  Part farRow;
  farRow.name = tag + "Far", farRow.parent = nearRow.name, farRow.pivot = world(k1), farRow.axis = hinge;
  bounds(farRow, {k1 + V3(-0.052f, 0, 0), k1 + V3(0.052f, 0, 0), k2 + V3(-0.055f, 0, 0), k2 + V3(0.055f, 0, 0), k3 + V3(-0.055f, 0, 0), k3 + V3(0.055f, 0, 0)}, 0.022f);
  farRow.f = field(HandBit::Far);
  Part thumb;
  thumb.name = tag + "Thumb", thumb.parent = palm.name;
  thumb.pivot = world(mix(V3(-0.052f, 0.048f, 0.010f), V3(-0.046f, 0.050f, 0.020f), style.thumb));
  thumb.axis = hinge;
  bounds(thumb, {V3(-0.09f, 0.04f, 0.0f), V3(0.0f, 0.12f, 0.065f), V3(-0.09f, 0.12f, 0.0f), V3(0.0f, 0.04f, 0.065f), V3(-0.09f, 0.04f, 0.065f), V3(0, 0.12f, 0)}, 0.018f);
  thumb.f = field(HandBit::Thumb);
  palm.detail = nearRow.detail = farRow.detail = thumb.detail = 1.5f;
  palm.tris = nearRow.tris = farRow.tris = thumb.tris = 1.7f;
  piece.parts.push_back(palm);
  piece.parts.push_back(nearRow);
  piece.parts.push_back(farRow);
  piece.parts.push_back(thumb);
  piece.marks[tag + "Wrist"] = palm.pivot;
  piece.marks[tag + "Grip"] = world(V3(0, 0.082f, 0.024f));
  piece.marks[tag + "PalmOut"] = norm(at.dir(V3(0, 0, 1)));
  piece.marks[tag + "Fingers"] = norm(at.dir(V3(0, 1, 0)));
}

// ------------------------------------------------------------------ hair, limbs, ornament

float strands(const Locks &l, float u, float y) {
  // Each lock swings on its own phase; inside a lock finer strands run parallel to its edge.
  float drift = l.wave * (std::sin(y * l.length + 1.3f * noise3(V3(u * 9, 0, 0), l.seed)) + 0.4f * std::sin(y * l.length * 2.1f + u * 30));
  float v = (u + drift) / l.width;
  float f = fract(v), id = std::floor(v);
  float crest = 1 - std::pow(std::fabs(2 * f - 1), 2.0f);
  float fine = 1 - std::pow(std::fabs(2 * fract(f * 3 + 0.2f * hash1((int)id, 1, 1, l.seed)) - 1), 2.0f);
  float h = 0.75f + 0.25f * hash1((int)id, 5, 2, l.seed);
  return h * crest * 0.72f + 0.28f * fine * crest;
}

static float limbAngle(V3 p, V3 a, V3 ax, float &t) {
  t = dot(p - a, ax);
  V3 q = alignY(ax).inv(p - a - ax * t);
  return std::atan2(q.x, q.z);
}

float sleeve(V3 p, V3 a, V3 b, float ra, float rb, float depth, int count, float twist, uint32_t seed) {
  float d = cone(p, a, b, ra, rb);
  if (d > 0.05f + depth) return d - depth;
  V3 ax = norm(b - a);
  float t, ang = limbAngle(p, a, ax, t), k = t / len(b - a);
  Folds f; f.count = count; f.sharp = 2.0f; f.wander = 0.5f; f.seed = seed;
  float h = hanging(f, ang + twist * k, k * 1.3f);
  float body = smooth(-0.35f, 0.35f, k) * (1 - 0.35f * smooth(0.85f, 1.1f, k));
  // Two or three slack rings where the sleeve bunches at the elbow.
  float w = std::sin(ang * 1.0f + seed) * 0.45f;
  float ring = smooth(0.55f, 0.95f, k) * pipe(k * 4.6f + w);
  return (d + depth * body * (1 - h) * 0.85f - 0.35f * depth * ring) * 0.72f;
}

S bellSleeve(V3 p, V3 elbow, V3 wrist, V3 down, float re, float flare, float droop, float depth, uint32_t seed) {
  V3 dir = norm(wrist - elbow);
  down = norm(down - dir * dot(down, dir));
  float L = len(wrist - elbow) - 0.030f;
  V3 end = elbow + dir * L;
  auto bell = [&](V3 q, float in) {
    float up = cone(q, elbow, end + dir * 0.03f, re - in, flare - in);
    float lo = cone(q, elbow + dir * 0.03f, end + dir * 0.03f + down * droop, re * 0.86f - in, flare * 0.62f - in);
    return smin(up, lo, 0.07f);
  };
  float d = bell(p, 0);
  if (d > 0.08f) return {d - 0.03f, STONE};
  float t, ang = limbAngle(p, elbow, dir, t), k = t / L;
  // Long folds running to the opening.
  float a = std::atan2(dot(p - elbow, cross(dir, down)), dot(p - elbow - dir * t, down));
  Folds f; f.count = 13; f.sharp = 2.0f; f.wander = 0.4f; f.seed = seed;
  float h = hanging(f, a, k * 0.8f);
  (void)ang;
  // The opening is cut slightly on the slant, the hanging side further back.
  float s = dot(p - elbow, down);
  float mouth = t - L + 0.35f * std::max(0.0f, s) * 0.5f;
  d += depth * smooth(-0.1f, 0.6f, k) * (1 - h) * (1 - 0.8f * smooth(-0.075f, -0.020f, mouth)) - 0.004f;
  int m = STONE;
  if (mouth > -0.026f) {
    d -= 0.0045f;
    if (mouth > -0.0125f || std::fabs(mouth + 0.0215f) < 0.0030f) m = METAL;
  }
  float out = smax(d * 0.74f, mouth, 0.007f);
  float hollow = smax(bell(p, 0.020f), -(t - L + 0.115f), 0.02f);
  out = scut(out, hollow, 0.006f);
  S res{out, m};
  // Tight under-sleeve with a row of rings, then the wrist.
  V3 cuff = wrist - dir * 0.022f;
  float under = cone(p, elbow, cuff, re * 0.62f, 0.0405f);
  under = std::max(under, dot(p - cuff, dir));
  under += 0.0022f * (1 - pipe(t / 0.0155f));
  res = uni(res, S{under * 0.9f, STONE});
  float band = std::max(std::fabs(dot(p - cuff, dir) + 0.006f) - 0.0085f, len(p - cuff - dir * dot(p - cuff, dir)) - 0.0455f);
  res = uni(res, S{band, METAL}, 0.002f);
  res = uni(res, S{capsule(p, cuff - dir * 0.05f, wrist, 0.0345f), POLISH});
  return res;
}

S wingSleeve(V3 p, V3 elbow, V3 wrist, V3 down, float re, float rw, float droop, uint32_t seed) {
  V3 dir = norm(wrist - elbow);
  down = norm(down - dir * dot(down, dir));
  V3 side = cross(dir, down);
  float L = len(wrist - elbow) - 0.030f;
  V3 q = p - elbow;
  float t = dot(q, dir), s = dot(q, down), w = dot(q, side);
  float arm = sleeve(p, elbow, elbow + dir * L, re, rw, 0.007f, 9, 0.7f, seed);
  if (arm > droop + 0.1f) return {arm - droop, STONE};
  arm = smax(arm, t - L, 0.005f);
  // The drape: grows from the elbow to the wrist, its hem a long curve.
  float k = sat((t + 0.02f) / (L + 0.02f));
  float hem = droop * (0.10f + 0.90f * std::pow(k, 0.62f)) * (1 - 0.10f * smooth(0.90f, 1.0f, k));
  float wave = 0.013f * std::sin(t * 58 + 1.5f * std::sin(s * 9 + seed)) + 0.006f * std::sin(t * 121 + s * 6);
  float ww = w - wave * smooth(0.02f, 0.14f, s);
  float th = 0.0135f + 0.020f * smooth(0.10f, 0.0f, s);
  float outline = std::max(std::max(t - (L - 0.004f), -0.035f - t), (s - hem) * 0.82f);
  outline = std::max(outline, -s);
  int m = STONE;
  float sheet = std::fabs(ww) - th;
  if (outline > -0.022f && s > 0.03f) {
    sheet -= 0.0028f;
    if (outline > -0.0075f || std::fabs(outline + 0.019f) < 0.0028f) m = METAL;
  }
  float d = smax(sheet * 0.72f, outline, 0.007f);
  S res = uni(S{arm, STONE}, S{d, m}, 0.012f);
  if (m == METAL && d < arm) res.m = METAL;
  V3 cuff = wrist - dir * 0.026f;
  float r = len(p - cuff - dir * dot(p - cuff, dir));
  float band = std::max(std::fabs(dot(p - cuff, dir) + 0.004f) - 0.0110f, r - rw - 0.006f);
  res = uni(res, S{band, METAL}, 0.002f);
  res = uni(res, S{capsule(p, cuff - dir * 0.05f, wrist, 0.0300f), POLISH});
  return res;
}

float crossPattee(V2 p, float waist) {
  V2 q(std::fabs(p.x), std::fabs(p.y));
  if (q.x > q.y) std::swap(q.x, q.y);
  // One arm: a wedge that widens in a curve towards its flat end.
  float t = sat(q.y);
  float half = waist + (0.46f - waist) * t * t;
  float slope = 2 * (0.46f - waist) * t;
  float side = (q.x - half) / std::sqrt(1 + slope * slope);
  return std::max(side, q.y - 1.0f);
}
