#include "engine.h"
#include <mutex>

void Grid::build(const Part &p, float cell) {
  h = cell;
  const float pad = 3 * h;
  lo = p.lo - V3(pad, pad, pad);
  V3 size = p.hi - p.lo + V3(2 * pad, 2 * pad, 2 * pad);
  bx = (int)std::ceil(size.x / (B * h)), by = (int)std::ceil(size.y / (B * h)), bz = (int)std::ceil(size.z / (B * h));
  const size_t n = (size_t)bx * by * bz;
  index.assign(n, -1);
  centre.assign(n, 0);
  const float half = B * h * 0.8660254f;
  std::vector<unsigned char> keep(n, 0);
  parallelFor(n, [&](size_t b) {
    int i = b % bx, j = (b / bx) % by, k = (int)(b / ((size_t)bx * by));
    V3 c = lo + V3(i + 0.5f, j + 0.5f, k + 0.5f) * (B * h);
    float d = p.f(c).d;
    centre[b] = d;
    keep[b] = std::fabs(d) < half * 1.9f + 0.012f;
  }, 256);
  int slots = 0;
  for (size_t b = 0; b < n; b++) if (keep[b]) index[b] = slots++;
  data.assign((size_t)slots * N3, 0);
  parallelFor(n, [&](size_t b) {
    if (index[b] < 0) return;
    int i = b % bx, j = (b / bx) % by, k = (int)(b / ((size_t)bx * by));
    float *q = &data[(size_t)index[b] * N3];
    // Corners are numbered over the whole grid, so that bricks that share one agree on it to the last bit.
    for (int c = 0; c < N; c++)
      for (int e = 0; e < N; e++)
        for (int a = 0; a < N; a++) *q++ = p.f(lo + V3(float(i * B + a), float(j * B + e), float(k * B + c)) * h).d;
  }, 16);
}

float Grid::at(V3 p) const {
  V3 g = (p - lo) / h;
  float mx = bx * B - 1e-3f, my = by * B - 1e-3f, mz = bz * B - 1e-3f;
  V3 c(clampf(g.x, 0, mx), clampf(g.y, 0, my), clampf(g.z, 0, mz));
  float out = len(g - c) * h;
  int i = (int)c.x, j = (int)c.y, k = (int)c.z;
  size_t b = (size_t)(k / B) * bx * by + (size_t)(j / B) * bx + i / B;
  int s = index[b];
  if (s < 0) return centre[b] + out;
  const float *q = &data[(size_t)s * N3] + (k % B) * N * N + (j % B) * N + i % B;
  float x = c.x - i, y = c.y - j, z = c.z - k;
  float v = mix(mix(mix(q[0], q[1], x), mix(q[N], q[N + 1], x), y),
                mix(mix(q[N * N], q[N * N + 1], x), mix(q[N * N + N], q[N * N + N + 1], x), y), z);
  return v + out;
}

float Grid::march(V3 o, V3 d, float tmin, float tmax) const {
  V3 a = lo, b = hi();
  for (int ax = 0; ax < 3; ax++) {
    float oo = (&o.x)[ax], dd = (&d.x)[ax], l = (&a.x)[ax], u = (&b.x)[ax];
    if (std::fabs(dd) < 1e-9f) {
      if (oo < l || oo > u) return -1;
      continue;
    }
    float t0 = (l - oo) / dd, t1 = (u - oo) / dd;
    if (t0 > t1) std::swap(t0, t1);
    tmin = std::max(tmin, t0);
    tmax = std::min(tmax, t1);
  }
  if (tmin > tmax) return -1;
  float t = tmin + 1e-5f, prev = 1e9f, pt = t;
  const float brick = B * h;
  for (int i = 0; i < 400 && t < tmax; i++) {
    V3 p = o + d * t, g = (p - lo) / brick;
    int x = std::min(std::max((int)g.x, 0), bx - 1), y = std::min(std::max((int)g.y, 0), by - 1), z = std::min(std::max((int)g.z, 0), bz - 1);
    size_t br = (size_t)z * bx * by + (size_t)y * bx + x;
    if (index[br] < 0) {
      // Skip to the far side of the brick at least.
      float ex = 1e9f;
      for (int ax = 0; ax < 3; ax++) {
        float dd = (&d.x)[ax];
        if (std::fabs(dd) < 1e-9f) continue;
        float edge = (&lo.x)[ax] + brick * ((ax == 0 ? x : ax == 1 ? y : z) + (dd > 0 ? 1 : 0));
        ex = std::min(ex, (edge - (&o.x)[ax]) / dd - t);
      }
      float safe = std::fabs(centre[br]) * 0.6f - brick * 0.87f;
      pt = t;
      prev = centre[br];
      t += std::max(std::max(ex, 0.0f) + h * 0.05f, safe);
      continue;
    }
    float v = at(p);
    if (v < h * 0.02f) {
      if (prev > 0 && prev < 1e8f && v < 0) t = mix(pt, t, prev / (prev - v));
      return t;
    }
    pt = t;
    prev = v;
    t += std::max(v * 0.75f, h * 0.15f);
  }
  return -1;
}
