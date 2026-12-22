// The knight: a war horse. Head and arched neck are the chess piece; below them a barded chest and
// two forelegs stand against the column, ready to come free.
#include "../common.h"

namespace {

const Base base(0.460f, 0.300f, 0.360f);

const Curve bodyR{{0.320f, 0.345f}, {0.42f, 0.322f}, {0.60f, 0.292f}, {0.80f, 0.276f}, {0.95f, 0.258f}, {1.05f, 0.232f}, {1.13f, 0.196f}, {1.20f, 0.170f}};

// Forelegs, left side.
const V3 HIP(0.132f, 0.905f, 0.170f), KNEE(0.128f, 0.635f, 0.262f), FETLOCK(0.124f, 0.432f, 0.254f), HOOF(0.124f, 0.292f, 0.300f);
// Neck: a bow in the middle plane, (z, y).
const V2 NA(0.020f, 0.900f), NB(-0.200f, 1.385f), NC(0.030f, 1.700f);
const V3 NECKJ(0, 1.010f, -0.035f);
// Head: poll, then the nose axis runs forward and down.
const V3 POLL(0, 1.775f, 0.062f);
const float HL = 0.585f, PITCH = rad(50.0f);
const V3 HEADJ(0, 1.730f, 0.045f);

/** Head space: x sideways, y dorsal, z along the nose from poll (0) to lips (1). */
V3 toHead(V3 p) {
  V3 q = p - POLL;
  float c = std::cos(PITCH), s = std::sin(PITCH);
  return V3(q.x, q.z * s + q.y * c, q.z * c - q.y * s) / HL;
}
V3 fromHead(V3 h) {
  h = h * HL;
  float c = std::cos(PITCH), s = std::sin(PITCH);
  return V3(h.x, h.y * c - h.z * s, h.y * s + h.z * c) + POLL;
}

float legShape(V3 p) {
  float d = cone(p, HIP, KNEE, 0.082f, 0.052f);
  d = std::min(d, cone(p, KNEE, FETLOCK, 0.048f, 0.040f));
  return std::min(d, cone(p, FETLOCK, HOOF, 0.040f, 0.060f));
}

/** Nearest point on the neck's bow: returns t, signed offset across it (positive in front), and lateral x. */
void neckFrame(V3 p, float &t, float &s) {
  V2 q(p.z, p.y);
  float best = 1e9f;
  t = 0;
  auto at = [&](float u) { float v = 1 - u; return NA * (v * v) + NB * (2 * u * v) + NC * (u * u); };
  for (int i = -3; i <= 14; i++) {
    float u = i / 11.0f;
    V2 c = at(u) - q;
    if (dot(c, c) < best) best = dot(c, c), t = u;
  }
  float step = 1 / 22.0f;
  for (int i = 0; i < 11; i++, step *= 0.5f)
    for (float e : {-step, step}) {
      V2 c = at(t + e) - q;
      if (dot(c, c) < best) best = dot(c, c), t = t + e;
    }
  V2 tan = (NB - NA) * (2 * (1 - t)) + (NC - NB) * (2 * t);
  tan = tan * (1 / len(tan));
  V2 off = q - at(t);
  // Forward normal: tangent turned towards +z.
  s = off.x * tan.y - off.y * tan.x;
}

const Curve neckFront{{-0.2f, 0.250f}, {0.0f, 0.215f}, {0.25f, 0.178f}, {0.55f, 0.138f}, {0.80f, 0.112f}, {1.0f, 0.098f}, {1.2f, 0.08f}};
const Curve neckBack{{-0.2f, 0.215f}, {0.0f, 0.195f}, {0.25f, 0.165f}, {0.55f, 0.138f}, {0.80f, 0.120f}, {1.0f, 0.100f}, {1.2f, 0.08f}};
const Curve neckSide{{-0.2f, 0.190f}, {0.0f, 0.168f}, {0.25f, 0.132f}, {0.55f, 0.103f}, {0.80f, 0.086f}, {1.0f, 0.076f}, {1.2f, 0.06f}};

S body(V3 p) {
  S b = base(p);
  if (p.y > 1.26f) return {std::min(b.d, p.y - 1.22f), STONE};
  float ax = std::fabs(p.x);
  V3 m(ax, p.y, p.z);
  // Column under the cloth, a little longer than it is wide.
  V3 c(p.x / 0.94f, p.y, (p.z + 0.028f) / 1.04f);
  float a = std::atan2(c.x, c.z), aa = std::fabs(a);
  float col = (len(V2(c.x, c.z)) - bodyR(p.y)) * 0.94f;
  if (col > 0.30f) return uni(b, S{col - 0.20f, STONE});
  // Horse: breast, shoulders, withers.
  float d = ellipsoid(p - V3(0, 0.930f, 0.090f), V3(0.188f, 0.220f, 0.185f));
  d = smin(d, ellipsoid(turnX(m - V3(0.086f, 0.955f, 0.198f), 0.30f), V3(0.086f, 0.125f, 0.088f)), 0.035f);
  d = smin(d, ellipsoid(turnX(m - V3(0.150f, 0.975f, 0.040f), -0.40f), V3(0.062f, 0.190f, 0.120f)), 0.045f);
  d = smin(d, ellipsoid(p - V3(0, 1.000f, -0.060f), V3(0.168f, 0.185f, 0.190f)), 0.05f);
  d = scut(d, capsule(p, V3(0, 1.02f, 0.300f), V3(0, 0.800f, 0.300f), 0.006f), 0.034f);
  d = smin(d, ellipsoid(p - V3(0, 0.62f, 0.02f), V3(0.180f, 0.42f, 0.200f)), 0.06f);
  float legs = legShape(m) - 0.004f;
  d = bedded(d, std::max(legs, 0.100f - len(m - HIP)), 0.012f);
  S out{d, POLISH};
  // Caparison: the horse's cloth, open in front, quilted above and hanging in folds below.
  float open = rad(mix(46.0f, 62.0f, smooth(0.45f, 0.98f, p.y)));
  float edge = (open - aa) * 0.30f;
  Folds f; f.count = 16; f.wander = 0.35f; f.sharp = 2.2f; f.seed = 131;
  float t = smooth(0.86f, 0.36f, p.y);
  float cloth = col - 0.010f + 0.034f * t * (1 - hanging(f, a, p.y)) * smooth(0.0f, 0.08f, -edge) - 0.008f * t;
  int mm = STONE;
  // Quilting with a stud at every crossing.
  float q0 = smooth(0.72f, 0.80f, p.y) * smooth(1.10f, 1.05f, p.y);
  float u = a / TAU * 28, v = p.y / 0.066f;
  float g1 = std::fabs(fract(u + v * 0.5f) - 0.5f), g2 = std::fabs(fract(u - v * 0.5f) - 0.5f);
  float line = std::max(sat(1 - (0.5f - g1) / 0.13f), sat(1 - (0.5f - g2) / 0.13f));
  cloth += 0.0070f * line * line * q0;
  float cross = len(V2(0.5f - g1, 0.5f - g2));
  if (q0 > 0.6f && cross < 0.19f) cloth -= 0.0075f * std::sqrt(1 - sq(cross / 0.19f)), mm = METAL;
  // Band between the two, with a running wave.
  float bandY = p.y - 0.735f;
  if (std::fabs(bandY) < 0.036f) {
    float w = 0.013f * std::sin(a / TAU * TAU * 14);
    cloth = col - 0.016f;
    if (std::fabs(bandY) > 0.0265f) mm = METAL, cloth -= 0.0035f;
    else if (std::fabs(bandY - w) < 0.0060f) cloth -= 0.0045f, mm = METAL;
  }
  // Dagged hem: long tongues with metal lips.
  float n = 20, h = a / TAU * n, hx = std::fabs(2 * fract(h) - 1);
  float hem = 0.352f + 0.052f * std::pow(hx, 2.2f);
  float low = hem - p.y;
  if (low > -0.014f && low < 0.02f) mm = METAL, cloth -= 0.003f;
  // Front edge.
  if (edge > -0.028f) {
    cloth = std::min(cloth, col - 0.014f);
    cloth -= 0.004f;
    if (edge > -0.0095f || std::fabs(edge + 0.0235f) < 0.0035f) mm = METAL;
  }
  float cl = smax(cloth, -(col + 0.030f), 0.006f) * 0.72f;
  cl = smax(cl, edge, 0.008f);
  cl = smax(cl, low * 0.8f, 0.006f);
  cl = std::max(cl, p.y - 1.180f);
  cl = std::max(cl, -std::max(legs - 0.004f, 0.05f - p.z));
  out = uni(out, S{cl, mm});
  // Peytral: a strap of plates across the breast.
  float strapY = p.y - (0.915f + 0.42f * ax * ax * 2.2f);
  float skin = d;
  if (p.z > -0.02f && std::fabs(strapY) < 0.045f) {
    float su = p.x / 0.052f;
    float plate = 0.012f - 0.004f * groove(su + 0.5f, 0.10f);
    float st = std::max(skin - plate, std::fabs(strapY) - 0.030f);
    float boss = std::sqrt(sq((su - std::round(su)) * 0.052f) + sq(strapY));
    st -= 0.007f * std::sqrt(sat(1 - sq(boss / 0.0165f)));
    out = uni(out, S{st * 0.8f, METAL});
  }
  // Collar where the neck rises: low on the breast, high on the withers.
  V3 r = turnX(p - V3(0, 1.095f, -0.028f), -0.34f);
  float ra = std::atan2(r.x, r.z);
  float cr = torusE(r, V2(0.168f, 0.216f), 0.0300f);
  float cu = 2 * fract(ra / TAU * 30) - 1;
  cr += 0.0085f * (1 - std::sqrt(std::max(0.0f, 1 - 0.94f * cu * cu)));
  // The cloth is cut to the same slant.
  out.d = smax(out.d, r.y - 0.012f, 0.012f);
  float plug = ellipsoid(p - V3(0, 1.010f, -0.035f), V3(0.150f, 0.150f, 0.185f));
  out = uni(out, S{plug, STONE});
  out = uni(out, S{cr * 0.85f, POLISH});
  out = uni(out, S{torusE(r + V3(0, 0.036f, 0), V2(0.184f, 0.232f), 0.0175f), METAL});
  out = uni(out, S{torusE(r - V3(0, 0.034f, 0), V2(0.160f, 0.207f), 0.0165f), METAL});
  // Tail down the back.
  if (p.z < 0) {
    float ty = p.y;
    float tw = mix(0.034f, 0.074f, smooth(0.98f, 0.70f, ty)) * mix(0.35f, 1.0f, smooth(0.40f, 0.60f, ty));
    float zc = -(bodyR(ty) * 1.04f + 0.026f) - 0.012f * smooth(1.0f, 0.75f, ty);
    float th = 0.044f;
    float qx = p.x / tw, qz = (p.z - zc) / th;
    float tl = (std::sqrt(qx * qx + qz * qz) - 1) * std::min(tw, th);
    float uu = qx * 0.062f + 0.013f * std::sin(ty * 15);
    float x = 2 * fract(uu / 0.030f) - 1;
    tl += 0.0095f * (1 - std::sqrt(std::max(0.0f, 1 - 0.96f * x * x))) + 0.002f * (0.5f - 0.5f * std::cos(TAU * 3 * fract(uu / 0.030f)));
    tl = std::max(tl, std::max(0.398f + 0.018f * x * x - ty, ty - 0.985f));
    if (std::fabs(tl) < 0.2f) out = uni(out, S{tl * 0.62f, STONE}, 0.004f);
    V3 k(p.x, ty - 0.935f, p.z - zc);
    out = uni(out, S{ellipsoid(k, V3(0.048f, 0.018f, 0.054f)), METAL});
  }
  return uni(b, out);
}

S neck(V3 p) {
  float t, s;
  neckFrame(p, t, s);
  float ax = std::fabs(p.x);
  float fr = neckFront(t), bk = neckBack(t), sd = neckSide(t);
  float a = s > 0 ? fr : bk;
  // The crest is narrower than the throat.
  float w = sd * (1 - 0.34f * smooth(0.0f, 1.0f, -s / bk));
  float l = std::sqrt(sq(s / a) + sq(ax / w));
  float d = (l - 1) * std::min(a, w);
  // Ends of the bow.
  V2 q(p.z, p.y);
  float lo = dot(q - V2(-0.010f, 0.945f), V2(0.20f, -0.98f));
  float hi = dot(q - V2(0.060f, 1.765f), V2(0.62f, 0.78f));
  d = smax(d, lo, 0.05f);
  d = smax(d, hi, 0.08f);
  // The long muscle, the groove of the throat, creases where it bends to the head.
  float mus = s - mix(0.045f, -0.010f, t);
  d -= 0.012f * std::exp(-sq(mus / 0.050f)) * smooth(0.0f, 0.3f, ax / w);
  d += 0.012f * std::exp(-sq((s - mix(0.125f, 0.070f, t)) / 0.017f)) * smooth(0.25f, 0.6f, ax / w) * smooth(-0.1f, 0.1f, t);
  if (t > 0.60f && s > 0) {
    float cr = (t - 0.66f) / 0.105f;
    d += 0.0075f * (1 - pipe(cr)) * smooth(0.02f, 0.08f, s) * smooth(0.60f, 0.70f, t);
  }
  // Veins, faint.
  S out{d * 0.86f, POLISH};
  // Hogged mane: a stiff crest cut in tufts.
  float up = -s - bk;  // height above the crest
  float tuft = t * 13.0f, tx = 2 * fract(tuft + 9.0f * up * 0.6f) - 1;
  float height = 0.074f + 0.018f * smooth(0.0f, 0.5f, t) - 0.020f * sq(tx) - 0.030f * smooth(0.95f, 1.25f, t) - 0.055f * smooth(0.10f, -0.10f, t);
  float th = 0.0300f - 0.10f * std::max(up, 0.0f);
  float strand = 0.0055f * (1 - pipe((tuft * 4 + 20 * up))) + 0.0045f * sq(tx) * sq(tx);
  float mane = smax(ax - th + strand, up - height, 0.010f);
  mane = std::max(mane, -up - 0.035f);
  mane = std::max(mane, std::max(-0.045f - t, t - 1.17f));
  out = uni(out, S{mane * 0.70f, METAL});
  // Plaited band along the foot of the mane.
  float br = std::sqrt(sq(up - 0.002f) + sq(ax - 0.034f)) - 0.0095f + 0.0025f * std::cos(t * 160);
  br = std::max(br, std::max(-0.02f - t, t - 1.10f));
  out = uni(out, S{br * 0.8f, METAL}, 0.003f);
  out.d = std::max(out.d, lo - 0.012f);
  return out;
}

// ------------------------------------------------------------------ head

const Curve topL{{-0.10f, 0.085f}, {0.0f, 0.150f}, {0.12f, 0.185f}, {0.28f, 0.190f}, {0.45f, 0.160f}, {0.65f, 0.128f}, {0.82f, 0.116f}, {0.92f, 0.104f}, {0.98f, 0.070f}, {1.01f, 0.030f}};
const Curve botL{{-0.10f, -0.09f}, {0.10f, -0.110f}, {0.35f, -0.090f}, {0.55f, -0.062f}, {0.75f, -0.052f}, {0.90f, -0.062f}, {0.97f, -0.050f}, {1.01f, -0.020f}};
const Curve wide{{-0.10f, 0.070f}, {0.0f, 0.112f}, {0.15f, 0.158f}, {0.30f, 0.168f}, {0.44f, 0.130f}, {0.60f, 0.096f}, {0.75f, 0.086f}, {0.87f, 0.100f}, {0.95f, 0.082f}, {1.01f, 0.040f}};
const Curve jawL{{-0.04f, -0.14f}, {0.06f, -0.235f}, {0.18f, -0.275f}, {0.30f, -0.255f}, {0.45f, -0.192f}, {0.60f, -0.156f}, {0.76f, -0.138f}, {0.87f, -0.150f}, {0.94f, -0.132f}, {0.975f, -0.090f}};
const Curve jawW{{-0.04f, 0.095f}, {0.10f, 0.135f}, {0.25f, 0.130f}, {0.42f, 0.086f}, {0.62f, 0.062f}, {0.78f, 0.056f}, {0.88f, 0.066f}, {0.95f, 0.050f}, {0.975f, 0.030f}};

float section(float u, float v, float x, const Curve &top, const Curve &bot, const Curve &w, float n) {
  float t = top(u), b = bot(u), c = (t + b) * 0.5f, h = std::max((t - b) * 0.5f, 0.01f), ww = w(u);
  float l = std::pow(std::pow(std::fabs(v - c) / h, n) + std::pow(x / ww, n), 1.0f / n);
  return (l - 1) * std::min(h, ww);
}

S skull(V3 p) {
  V3 h = toHead(p);
  float x = std::fabs(h.x), v = h.y, u = h.z;
  V3 m(x, v, u);
  float d = section(u, v, x, topL, botL, wide, 2.5f);
  d = smax(d, std::max(-0.105f - u, u - 1.005f), 0.03f);
  if (d > 0.4f) return {(d - 0.25f) * HL, POLISH};
  // Flat plane down the front of the face.
  // Cheek: the big plate of the jaw muscle.
  d = smin(d, ellipsoid(m - V3(0.092f, -0.105f, 0.165f), V3(0.066f, 0.158f, 0.175f)), 0.045f);
  // Ridge from the eye down the face, hollow above and below it.
  d = smin(d, cone(m, V3(0.142f, 0.028f, 0.340f), V3(0.090f, -0.004f, 0.640f), 0.030f, 0.016f), 0.035f);
  d = scut(d, ellipsoid(m - V3(0.142f, 0.100f, 0.520f), V3(0.045f, 0.045f, 0.170f)), 0.055f);
  d = scut(d, ellipsoid(m - V3(0.150f, -0.070f, 0.500f), V3(0.050f, 0.040f, 0.150f)), 0.050f);
  // Nasal bones: a soft keel.
  d = smin(d, cone(h, V3(0, 0.140f, 0.42f), V3(0, 0.084f, 0.82f), 0.045f, 0.036f), 0.03f);
  // Temple hollow over the eye.
  d = scut(d, ellipsoid(m - V3(0.130f, 0.165f, 0.150f), V3(0.045f, 0.040f, 0.070f)), 0.05f);
  // Eye: ball, heavy lids, an angry brow.
  V3 e = m - V3(0.142f, 0.082f, 0.290f);
  d = scut(d, ellipsoid(e - V3(0.026f, 0, 0), V3(0.038f, 0.046f, 0.070f)), 0.018f);
  float ball = ellipsoid(e, V3(0.040f, 0.043f, 0.052f));
  int mat = POLISH;
  float pr = std::sqrt(sq(e.y - 0.002f) + sq(e.z - 0.010f));
  if (e.x > 0) {
    ball += 0.010f * (1 - smooth(0.012f, 0.018f, pr));
    ball += 0.004f * (1 - sat(std::fabs(pr - 0.030f) / 0.004f));
  }
  float up = std::max(ellipsoid(e, V3(0.049f, 0.052f, 0.066f)), -(e.y - 0.016f - 0.20f * e.z));
  float lo = std::max(ellipsoid(e, V3(0.046f, 0.050f, 0.062f)), e.y + 0.026f - 0.10f * e.z);
  float eye = std::min(ball, std::min(up, lo));
  // All of the ball is metal; the iris is an eye as well, so that it can light up.
  if (ball < d && ball <= up && ball <= lo) mat = pr < 0.030f && e.x > 0 ? EYE : METAL;
  d = smin(d, eye, 0.008f);
  float brow = bezierTube(m, {0.118f, 0.134f, 0.205f}, {0.164f, 0.148f, 0.290f}, {0.138f, 0.078f, 0.372f}, 0.018f, 0.012f);
  d = smin(d, brow, 0.038f);
  // Wrinkles under the brow and behind the nostril.
  d = scut(d, bezierTube(m, {0.158f, 0.030f, 0.250f}, {0.168f, 0.012f, 0.310f}, {0.150f, 0.026f, 0.380f}, 0.004f, 0.002f), 0.014f);
  // Muzzle: flared nostrils, lips.
  d = smin(d, ellipsoid(m - V3(0.066f, 0.034f, 0.880f), V3(0.048f, 0.064f, 0.080f)), 0.035f);
  float nos = ellipsoid(turnX(m - V3(0.108f, 0.040f, 0.905f), 0.55f), V3(0.034f, 0.020f, 0.042f));
  float rim = std::fabs(ellipsoid(turnX(m - V3(0.092f, 0.040f, 0.900f), 0.55f), V3(0.030f, 0.034f, 0.056f))) - 0.0075f;
  rim = std::max(rim, 0.075f - m.x);
  d = smin(d, rim, 0.014f);
  d = scut(d, nos, 0.010f);
  for (int i = 0; i < 3; i++) d = scut(d, bezierTube(m, {0.095f - 0.008f * i, 0.088f - 0.010f * i, 0.820f - 0.035f * i}, {0.110f, 0.040f, 0.800f - 0.040f * i}, {0.092f, -0.010f, 0.815f - 0.038f * i}, 0.0035f, 0.002f), 0.014f);
  // The upper lip overhangs; teeth behind it.
  d = smin(d, ellipsoid(h - V3(0, -0.012f, 0.950f), V3(0.062f, 0.050f, 0.052f)), 0.03f);
  float inside = std::max(section(u, v, x, topL, botL, wide, 2.5f) + 0.030f, v + 0.046f);
  (void)inside;
  S out{d, mat};
  float tz = clampf(u, 0.62f, 0.955f);
  float arcx = 0.050f * std::sqrt(std::max(0.0f, 1 - sq((tz - 0.62f) / 0.345f) * 0.9f));
  float tooth = std::max(std::max(std::fabs(x - arcx) - 0.012f, std::fabs(v + 0.068f) - 0.020f), std::max(0.62f - u, u - 0.966f));
  tooth += 0.004f * groove(u / 0.030f, 0.16f);
  out = uni(out, S{tooth * 0.9f, STONE});
  // Ears: pricked, hollow in front.
  V3 ear0(0.076f, 0.150f, 0.015f), ear1(0.112f, 0.395f, -0.055f);
  V3 ed = norm(ear1 - ear0);
  float el = len(ear1 - ear0), et = dot(m - ear0, ed) / el;
  V3 eo = m - ear0 - ed * (et * el);
  float er = 0.056f * std::pow(sat(1 - et), 0.62f) * (0.55f + 0.95f * sat(et + 0.25f)) + 0.003f;
  float ear = std::max((len(eo) - er) * 0.80f, std::max(-0.12f - et, et - 1) * el);
  float cup = std::max((len(eo - V3(0.014f, 0.0f, 0.034f)) - er * 0.86f) * 0.8f, 0.05f - et);
  ear = scut(ear, cup, 0.006f);
  out = uni(out, S{ear, POLISH}, 0.016f);
  // Forelock between the ears.
  float fk = 1e9f;
  for (int i = -1; i <= 1; i++) {
    V3 a0(0.020f * i, 0.170f, -0.03f), a1(0.040f * i, 0.245f, 0.12f), a2(0.052f * i + 0.010f, 0.196f, 0.300f + 0.02f * (i == 0));
    fk = smin(fk, bezierTube(h, a0, a1, a2, 0.034f, 0.008f), 0.010f);
  }
  out = uni(out, S{fk * 0.9f, METAL}, 0.006f);
  // Bridle.
  S hd = out;
  auto strap = [&](float across, float along, float half, float lift) {
    float st = std::max(hd.d - lift, std::max(std::fabs(across) - half, along));
    out = uni(out, S{st * 0.85f, METAL});
  };
  strap(u - 0.600f - 0.10f * (v - 0.05f), -1, 0.0200f, 0.0110f);                                   // noseband
  if (v > -0.05f) strap(u - 0.105f - 0.12f * v, -1, 0.0180f, 0.0110f);                              // browband
  V3 ca(0.140f, 0.010f, 0.110f), cb(0.070f, -0.040f, 0.745f);
  float ct = clampf((u - ca.z) / (cb.z - ca.z), 0, 1);
  strap(v - mix(ca.y, cb.y, ct) + 0.030f * std::sin(PI * ct), std::max(ca.z - u, u - cb.z), 0.0165f, 0.0110f);  // cheek piece
  float ros = ellipsoid(V3(m.x - 0.156f, v - 0.030f, u - 0.112f), V3(0.020f, 0.044f, 0.044f));
  float rp = 0.5f + 0.5f * std::cos(8 * std::atan2(v - 0.030f, u - 0.112f));
  out = uni(out, S{(ros + 0.006f * (1 - rp)) * 0.8f, METAL});
  // Ring of the bit.
  V3 br(m.x - 0.080f, v + 0.052f, u - 0.752f);
  float ringd = std::sqrt(sq(std::sqrt(br.y * br.y + br.z * br.z) - 0.040f) + br.x * br.x) - 0.0100f;
  out = uni(out, S{ringd, METAL});
  out.d *= HL * 0.84f;
  return out;
}

S jaw(V3 p) {
  V3 h = toHead(p);
  float x = std::fabs(h.x), v = h.y, u = h.z;
  static const Curve upper{{-0.04f, -0.05f}, {0.30f, -0.075f}, {0.60f, -0.080f}, {0.80f, -0.078f}, {0.975f, -0.074f}};
  float d = section(u, v, x, upper, jawL, jawW, 2.3f);
  d = smax(d, std::max(-0.03f - u, u - 0.968f), 0.025f);
  if (d > 0.4f) return {(d - 0.25f) * HL, POLISH};
  // Chin and the groove behind it.
  d = smin(d, ellipsoid(h - V3(0, -0.142f, 0.878f), V3(0.052f, 0.032f, 0.052f)), 0.025f);
  d = scut(d, ellipsoid(V3(x, v, u) - V3(0, -0.180f, 0.45f), V3(0.022f, 0.035f, 0.22f)), 0.03f);
  S out{d, POLISH};
  float tz = clampf(u, 0.62f, 0.940f);
  float arcx = 0.043f * std::sqrt(std::max(0.0f, 1 - sq((tz - 0.62f) / 0.330f) * 0.9f));
  float tooth = std::max(std::max(std::fabs(x - arcx) - 0.011f, std::fabs(v + 0.082f) - 0.020f), std::max(0.62f - u, u - 0.950f));
  tooth += 0.004f * groove(u / 0.030f, 0.16f);
  out = uni(out, S{tooth * 0.9f, STONE});
  out.d *= HL * 0.84f;
  return out;
}

// ------------------------------------------------------------------ legs

S legUpper(V3 p) {
  // Forearm: heavy at the shoulder, corded towards the knee.
  float d = cone(p, HIP, KNEE + V3(0, 0.02f, 0), 0.080f, 0.046f);
  d = smin(d, ellipsoid(p - mix(HIP, KNEE, 0.30f) - V3(0.012f, 0, 0.030f), V3(0.046f, 0.110f, 0.046f)), 0.03f);
  d = smin(d, ellipsoid(p - mix(HIP, KNEE, 0.34f) - V3(-0.004f, 0, -0.036f), V3(0.044f, 0.105f, 0.040f)), 0.03f);
  V3 k = p - KNEE;
  d = smin(d, box(turnX(k, 0.12f), V3(0.040f, 0.044f, 0.040f), 0.024f), 0.024f);
  S out{d, POLISH};
  // Knee guard: a small fluted plate held by two straps.
  float cop = std::max(d - 0.0095f, std::max(std::fabs(k.y) - 0.046f + 6.0f * k.x * k.x, 0.012f - k.z));
  cop += 0.0035f * groove(k.x / 0.020f, 0.16f);
  out = uni(out, S{cop * 0.85f, METAL});
  float straps = std::max(d - 0.0050f, std::fabs(std::fabs(k.y) - 0.026f) - 0.0070f);
  out = uni(out, S{straps * 0.9f, METAL});
  return out;
}

S legLower(V3 p) {
  float d = cone(p, KNEE, FETLOCK, 0.036f, 0.030f);
  d = smin(d, cone(p, KNEE + V3(0, -0.02f, -0.030f), FETLOCK + V3(0, 0, -0.026f), 0.018f, 0.016f), 0.012f);  // tendon
  d = smin(d, ellipsoid(p - FETLOCK, V3(0.038f, 0.040f, 0.043f)), 0.015f);
  V3 cor(HOOF.x, HOOF.y + 0.066f, HOOF.z - 0.012f);  // coronet
  d = smin(d, cone(p, FETLOCK, cor, 0.033f, 0.037f), 0.010f);
  S out{d, POLISH};
  // Feathering behind the fetlock.
  float an = std::atan2(p.x - FETLOCK.x, -(p.z - FETLOCK.z));
  float fe = cone(p, FETLOCK + V3(0, 0.050f, -0.028f), FETLOCK + V3(0, -0.075f, -0.030f), 0.020f, 0.036f);
  fe += 0.007f * (1 - pipe(an / TAU * 16 + 6 * (p.y - FETLOCK.y)));
  out = uni(out, S{fe * 0.8f, STONE}, 0.010f);
  // Hoof: a leaning cone, flat below, shod with iron.
  V3 q = p - V3(HOOF.x, HOOF.y, HOOF.z);
  float y = q.y;
  float r = mix(0.064f, 0.045f, sat(y / 0.066f));
  V2 c(q.x, (q.z + 0.45f * y - 0.004f) / 1.12f);
  float hf = (len(c) - r) * 0.90f;
  hf = smax(hf, std::max(-y, y - 0.068f), 0.007f);
  hf = std::max(hf, -std::max(std::max(std::fabs(q.x) - 0.016f - 0.2f * std::max(0.0f, -q.z), q.z + 0.002f), y - 0.018f));
  int m = y < 0.0135f ? IRON : POLISH;
  if (m == IRON) hf -= 0.0022f;
  else hf += 0.0012f * (1 - pipe(y / 0.0095f));
  out = uni(out, S{hf, m});
  out = uni(out, S{torusE(p - cor - V3(0, 0.002f, 0), V2(0.040f, 0.043f), 0.0085f), METAL}, 0.003f);
  return out;
}

}  // namespace

Piece makeKnight() {
  Piece k;
  k.name = "knight";
  k.height = 1.95f;
  k.radius = 0.46f;
  k.face = {0, 1.58f, 0.16f};
  k.faceSize = 0.92f;
  auto mirrored = [](Field f) -> Field { return [f](V3 p) { return f(flipX(p)); }; };
  Part root{"root", "", {0, 0, 0}, {-0.47f, 0, -0.47f}, {0.47f, 1.24f, 0.47f}, body};
  Part nk{"neck", "root", NECKJ, {-0.20f, 0.79f, -0.42f}, {0.20f, 1.98f, 0.26f}, neck};
  Part hd{"head", "neck", HEADJ, {-0.14f, 1.27f, -0.08f}, {0.14f, 2.06f, 0.60f}, skull};
  Part jw{"jaw", "head", fromHead({0, -0.10f, 0.10f}), {-0.10f, 1.18f, -0.06f}, {0.10f, 1.80f, 0.50f}, jaw};
  hd.detail = 1.6f, hd.tris = 1.7f, jw.detail = 1.3f, jw.tris = 1.4f, nk.tris = 1.2f;
  k.parts = {root, nk, hd, jw};
  auto box3 = [](Part &p, V3 a, V3 b, float r) {
    p.lo = {std::min(a.x, b.x) - r, std::min(a.y, b.y) - r, std::min(a.z, b.z) - r};
    p.hi = {std::max(a.x, b.x) + r, std::max(a.y, b.y) + r, std::max(a.z, b.z) + r};
  };
  auto flipBox = [](Part p, const char *name, const char *parent) {
    p.name = name, p.parent = parent, p.pivot = flipX(p.pivot);
    float a = -p.hi.x, b = -p.lo.x;
    p.lo.x = a, p.hi.x = b;
    return p;
  };
  Part lu{"lLeg", "root", HIP, {}, {}, legUpper}, ll{"lHoof", "lLeg", KNEE, {}, {}, legLower};
  box3(lu, HIP, KNEE, 0.105f), box3(ll, KNEE, HOOF, 0.085f);
  ll.lo.y = HOOF.y - 0.01f;
  lu.tris = ll.tris = 1.3f;
  Part ru = flipBox(lu, "rLeg", "root"), rl = flipBox(ll, "rHoof", "rLeg");
  ru.f = mirrored(legUpper), rl.f = mirrored(legLower);
  k.parts.insert(k.parts.end(), {lu, ll, ru, rl});
  k.marks["lHip"] = HIP, k.marks["lKnee"] = KNEE, k.marks["lFoot"] = HOOF;
  k.marks["rHip"] = flipX(HIP), k.marks["rKnee"] = flipX(KNEE), k.marks["rFoot"] = flipX(HOOF);
  k.marks["neck"] = NECKJ, k.marks["poll"] = HEADJ, k.marks["mouth"] = fromHead({0, -0.05f, 0.95f});
  k.marks["eyes"] = fromHead({0, 0.08f, 0.29f});
  return k;
}
