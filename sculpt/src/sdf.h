#pragma once
// Signed-distance building blocks: primitives, smooth joins, turned profiles and drapery.
#include "math.h"
#include <vector>

/** What the surface is made of. */
enum Mat : int {
  STONE = 0,   ///< the army's stone, as carved
  METAL = 1,   ///< the army's metal: crowns, inlays
  IRON = 2,    ///< dark iron: weapons, gates, chains
  POLISH = 3,  ///< the same stone, polished: plinths, faces
  EYE = 4,     ///< the iris: lights up faintly when the piece is awake
};

/** A distance and the material nearest to it. */
struct S {
  float d;
  int m = STONE;
};

// ------------------------------------------------------------------ joins

inline float smin(float a, float b, float k) {
  float h = std::max(k - std::fabs(a - b), 0.0f) / k;
  return std::min(a, b) - h * h * k * 0.25f;
}
inline float smax(float a, float b, float k) { return -smin(-a, -b, k); }
/** Cut b out of a, with a soft lip of size k. */
inline float scut(float a, float b, float k) { return smax(a, -b, k); }
/** A body with a limb lying in it: it gives way, but by no more than `most`, so that there is still cloth to see once the limb moves off. */
inline float bedded(float body, float limb, float most) { return std::max(body, std::min(-limb, body + most)); }

inline S uni(S a, S b) { return a.d < b.d ? a : b; }
inline S uni(S a, S b, float k) { return {smin(a.d, b.d, k), a.d < b.d ? a.m : b.m}; }
inline S cut(S a, float b) { return {std::max(a.d, -b), a.m}; }
inline S cut(S a, float b, float k) { return {scut(a.d, b, k), a.m}; }

/** Round join with a stepped (chiselled) fillet would be nice; a bevel is what masons cut. */
inline float bevelMin(float a, float b, float k) { return std::min(std::min(a, b), (a - k + b) * 0.70710678f); }
inline float bevelMax(float a, float b, float k) { return std::max(std::max(a, b), (a + k + b) * 0.70710678f); }

// ------------------------------------------------------------------ solids

inline float sphere(V3 p, float r) { return len(p) - r; }
inline float ellipsoid(V3 p, V3 r) {
  float k0 = len(V3(p.x / r.x, p.y / r.y, p.z / r.z));
  float k1 = len(V3(p.x / (r.x * r.x), p.y / (r.y * r.y), p.z / (r.z * r.z)));
  return k1 < 1e-9f ? -std::min(r.x, std::min(r.y, r.z)) : k0 * (k0 - 1.0f) / k1;
}
inline float box(V3 p, V3 h, float round = 0) {
  V3 q = abs3(p) - h + V3(round, round, round);
  V3 o(std::max(q.x, 0.0f), std::max(q.y, 0.0f), std::max(q.z, 0.0f));
  return len(o) + std::min(std::max(q.x, std::max(q.y, q.z)), 0.0f) - round;
}
inline float box2(V2 p, V2 h, float round = 0) {
  float x = std::fabs(p.x) - h.x + round, y = std::fabs(p.y) - h.y + round;
  return std::sqrt(sq(std::max(x, 0.0f)) + sq(std::max(y, 0.0f))) + std::min(std::max(x, y), 0.0f) - round;
}
inline float capsule(V3 p, V3 a, V3 b, float r) {
  V3 pa = p - a, ba = b - a;
  float h = sat(dot(pa, ba) / dot(ba, ba));
  return len(pa - ba * h) - r;
}
/** A capsule whose radius runs from r1 at a to r2 at b. */
inline float cone(V3 p, V3 a, V3 b, float r1, float r2) {
  V3 ba = b - a;
  float l2 = dot(ba, ba), rr = r1 - r2, a2 = l2 - rr * rr, il2 = 1.0f / l2;
  V3 pa = p - a;
  float y = dot(pa, ba), z = y - l2;
  V3 c = pa * l2 - ba * y;
  float x2 = dot(c, c), y2 = y * y * l2, z2 = z * z * l2;
  float k = (rr > 0 ? 1.0f : rr < 0 ? -1.0f : 0.0f) * rr * rr * x2;
  if ((z > 0 ? 1.0f : -1.0f) * a2 * z2 > k) return std::sqrt(x2 + z2) * il2 - r2;
  if ((y > 0 ? 1.0f : -1.0f) * a2 * y2 < k) return std::sqrt(x2 + y2) * il2 - r1;
  return (std::sqrt(x2 * a2 * il2) + y * rr) * il2 - r1;
}
/** Upright cylinder, half height h, with rounded edges. */
inline float cylinder(V3 p, float r, float h, float round = 0) {
  float dx = std::sqrt(p.x * p.x + p.z * p.z) - r + round, dy = std::fabs(p.y) - h + round;
  return std::min(std::max(dx, dy), 0.0f) + std::sqrt(sq(std::max(dx, 0.0f)) + sq(std::max(dy, 0.0f))) - round;
}
/** Ring round the y axis. */
inline float torus(V3 p, float R, float r) {
  float q = std::sqrt(p.x * p.x + p.z * p.z) - R;
  return std::sqrt(q * q + p.y * p.y) - r;
}
inline float torusE(V3 p, V2 R, float r) {
  // Elliptical ring round the y axis (approximate).
  float l = std::sqrt(sq(p.x / R.x) + sq(p.z / R.y));
  float g = std::sqrt(sq(p.x / (R.x * R.x)) + sq(p.z / (R.y * R.y)));
  float q = g < 1e-6f ? -std::min(R.x, R.y) : l * (l - 1) / g;
  return std::sqrt(q * q + p.y * p.y) - r;
}
/** Half-space below the plane through c with outward normal n (unit). */
inline float plane(V3 p, V3 c, V3 n) { return dot(p - c, n); }
/** A 2D shape pushed along z by half depth h. */
inline float extrude(float d2, float z, float h, float round = 0) {
  float dx = d2 + round, dy = std::fabs(z) - h + round;
  return std::min(std::max(dx, dy), 0.0f) + std::sqrt(sq(std::max(dx, 0.0f)) + sq(std::max(dy, 0.0f))) - round;
}

/** Quadratic bezier tube with radius r1 at a and r2 at c. */
inline float bezierTube(V3 pos, V3 A, V3 B, V3 C, float r1, float r2) {
  // Closest point by a coarse walk and a few refinements: exact enough for sculpting.
  float best = 1e9f, bt = 0;
  for (int i = 0; i <= 8; i++) {
    float t = i / 8.0f, u = 1 - t;
    V3 q = A * (u * u) + B * (2 * u * t) + C * (t * t);
    float d = dot(q - pos, q - pos);
    if (d < best) { best = d; bt = t; }
  }
  float step = 1 / 16.0f;
  for (int i = 0; i < 5; i++) {
    for (float s : {-step, step}) {
      float t = sat(bt + s), u = 1 - t;
      V3 q = A * (u * u) + B * (2 * u * t) + C * (t * t);
      float d = dot(q - pos, q - pos);
      if (d < best) { best = d; bt = t; }
    }
    step *= 0.5f;
  }
  return std::sqrt(best) - mix(r1, r2, bt);
}

// ------------------------------------------------------------------ turned forms

/** A closed outline in (radius, height), drawn with lines and curves. */
struct Profile {
  std::vector<V2> pts;
  Profile &to(float r, float y) { pts.push_back({r, y}); return *this; }
  /** Quadratic curve to (r, y) pulled towards (cr, cy). */
  Profile &curve(float cr, float cy, float r, float y, int n = 48) {
    V2 a = pts.back();
    for (int i = 1; i <= n; i++) {
      float t = i / (float)n, u = 1 - t;
      pts.push_back({u * u * a.x + 2 * u * t * cr + t * t * r, u * u * a.y + 2 * u * t * cy + t * t * y});
    }
    return *this;
  }
  /** Half-round bead bulging outward from the last point up to (r, y). */
  Profile &bead(float r, float y, float bulge, int n = 56) {
    V2 a = pts.back(), b{r, y};
    V2 m = (a + b) * 0.5f, h = (b - a) * 0.5f;
    float l = len(h);
    V2 out{h.y / l, -h.x / l};
    for (int i = 1; i <= n; i++) {
      float t = PI * i / n;
      pts.push_back(m - h * std::cos(t) + out * (bulge * std::sin(t)));
    }
    return *this;
  }
};

inline float polygonDistance(const std::vector<V2> &v, V2 p) {
  float d = dot(p - v[0], p - v[0]);
  float s = 1;
  size_t n = v.size();
  for (size_t i = 0, j = n - 1; i < n; j = i, i++) {
    V2 e = v[j] - v[i], w = p - v[i];
    float ee = dot(e, e);
    V2 b = w - e * (ee > 0 ? sat(dot(w, e) / ee) : 0);
    d = std::min(d, dot(b, b));
    bool c1 = p.y >= v[i].y, c2 = p.y < v[j].y, c3 = e.x * w.y > e.y * w.x;
    if ((c1 && c2 && c3) || (!c1 && !c2 && !c3)) s = -s;
  }
  return s * std::sqrt(d);
}

/** A solid of revolution about y, looked up from a precomputed distance grid. */
class Lathe {
public:
  Lathe() = default;
  /** The outline is closed through the axis. `round` softens every edge by that radius. */
  explicit Lathe(Profile p, float round = 0, float cell = 0.0011f) : cell_(cell) {
    // Mirror through the axis so the inside distance near the axis is right.
    std::vector<V2> poly;
    for (auto &q : p.pts) poly.push_back(q);
    for (size_t i = p.pts.size(); i-- > 0;) poly.push_back({-p.pts[i].x, p.pts[i].y});
    float x1 = 0, y0 = 1e9f, y1 = -1e9f;
    for (auto &q : poly) x1 = std::max(x1, q.x), y0 = std::min(y0, q.y), y1 = std::max(y1, q.y);
    const float pad = 0.06f;
    y0_ = y0 - pad;
    nx_ = (int)((x1 + pad) / cell) + 2;
    ny_ = (int)((y1 - y0 + 2 * pad) / cell) + 2;
    g_.resize((size_t)nx_ * ny_);
    for (int j = 0; j < ny_; j++)
      for (int i = 0; i < nx_; i++) g_[(size_t)j * nx_ + i] = polygonDistance(poly, {i * cell, y0_ + j * cell}) + round;
    for (auto &v : g_) v -= round;
  }
  float at(float r, float y) const {
    float fx = r / cell_ - 0.5f, fy = (y - y0_) / cell_ - 0.5f;
    float cx = clampf(fx, 1, nx_ - 3.001f), cy = clampf(fy, 1, ny_ - 3.001f);
    int i = (int)cx, j = (int)cy;
    float a = cx - i, b = cy - j;
    // Quadratic B-spline over 3x3 samples: no facets in the reflections.
    float wx[3] = {0.5f * sq(1 - a), 0.5f + a - a * a, 0.5f * a * a}, wy[3] = {0.5f * sq(1 - b), 0.5f + b - b * b, 0.5f * b * b};
    float d = 0;
    for (int v = 0; v < 3; v++) {
      const float *q = &g_[(size_t)(j + v) * nx_ + i];
      d += wy[v] * (wx[0] * q[0] + wx[1] * q[1] + wx[2] * q[2]);
    }
    float ox = fx > cx ? fx - cx : 0, oy = fy - cy;
    if (ox != 0 || oy != 0) d = std::max(d, 0.0f) + std::sqrt(ox * ox + oy * oy) * cell_;
    return d;
  }
  float operator()(V3 p) const { return at(std::sqrt(p.x * p.x + p.z * p.z), p.y); }

private:
  float cell_ = 0.002f, y0_ = 0;
  int nx_ = 0, ny_ = 0;
  std::vector<float> g_;
};

/** A smooth curve through (x, y) points, for silhouettes: monotone cubic, clamped at the ends. */
class Curve {
public:
  Curve() = default;
  Curve(std::initializer_list<V2> pts) : p_(pts) {
    size_t n = p_.size();
    m_.assign(n, 0);
    std::vector<float> s(n > 1 ? n - 1 : 0);
    for (size_t i = 0; i + 1 < n; i++) s[i] = (p_[i + 1].y - p_[i].y) / (p_[i + 1].x - p_[i].x);
    for (size_t i = 0; i < n; i++) {
      if (i == 0) m_[i] = s[0];
      else if (i == n - 1) m_[i] = s[n - 2];
      else m_[i] = s[i - 1] * s[i] <= 0 ? 0 : 2 * s[i - 1] * s[i] / (s[i - 1] + s[i]);
    }
  }
  float operator()(float x) const {
    size_t n = p_.size();
    if (x <= p_[0].x) return p_[0].y;
    if (x >= p_[n - 1].x) return p_[n - 1].y;
    size_t i = 0;
    while (x > p_[i + 1].x) i++;
    float h = p_[i + 1].x - p_[i].x, t = (x - p_[i].x) / h;
    float t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * p_[i].y + (t3 - 2 * t2 + t) * h * m_[i] + (-2 * t3 + 3 * t2) * p_[i + 1].y + (t3 - t2) * h * m_[i + 1];
  }

private:
  std::vector<V2> p_;
  std::vector<float> m_;
};

// ------------------------------------------------------------------ carving patterns

/** An organ-pipe fold: 1 along the rounded crest, 0 in the sharp crease between folds. */
inline float pipe(float u) { float x = std::fabs(2 * fract(u) - 1); return 1 - std::pow(x, 2.4f); }
/** A chiselled groove: 0 almost everywhere, 1 at the bottom of the cut at whole numbers. `w` is its half-width. */
inline float groove(float u, float w) { float x = std::fabs(fract(u + 0.5f) - 0.5f); return sat(1 - x / w); }
/** Angle round the y axis measured from the front (+z), positive towards the figure's left (+x). */
inline float bearing(V3 p) { return std::atan2(p.x, p.z); }
