// The rook: a round tower of dressed blocks on a chess base. Three drums that can turn against each
// other, slits for eyes, an iron portcullis for a mouth, and behind it an iron ram.
#include "../common.h"

namespace {

const Base base(0.460f, 0.345f, 0.298f);

const float CUT1 = 0.836f, CUT2 = 1.120f;  // where the drums part (both on a joint between courses)
const Curve wallR{{0.300f, 0.352f}, {0.38f, 0.338f}, {0.55f, 0.312f}, {0.80f, 0.296f}, {1.00f, 0.290f}, {1.14f, 0.290f}};

/** Dressed blocks: joints, slightly uneven faces, tool marks. Returns how far the face stands back. */
float masonry(float a, float y, float R, int n, float h, float y0, uint32_t seed, float &joint) {
  float v = (y - y0) / h, row = std::floor(v);
  float u = a / TAU * n + 0.5f * (std::fabs(std::fmod(row, 2.0f)) > 0.5f ? 1.0f : 0.0f) + 0.18f * (hash1((int)row, 1, 1, seed) - 0.5f);
  float col = std::floor(u);
  int id = (int)(col - n * std::floor(col / n));
  float du = std::min(fract(u), 1 - fract(u)) * (TAU * R / n), dv = std::min(fract(v), 1 - fract(v)) * h;
  // Rounded arrises: the joint is a V with a flat bottom.
  float e = -std::log(std::exp(-du * 260) + std::exp(-dv * 260)) / 260;
  joint = std::max(e, 0.0f);
  float back = 0.0105f * sq(1 - sat(joint / 0.0135f));
  back += 0.0070f * hash1(id, (int)row, 3, seed);
  // Each face is slightly tilted.
  back += 0.006f * (hash1(id, (int)row, 5, seed) - 0.5f) * (fract(u) - 0.5f) + 0.006f * (hash1(id, (int)row, 6, seed) - 0.5f) * (fract(v) - 0.5f);
  V3 q(u * 7.0f, v * 7.0f, id * 1.7f + row);
  back += 0.0022f * (0.5f + 0.5f * noise3(q, seed + 9));
  // A corner knocked off here and there.
  if (hash1(id, (int)row, 8, seed) > 0.80f) {
    float cx = fract(u) - (hash1(id, (int)row, 9, seed) > 0.5f ? 1.0f : 0.0f), cy = fract(v) - (hash1(id, (int)row, 10, seed) > 0.5f ? 1.0f : 0.0f);
    float r = len(V2(cx * TAU * R / n, cy * h));
    back += 0.012f * smooth(0.036f, 0.010f, r);
  }
  return back;
}

/** Outline of the gate in the xy plane: a pointed arch. Negative inside. */
float gateShape(float x, float y, float grow) {
  const float w = 0.118f, foot = 0.352f, spring = 0.585f;
  float ax = std::fabs(x);
  if (y < spring) return std::max(ax - w, foot - y) - grow;
  float R = 0.236f;  // two arcs struck from the opposite springers
  return len(V2(ax + (R - w), y - spring)) - R - grow;
}

S foot(V3 p) {
  S b = base(p);
  float r = len(V2(p.x, p.z));
  if (p.y > 0.42f) return {std::min(b.d, p.y - 0.352f), POLISH};
  if (r > 0.45f) return b;
  float a = bearing(p), j;
  // A course of heavy battered blocks that belongs to the base.
  float d = r - wallR(p.y) - 0.016f + 0.10f * (p.y - 0.30f) + masonry(a, p.y, 0.35f, 16, 0.10f, 0.270f, 7, j) * 0.8f;
  d = smax(d * 0.9f, std::max(p.y - 0.352f, 0.120f - p.y), 0.006f);
  // The sill of the gate is worn into a channel by the ram.
  float sill = std::max(std::max(std::fabs(p.x) - 0.110f, 0.342f - p.y), -p.z);
  d = std::max(d, -sill);
  return uni(b, S{d, STONE}, 0.004f);
}

float slit(float x, float y) {  // a cross-shaped loop, wider at the foot
  float ax = std::fabs(x);
  float up = std::max(ax - 0.0095f - 0.0035f * sat(-y / 0.08f), std::fabs(y) - 0.088f);
  float bar = std::max(std::fabs(y - 0.022f) - 0.0090f, ax - 0.036f);
  float foot = len(V2(x, y + 0.090f)) - 0.0185f;
  return std::min(std::min(up, bar), foot);
}

S drum(V3 p) {
  float r = len(V2(p.x, p.z)), a = bearing(p);
  float R = wallR(p.y), j;
  float d = r - R;
  if (std::fabs(d) < 0.08f) d += masonry(a, p.y, 0.30f, 14, 0.0945f, 0.3635f, 11, j);
  d *= 0.92f;
  d = smax(d, p.y - CUT1 + 0.0015f, 0.004f);
  d = smax(d, 0.3535f - p.y, 0.004f);
  int m = STONE;
  // Gate: a deep reveal in three steps with an iron-bound arch.
  if (p.z > 0) {
    float zc = p.z;
    float g = gateShape(p.x, p.y, 0);
    float ring = std::max(std::fabs(g - 0.034f) - 0.034f, std::max(0.18f - zc, zc - 0.330f));
    // Voussoirs.
    float aa = std::atan2(p.x, p.y - 0.50f) / 0.255f;
    ring += 0.0045f * groove(aa + 0.5f, 0.07f);
    ring = std::max(ring, 0.355f - p.y);
    S s{smin(d, ring * 0.9f, 0.004f), ring < d ? POLISH : STONE};
    float lip = std::max(std::fabs(g - 0.0085f) - 0.0065f, std::max(0.18f - zc, zc - 0.3385f));
    s = uni(s, S{std::max(lip, 0.355f - p.y), METAL});
    d = s.d, m = s.m;
  }
  // The hollow the ram lives in.
  float g = gateShape(p.x, p.y, 0);
  float cave = std::max(g, std::max(-0.255f - p.z, -0.5f + 0.0f));
  d = std::max(d, -cave);
  // Slot in the roof of the arch that the portcullis runs in.
  float slot = std::max(std::max(std::fabs(p.x) - 0.128f, std::fabs(p.z - 0.236f) - 0.0165f), 0.36f - p.y);
  d = std::max(d, -std::max(slot, p.y - 0.832f));
  return {d, m};
}

S eyes(V3 p) {  // the drum with the loops, which looks about
  float r = len(V2(p.x, p.z)), a = bearing(p);
  float j;
  float d = r - wallR(p.y);
  if (std::fabs(d) < 0.08f) d += masonry(a, p.y, 0.30f, 14, 0.0945f, 0.3635f, 11, j);
  d *= 0.92f;
  d = smax(d, p.y - CUT2 + 0.0015f, 0.004f);
  d = smax(d, CUT1 + 0.0015f - p.y, 0.004f);
  int m = STONE;
  // Six loops, set in smooth frames; the two in front are the eyes.
  float n = 6, off = PI / 6;
  float s = std::round((a - off) / (TAU / n));
  float at = s * TAU / n + off;
  V3 q = turnY(p, -at);
  float x = q.x, y = p.y - 0.992f;
  float frame = extrude(std::max(std::fabs(x) - 0.056f, std::fabs(y) - 0.112f), q.z - 0.262f, 0.0375f, 0.006f);
  if (frame < d) m = POLISH;
  d = smin(d, frame, 0.004f);
  float hole = slit(x, y);
  // Splayed outward so the slit reads from afar.
  hole -= 0.016f * smooth(0.268f, 0.300f, q.z);
  float deep = std::max(hole, 0.150f - q.z);
  d = std::max(d, -deep);
  if (deep > -0.002f && q.z < 0.272f && q.z > 0.15f && hole < 0.004f) m = EYE;
  if (std::fabs(q.z - 0.150f) < 0.004f && hole < 0.0f) m = EYE;
  return {d, m};
}

S crown(V3 p) {
  float r = len(V2(p.x, p.z)), a = bearing(p);
  // Neck course with a metal ring.
  float d = smax(r - 0.283f, std::fabs(p.y - 1.150f) - 0.0285f, 0.006f);
  S out{d, STONE};
  V3 t(p.x, p.y - 1.138f, p.z);
  out = uni(out, S{torus(t, 0.290f, 0.0155f), METAL});
  // Corbels: three stepped rolls each, with pointed arches between.
  const float N = 18;
  float s = std::round(a / (TAU / N));
  V3 q = turnY(p, -s * TAU / N);
  float cor = 1e9f;
  for (int i = 0; i < 3; i++) {
    float yy = 1.186f + i * 0.041f, reach = 0.305f + 0.032f * i;
    float c = std::max(std::fabs(q.x) - 0.0245f, std::max(-q.z + 0.20f, std::max(yy - 0.0215f - q.y, q.y - yy - 0.0215f)));
    float roll = std::max(len(V2(q.y - yy - 0.004f, q.z - reach + 0.0215f)) - 0.0235f, std::fabs(q.x) - 0.0245f);
    c = std::max(c, q.z - reach + 0.0215f);
    cor = std::min(cor, std::min(c, roll));
  }
  out = uni(out, S{cor * 0.95f, POLISH}, 0.003f);
  // Core behind the corbels.
  out = uni(out, S{std::max(r - 0.292f, std::fabs(p.y - 1.23f) - 0.09f), STONE});
  // Parapet drum.
  const float Rp = 0.394f;
  float j;
  float wall = r - Rp;
  if (std::fabs(wall) < 0.06f && p.y > 1.27f) wall += 0.75f * masonry(a, p.y, Rp, 18, 0.0880f, 1.3870f, 23, j);
  float y0 = 1.272f, y1 = 1.470f;
  float par = smax(wall * 0.92f, std::max(y0 - p.y, p.y - y1), 0.008f);
  // Arches under it, struck between the corbels.
  float sh = std::round(a / (TAU / N) - 0.5f) + 0.5f;
  V3 k = turnY(p, -sh * TAU / N);
  float ar = std::max(len(V2(std::fabs(k.x) + 0.014f, k.y - 1.272f)) - 0.0600f, -(k.z - 0.292f));
  par = std::max(par, -ar);
  // Hollow top with a flagged floor.
  float well = std::max(r - 0.292f, 1.430f - p.y);
  float flag = groove(p.x / 0.115f, 0.05f) + groove(p.z / 0.115f + 0.5f * std::floor(p.x / 0.115f), 0.05f);
  par = smax(par, -(well + 0.004f * sat(flag)), 0.006f);
  out = uni(out, S{par, STONE}, 0.004f);
  // String course under the merlons.
  float string = torus(V3(p.x, p.y - 1.462f, p.z), Rp + 0.002f, 0.0150f);
  out = uni(out, S{string, METAL});
  // Six merlons with weathered caps and a loop in each.
  const float M = 6;
  float ms = std::round(a / (TAU / M));
  float da = a - ms * TAU / M;
  V3 w = turnY(p, -ms * TAU / M);
  float half = rad(19.5f);
  float sideCut = std::fabs(da) * r - half * r;
  float body = std::max(std::fabs(r - 0.344f) - 0.0500f, sideCut);
  float mj = 1;
  if (std::fabs(body) < 0.05f) body += 0.6f * masonry(a, p.y, Rp, 18, 0.0880f, 1.3870f, 23, mj);
  float mer = smax(body * 0.92f, std::max(1.455f - p.y, p.y - 1.664f), 0.006f);
  mer = std::max(mer, -std::max(std::max(std::fabs(w.x) - 0.0095f, std::fabs(p.y - 1.560f) - 0.052f), 0.25f - w.z));
  mer = std::max(mer, -std::max(std::max(std::fabs(w.x) - 0.0270f, std::fabs(p.y - 1.572f) - 0.0085f), 0.25f - w.z));
  out = uni(out, S{mer, STONE});
  float capH = p.y - 1.664f;
  float cap = std::max(std::fabs(r - 0.344f) - 0.0640f, std::fabs(da) * r - half * r - 0.014f);
  float roof = capH - 0.050f + 0.62f * std::max(std::fabs(r - 0.344f) - 0.006f, 0.0f);
  cap = smax(smax(cap, -capH, 0.004f), roof * 0.85f, 0.006f);
  out = uni(out, S{cap, POLISH});
  return out;
}

S portcullis(V3 p) {
  // Bars and rails with spiked feet, a little smaller than its slot.
  float x = p.x, y = p.y, z = p.z - 0.236f;
  float n = 0.0465f;
  float cx = std::round(x / n) * n;
  cx = clampf(cx, -2 * n, 2 * n);
  float top = 0.800f - 0.55f * std::fabs(cx);
  float bars = std::max(std::max(std::fabs(x - cx) - 0.0085f, std::fabs(z) - 0.0095f), std::max(0.392f - y, y - top));
  float spike = std::max(std::fabs(x - cx) + std::fabs(z) * 0.8f - 0.0115f * sat((y - 0.356f) / 0.040f), std::max(y - 0.396f, 0.356f - y));
  float ry = std::round((y - 0.42f) / 0.074f);
  ry = clampf(ry, 0, 4);
  float yy = 0.42f + ry * 0.074f;
  float wide = std::min(0.118f, (0.800f - yy) * 1.7f);
  float rails = std::max(std::max(std::fabs(y - yy) - 0.0080f, std::fabs(z - 0.006f) - 0.0085f), std::fabs(x) - wide);
  S out{std::min(bars, spike * 0.8f), IRON};
  out = uni(out, S{rails, IRON});
  // Rivets at the crossings.
  if (std::fabs(cx) < wide) out = uni(out, S{ellipsoid(V3(x - cx, y - yy, z - 0.0155f), V3(0.0085f, 0.0085f, 0.0060f)), METAL});
  return out;
}

S ram(V3 p) {
  // Beam along z, a ram's head cast in iron on the end. Axis at height 0.52.
  V3 q = p - V3(0, 0.520f, 0);
  float ax = std::fabs(q.x);
  float rr = len(V2(q.x, q.y));
  float an = std::atan2(q.x, q.y);
  float oct = rr * std::cos(std::fabs(fract(an / TAU * 8 + 0.5f) - 0.5f) / 8 * TAU);
  float beam = std::max(oct - 0.0600f, std::max(q.z - 0.060f, -0.245f - q.z));
  S out{beam, IRON};
  for (float z : {-0.215f, -0.120f, -0.025f}) {
    out = uni(out, S{std::max(oct - 0.0670f, std::fabs(q.z - z) - 0.0125f), METAL});
  }
  // Skull: a long wedge.
  V3 m(ax, q.y, q.z);
  float sk = ellipsoid(q - V3(0, 0.020f, 0.085f), V3(0.066f, 0.072f, 0.082f));
  sk = smin(sk, cone(q, V3(0, 0.012f, 0.090f), V3(0, -0.046f, 0.192f), 0.056f, 0.034f), 0.03f);
  // Heavy brow and flat nose.
  sk = smin(sk, cone(m, V3(0.010f, 0.056f, 0.128f), V3(0.050f, 0.048f, 0.105f), 0.018f, 0.014f), 0.012f);
  sk = smin(sk, ellipsoid(q - V3(0, -0.004f, 0.158f), V3(0.024f, 0.034f, 0.045f)), 0.02f);
  sk = scut(sk, ellipsoid(m - V3(0.043f, 0.024f, 0.135f), V3(0.014f, 0.012f, 0.018f)), 0.006f);
  sk = scut(sk, ellipsoid(m - V3(0.016f, -0.040f, 0.216f), V3(0.0075f, 0.006f, 0.014f)), 0.006f);
  sk = scut(sk, std::max(std::fabs(q.y + 0.062f + 0.10f * (q.z - 0.19f)) - 0.0035f, 0.150f - q.z), 0.005f);
  out = uni(out, S{sk * 0.9f, IRON}, 0.012f);
  out = uni(out, S{sphere(m - V3(0.041f, 0.024f, 0.127f), 0.0105f), EYE});
  // Horns: a full turn, ringed, tips forward.
  float horn = 1e9f;
  for (int i = 0; i <= 26; i++) {
    float t = i / 26.0f, ang = rad(100.0f) + t * rad(395.0f);
    float R = 0.062f - 0.022f * t;
    V3 c(0.052f + 0.036f * t, 0.020f + R * std::sin(ang), 0.062f + R * std::cos(ang));
    horn = smin(horn, sphere(m - c, 0.0265f - 0.0180f * t + 0.0018f * std::cos(i * PI)), 0.007f);
  }
  out = uni(out, S{horn * 0.9f, METAL}, 0.004f);
  return out;
}

}  // namespace

Piece makeRook() {
  Piece k;
  k.name = "rook";
  k.height = 1.72f;
  k.radius = 0.46f;
  k.face = {0, 0.85f, 0.1f};
  k.faceSize = 0.95f;
  Part root{"root", "", {0, 0, 0}, {-0.47f, 0, -0.47f}, {0.47f, 0.41f, 0.47f}, foot};
  Part dr{"drum", "root", {0, 0.355f, 0}, {-0.375f, 0.345f, -0.375f}, {0.375f, 0.875f, 0.375f}, drum};
  Part ey{"eyes", "drum", {0, CUT1, 0}, {-0.32f, 0.830f, -0.32f}, {0.32f, 1.125f, 0.32f}, eyes};
  Part cr{"crown", "eyes", {0, CUT2, 0}, {-0.42f, 1.115f, -0.42f}, {0.42f, 1.725f, 0.42f}, crown};
  Part gt{"gate", "drum", {0, 0.60f, 0.236f}, {-0.135f, 0.345f, 0.215f}, {0.135f, 0.815f, 0.265f}, portcullis};
  Part rm{"ram", "drum", {0, 0.520f, 0}, {-0.135f, 0.42f, -0.255f}, {0.135f, 0.62f, 0.235f}, ram};
  rm.tris = 1.6f, rm.detail = 1.2f, gt.tris = 1.3f;
  k.parts = {root, dr, ey, cr, gt, rm};
  k.marks["ram"] = {0, 0.500f, 0.225f};
  k.marks["eyes"] = {0, 0.99f, 0.29f};
  k.marks["top"] = {0, 1.70f, 0};
  return k;
}
