#include "bake.h"
#include "../third_party/meshoptimizer/meshoptimizer.h"
#include "../third_party/xatlas/xatlas.h"
#include <chrono>
#include <cstdio>
#include <cstring>
#include <unordered_map>

static double now() { return std::chrono::duration<double>(std::chrono::steady_clock::now().time_since_epoch()).count(); }

// ------------------------------------------------------------------ surface character

/** Hand and age on the surface, in metres: tool marks on carved stone, a faint swell on polished stone, hammer marks on metal. */
static float touch(V3 p, int m) {
  if (m == STONE) {
    V2 w = worley3(V3(p.x, p.y * 0.55f, p.z) / 0.021f, 5);
    float facet = 0.00065f * (w.y - w.x);
    float swell = 0.0011f * noise3(p * 23.0f, 3) + 0.0005f * noise3(p * 61.0f, 4);
    float pit = std::max(0.0f, noise3(p * 74.0f, 8) - 0.60f);
    return -facet + swell + 0.0035f * pit;
  }
  if (m == POLISH || m == EYE) {
    float pit = std::max(0.0f, noise3(p * 66.0f, 9) - 0.70f);
    return 0.0007f * noise3(p * 17.0f, 6) + 0.0035f * pit;
  }
  if (m == METAL) {
    V2 w = worley3(p / 0.012f, 12);
    return 0.00045f * w.x / 0.6f + 0.0002f * noise3(p * 90.0f, 13);
  }
  V2 w = worley3(p / 0.015f, 14);
  return 0.0009f * w.x / 0.6f + 0.0004f * noise3(p * 110.0f, 15);
}

static V3 grad(const Field &f, V3 p, float e, bool fine) {
  static const V3 K[4] = {{1, -1, -1}, {-1, -1, 1}, {-1, 1, -1}, {1, 1, 1}};
  V3 g;
  for (const V3 &k : K) {
    V3 q = p + k * e;
    S s = f(q);
    float d = s.d;
    if (fine) d += touch(q, s.m);
    g += k * d;
  }
  return g;
}

// ------------------------------------------------------------------ cells

V3 Cells::warp(V3 p) {
  auto n = [&](float f, uint32_t s) { return V3(noise3(p * f, s), noise3(p * f + V3(31.4f, 0, 0), s + 1), noise3(p * f + V3(0, 47.1f, 0), s + 2)); };
  return n(6.5f, 501) * 0.030f + n(15.0f, 511) * 0.0095f;
}

float Cells::border(V3 p, int who) const {
  // Undo the warp by iteration, then measure to the nearest plane between two seeds.
  V3 q = p;
  for (int i = 0; i < 5; i++) q = p - warp(q);
  float a = 1e9f;
  int best = -1;
  for (size_t i = 0; i < seed.size(); i++) {
    if (part[i] != who) continue;
    float d = dot(q - seed[i], q - seed[i]);
    if (d < a) a = d, best = (int)i;
  }
  if (best < 0) return 1;
  float out = 1e9f;
  for (size_t i = 0; i < seed.size(); i++) {
    if (part[i] != who || (int)i == best) continue;
    V3 e = seed[i] - seed[best];
    float l = len(e);
    if (l * 0.5f - std::sqrt(a) > out) continue;
    out = std::min(out, (dot(q - seed[i], q - seed[i]) - a) / (2 * l));
  }
  return out;
}

Cells makeCells(const Piece &p, const std::vector<Grid> &grids, int count, uint32_t seed) {
  Cells c;
  c.lo = V3(1e9f, 1e9f, 1e9f), c.hi = V3(-1e9f, -1e9f, -1e9f);
  // Volume of each part, by sampling.
  std::vector<float> vol(p.parts.size());
  std::vector<std::vector<V3>> pool(p.parts.size());
  parallelFor(p.parts.size(), [&](size_t i) {
    const Part &q = p.parts[i];
    V3 s = q.hi - q.lo;
    int in = 0;
    const int N = 24000;
    for (int k = 0; k < N; k++) {
      V3 r(q.lo.x + s.x * hash1(k, 1, (int)i, seed), q.lo.y + s.y * hash1(k, 2, (int)i, seed), q.lo.z + s.z * hash1(k, 3, (int)i, seed));
      if (q.f(r).d < 0) in++, pool[i].push_back(r);
    }
    vol[i] = s.x * s.y * s.z * in / N;
  });
  float total = 0;
  for (float v : vol) total += std::pow(v, 0.72f);
  for (size_t i = 0; i < p.parts.size(); i++) {
    c.lo = {std::min(c.lo.x, p.parts[i].lo.x), std::min(c.lo.y, p.parts[i].lo.y), std::min(c.lo.z, p.parts[i].lo.z)};
    c.hi = {std::max(c.hi.x, p.parts[i].hi.x), std::max(c.hi.y, p.parts[i].hi.y), std::max(c.hi.z, p.parts[i].hi.z)};
    int n = std::max(1, (int)std::lround(count * std::pow(vol[i], 0.72f) / total));
    if (pool[i].empty()) pool[i].push_back((p.parts[i].lo + p.parts[i].hi) * 0.5f);
    // Best-candidate sampling: spread out, but with some big lumps and some small bits.
    std::vector<V3> mine;
    for (int k = 0; k < n; k++) {
      float bd = -1;
      V3 bp;
      for (int t = 0; t < 14; t++) {
        V3 r = pool[i][(size_t)(hash1(k, t, 40 + (int)i, seed) * pool[i].size()) % pool[i].size()];
        float d = 1e9f;
        for (V3 &m : mine) d = std::min(d, len(m - r));
        d *= 0.55f + 0.9f * hash1(k, t, 77, seed);
        if (d > bd) bd = d, bp = r;
      }
      mine.push_back(bp);
    }
    for (V3 &m : mine) {
      // Seeds live in the straight space the warp starts from.
      V3 q = m;
      for (int it = 0; it < 5; it++) q = m - Cells::warp(q);
      c.seed.push_back(q), c.part.push_back((int)i);
    }
  }
  (void)grids;
  return c;
}

// ------------------------------------------------------------------ baking

Baked bake(const Piece &piece, const BakeOptions &o, const Cells *cells, std::vector<Grid> &grids) {
  Baked out;
  const size_t P = piece.parts.size();
  double t0 = now();
  // Dense meshes. Small parts get a finer grid.
  grids.assign(P, {});
  std::vector<Mesh> dense(P);
  for (size_t i = 0; i < P; i++) {
    const Part &p = piece.parts[i];
    V3 s = p.hi - p.lo;
    float big = std::max(s.x, std::max(s.y, s.z));
    grids[i].build(p, clampf(big / 230, 0.0011f, o.cell));
  }
  parallelFor(P, [&](size_t i) {
    Mesh m = extract(piece.parts[i], grids[i]);
    dropSealed(m, grids[i]);
    dense[i] = simplify(m, 0.00012f);
  });
  double t1 = now();
  // One error for the whole piece, found by bisection, so that flat stone gets few triangles and carving many.
  std::vector<Mesh> low(P);
  auto run = [&](float e) {
    parallelFor(P, [&](size_t i) { low[i] = simplify(dense[i], e / piece.parts[i].tris); });
    size_t n = 0;
    for (auto &m : low) n += m.i.size() / 3;
    return n;
  };
  float a = 0.0002f, b = 0.02f;
  for (int it = 0; it < 11; it++) {
    float e = std::sqrt(a * b);
    if (run(e) > (size_t)o.tris) a = e; else b = e;
  }
  size_t got = run(b);
  {
    // The far level is cut from the same dense meshes, before any texture seams exist.
    std::vector<Mesh> keep = low;
    float x = b, y = 0.06f;
    for (int it = 0; it < 9; it++) {
      float e = std::sqrt(x * y);
      if (run(e) > (size_t)o.lowTris) x = e; else y = e;
    }
    run(y);
    for (size_t i = 0; i < P; i++) {
      uint32_t at = (uint32_t)out.atlas.lowV.size();
      for (V3 v : low[i].v) out.atlas.lowV.push_back({v, {}, {}, (uint32_t)i});
      for (uint32_t k : low[i].i) out.atlas.low.push_back(at + k);
    }
    if (o.verbose) printf("  far level: %zu tris, error %.2f mm\n", out.atlas.low.size() / 3, y * 1000);
    parallelFor(out.atlas.lowV.size(), [&](size_t i) {
      // Averaged over a patch as wide as the detail that was dropped.
      Vtx &v = out.atlas.lowV[i];
      const Field &f = piece.parts[v.part].f;
      V3 n = grad(f, v.p, 0.004f, false);
      M3 fr = alignY(norm(n));
      n = norm(n);
      for (int k = 0; k < 6; k++) n += norm(grad(f, v.p + fr * V3(std::cos(k * PI / 3) * 0.012f, 0, std::sin(k * PI / 3) * 0.012f), 0.004f, false));
      v.n = norm(n);
    }, 64);
    low = keep;
  }
  double t2 = now();
  // Which triangles can be seen at rest? The rest (undersides, joints) get a third of the texels.
  std::vector<std::vector<unsigned char>> hidden(P);
  for (size_t i = 0; i < P; i++) {
    Mesh &m = low[i];
    hidden[i].assign(m.i.size() / 3, 0);
    parallelFor(m.i.size() / 3, [&](size_t t) {
      V3 A = m.v[m.i[t * 3]], B = m.v[m.i[t * 3 + 1]], C = m.v[m.i[t * 3 + 2]];
      V3 n = norm(cross(B - A, C - A));
      M3 f = alignY(n);
      int seen = 0;
      for (int k = 0; k < 48 && seen < 2; k++) {
        float r1 = std::sqrt(hash1(k, 1, (int)t)), r2 = hash1(k, 2, (int)t);
        V3 q = A * (1 - r1) + B * (r1 * (1 - r2)) + C * (r1 * r2) + n * 0.004f;
        float u = hash1(k, 3, (int)t), v = hash1(k, 4, (int)t) * TAU, r = std::sqrt(u);
        V3 d = norm(f * V3(r * std::cos(v), std::sqrt(1 - u) + 0.02f, r * std::sin(v)));
        bool hit = false;
        if (d.y < -0.02f && -q.y / d.y < 1.2f) continue;  // only the board that way
        for (size_t j = 0; j < P && !hit; j++) hit = grids[j].march(q, d, 1e-4f, 5) > 0;
        seen += !hit;
      }
      hidden[i][t] = seen < 2;
    }, 32);
    // Even the verdict out: whole patches, not a scatter of single triangles.
    const size_t T = m.i.size() / 3;
    std::unordered_map<uint64_t, uint32_t> half;
    half.reserve(T * 3);
    std::vector<uint32_t> nb(T * 3, ~0u);
    for (size_t t = 0; t < T; t++)
      for (int c = 0; c < 3; c++) {
        uint64_t u = m.i[t * 3 + c], w = m.i[t * 3 + (c + 1) % 3];
        auto it = half.find((w << 32) | u);
        if (it != half.end()) nb[t * 3 + c] = it->second / 3, nb[it->second] = (uint32_t)t;
        else half[(u << 32) | w] = (uint32_t)(t * 3 + c);
      }
    std::vector<float> size(T);
    for (size_t t = 0; t < T; t++) size[t] = 0.5f * len(cross(m.v[m.i[t * 3 + 1]] - m.v[m.i[t * 3]], m.v[m.i[t * 3 + 2]] - m.v[m.i[t * 3]]));
    for (int round = 0; round < 6; round++) {
      std::vector<int> patch(T, -1);
      std::vector<float> area;
      std::vector<std::vector<uint32_t>> members;
      for (size_t t = 0; t < T; t++) {
        if (patch[t] >= 0) continue;
        int id = (int)area.size();
        area.push_back(0), members.emplace_back();
        std::vector<uint32_t> stack{(uint32_t)t};
        patch[t] = id;
        while (!stack.empty()) {
          uint32_t k = stack.back();
          stack.pop_back();
          area[id] += size[k], members[id].push_back(k);
          for (int c = 0; c < 3; c++) {
            uint32_t q = nb[k * 3 + c];
            if (q != ~0u && patch[q] < 0 && hidden[i][q] == hidden[i][t]) patch[q] = id, stack.push_back(q);
          }
        }
      }
      // Seen patches are kept unless they are crumbs; unseen ones must be worth a seam.
      size_t flipped = 0;
      float limit = 0.0006f * (round + 1);
      for (size_t k = 0; k < area.size(); k++) {
        bool h = hidden[i][members[k][0]];
        if (members[k].size() == T || area[k] > limit * (h ? 5.0f : 0.35f)) continue;
        for (uint32_t q : members[k]) hidden[i][q] = !h;
        flipped++;
      }
      if (!flipped) break;
    }
  }
  if (o.verbose) {
    for (size_t i = 0; i < P; i++) {
      double seen = 0, unseen = 0;
      for (size_t t = 0; t < hidden[i].size(); t++) {
        V3 A = low[i].v[low[i].i[t * 3]], B = low[i].v[low[i].i[t * 3 + 1]], C = low[i].v[low[i].i[t * 3 + 2]];
        (hidden[i][t] ? unseen : seen) += 0.5 * len(cross(B - A, C - A));
      }
      printf("  %-7s %6zu tris, seen %.2f m2, unseen %.2f m2, texels as %.2f m2\n", piece.parts[i].name.c_str(), hidden[i].size(), seen, unseen, (seen + unseen * 0.34 * 0.34) * sq(piece.parts[i].detail));
    }
  }
  // Unwrap.
  xatlas::Atlas *xa = xatlas::Create();
  struct Src { size_t part; bool hid; std::vector<V3> pos; std::vector<uint32_t> idx, orig; };
  std::vector<Src> src;
  for (size_t i = 0; i < P; i++)
    for (int h = 0; h < 2; h++) {
      Src s;
      s.part = i, s.hid = h;
      std::vector<uint32_t> remap(low[i].v.size(), ~0u);
      float k = piece.parts[i].detail * (h ? 0.34f : 1.0f);
      for (size_t t = 0; t < low[i].i.size() / 3; t++) {
        if (hidden[i][t] != h) continue;
        for (int c = 0; c < 3; c++) {
          uint32_t v = low[i].i[t * 3 + c];
          if (remap[v] == ~0u) remap[v] = (uint32_t)s.pos.size(), s.pos.push_back(low[i].v[v] * k), s.orig.push_back(v);
          s.idx.push_back(remap[v]);
        }
      }
      if (!s.idx.empty()) src.push_back(std::move(s));
    }
  for (Src &s : src) {
    xatlas::MeshDecl d;
    d.vertexCount = (uint32_t)s.pos.size();
    d.vertexPositionData = s.pos.data();
    d.vertexPositionStride = sizeof(V3);
    d.indexCount = (uint32_t)s.idx.size();
    d.indexData = s.idx.data();
    d.indexFormat = xatlas::IndexFormat::UInt32;
    xatlas::AddMeshError e = xatlas::AddMesh(xa, d, (uint32_t)src.size());
    if (e != xatlas::AddMeshError::Success) fprintf(stderr, "xatlas: %s\n", xatlas::StringForEnum(e));
  }
  xatlas::ChartOptions co;
  co.maxCost = o.chartCost, co.normalDeviationWeight = o.chartBend, co.normalSeamWeight = 0.0f, co.straightnessWeight = 3.0f, co.roundnessWeight = 0.01f, co.maxIterations = 3;
  xatlas::PackOptions po;
  po.resolution = o.size, po.padding = std::max(1, o.size / 512 * o.pad / 4), po.bilinear = true, po.bruteForce = false, po.rotateCharts = true;
  // xatlas estimates the density; shrink until everything fits one page.
  xatlas::ComputeCharts(xa, co);
  xatlas::PackCharts(xa, po);
  float tpu = xa->texelsPerUnit;
  for (int it = 0; it < 12 && (xa->atlasCount > 1 || xa->width > (uint32_t)o.size || xa->height > (uint32_t)o.size); it++) {
    tpu *= 0.965f;
    po.texelsPerUnit = tpu;
    xatlas::PackCharts(xa, po);
  }
  double t3 = now();
  const float W = (float)o.size;
  for (size_t m = 0; m < src.size(); m++) {
    const xatlas::Mesh &x = xa->meshes[m];
    uint32_t at = (uint32_t)out.atlas.v.size();
    for (uint32_t v = 0; v < x.vertexCount; v++) {
      const xatlas::Vertex &q = x.vertexArray[v];
      out.atlas.v.push_back({low[src[m].part].v[src[m].orig[q.xref]], {}, {q.uv[0] / W, q.uv[1] / W}, (uint32_t)src[m].part});
    }
    for (uint32_t k = 0; k < x.indexCount; k++) out.atlas.i.push_back(at + x.indexArray[k]);
  }
  if (o.verbose)
    for (size_t m = 0; m < src.size(); m++) printf("  %s%s %u charts, %zu tris\n", piece.parts[src[m].part].name.c_str(), src[m].hid ? " (hidden)" : "", xa->meshes[m].chartCount, src[m].idx.size() / 3);
  uint32_t charts = xa->chartCount;
  float util = xa->utilization ? xa->utilization[0] : 0;
  xatlas::Destroy(xa);
  parallelFor(out.atlas.v.size(), [&](size_t i) { Vtx &v = out.atlas.v[i]; v.n = norm(grad(piece.parts[v.part].f, v.p, 0.0015f, false)); }, 64);
  // Coarser versions on the same vertices: borders of charts slide along themselves.
  auto coarser = [&](int tris) {
    float err = 0;
    std::vector<uint32_t> res(out.atlas.i.size());
    size_t n = meshopt_simplify(res.data(), out.atlas.i.data(), out.atlas.i.size(), &out.atlas.v[0].p.x, out.atlas.v.size(), sizeof(Vtx), (size_t)tris * 3, 1e9f, meshopt_SimplifyErrorAbsolute, &err);
    res.resize(n);
    if (o.verbose) printf("  level of %zu tris: error %.2f mm\n", n / 3, err * 1000);
    return res;
  };
  out.atlas.mid = coarser(o.midTris);
  meshopt_optimizeVertexCache(out.atlas.mid.data(), out.atlas.mid.data(), out.atlas.mid.size(), out.atlas.v.size());
  meshopt_optimizeVertexCache(out.atlas.i.data(), out.atlas.i.data(), out.atlas.i.size(), out.atlas.v.size());
  meshopt_optimizeVertexCache(out.atlas.low.data(), out.atlas.low.data(), out.atlas.low.size(), out.atlas.lowV.size());

  // Rasterise the triangles into texel lists: position on the low surface plus owner.
  struct Texel { V3 p; int part; };
  auto raster = [&](int size) {
    std::vector<Texel> tx((size_t)size * size, Texel{{}, -1});
    std::vector<float> best((size_t)size * size, 1e9f);
    for (size_t t = 0; t < out.atlas.i.size(); t += 3) {
      const Vtx &A = out.atlas.v[out.atlas.i[t]], &B = out.atlas.v[out.atlas.i[t + 1]], &C = out.atlas.v[out.atlas.i[t + 2]];
      V2 a2 = A.uv * (float)size, b2 = B.uv * (float)size, c2 = C.uv * (float)size;
      float det = (b2.x - a2.x) * (c2.y - a2.y) - (c2.x - a2.x) * (b2.y - a2.y);
      if (std::fabs(det) < 1e-9f) continue;
      const float grow = 1.6f;
      int x0 = std::max(0, (int)std::floor(std::min(a2.x, std::min(b2.x, c2.x)) - grow)), x1 = std::min(size - 1, (int)std::ceil(std::max(a2.x, std::max(b2.x, c2.x)) + grow));
      int y0 = std::max(0, (int)std::floor(std::min(a2.y, std::min(b2.y, c2.y)) - grow)), y1 = std::min(size - 1, (int)std::ceil(std::max(a2.y, std::max(b2.y, c2.y)) + grow));
      for (int y = y0; y <= y1; y++)
        for (int x = x0; x <= x1; x++) {
          V2 q(x + 0.5f, y + 0.5f);
          float v = ((q.x - a2.x) * (c2.y - a2.y) - (c2.x - a2.x) * (q.y - a2.y)) / det;
          float w = ((b2.x - a2.x) * (q.y - a2.y) - (q.x - a2.x) * (b2.y - a2.y)) / det;
          float u = 1 - v - w;
          // How far outside, in texels.
          float outside = 0;
          if (u < 0 || v < 0 || w < 0) {
            auto seg = [&](V2 s, V2 e) { V2 d = e - s; float h = sat(dot(q - s, d) / std::max(dot(d, d), 1e-9f)); return len(q - s - d * h); };
            outside = std::min(seg(a2, b2), std::min(seg(b2, c2), seg(c2, a2)));
            if (outside > grow) continue;
            // Clamp to the triangle so the surface point stays sensible.
            u = std::max(u, 0.0f), v = std::max(v, 0.0f), w = std::max(w, 0.0f);
            float s = u + v + w;
            u /= s, v /= s, w /= s;
          }
          size_t at = (size_t)y * size + x;
          if (outside < best[at]) best[at] = outside, tx[at] = {A.p * u + B.p * v + C.p * w, (int)A.part};
        }
    }
    return tx;
  };
  auto settle = [&](const Field &f, V3 p, int n) {
    for (int i = 0; i < n; i++) {
      float d = f(p).d;
      V3 g = grad(f, p, 0.0009f, false);
      float l = len(g);
      if (l < 1e-9f) break;
      // Tetrahedral differences: |g| is 4*e per unit of slope.
      float slope = l / (4 * 0.0009f);
      p = p - g / l * clampf(d / std::max(slope, 0.4f), -0.004f, 0.004f);
    }
    return p;
  };
  auto spread = [](Bitmap &b, const std::vector<unsigned char> &full, int rounds) {
    // Fill the gutters so that small mip levels never pull in the background.
    std::vector<unsigned char> have = full;
    for (int r = 0; r < rounds; r++) {
      std::vector<unsigned char> next = have, px = b.px;
      parallelFor((size_t)b.h, [&](size_t y) {
        for (int x = 0; x < b.w; x++) {
          size_t at = y * b.w + x;
          if (have[at]) continue;
          int s[3] = {0, 0, 0}, n = 0;
          for (int dy = -1; dy <= 1; dy++)
            for (int dx = -1; dx <= 1; dx++) {
              int xx = x + dx, yy = (int)y + dy;
              if (xx < 0 || yy < 0 || xx >= b.w || yy >= b.h) continue;
              size_t q = (size_t)yy * b.w + xx;
              if (!have[q]) continue;
              for (int c = 0; c < 3; c++) s[c] += px[q * 3 + c];
              n++;
            }
          if (n) {
            for (int c = 0; c < 3; c++) b.px[at * 3 + c] = (unsigned char)(s[c] / n);
            next[at] = 1;
          }
        }
      }, 16);
      have.swap(next);
    }
    // Whatever is left takes the page's average.
    double s[3] = {0, 0, 0};
    size_t n = 0;
    for (size_t i = 0; i < have.size(); i++) if (full[i]) for (int c = 0; c < 3; c++) s[c] += b.px[i * 3 + c], n += c == 0;
    for (size_t i = 0; i < have.size(); i++) if (!have[i]) for (int c = 0; c < 3; c++) b.px[i * 3 + c] = (unsigned char)(s[c] / std::max<size_t>(1, n));
  };

  // Normals.
  {
    auto tx = raster(o.size);
    out.normal.w = out.normal.h = o.size;
    out.normal.px.assign((size_t)o.size * o.size * 3, 128);
    std::vector<unsigned char> full((size_t)o.size * o.size, 0);
    parallelFor(tx.size(), [&](size_t i) {
      if (tx[i].part < 0) return;
      const Field &f = piece.parts[tx[i].part].f;
      V3 p = settle(f, tx[i].p, 3);
      V3 g0 = norm(grad(f, p, 0.0008f, true));
      // Four more looks round the texel take the edge off aliasing.
      M3 fr = alignY(g0);
      V3 n = g0;
      const float r = 0.00055f;
      for (int k = 0; k < 4; k++) {
        float an = (k + 0.5f) * PI / 2;
        V3 q = p + fr * V3(std::cos(an) * r, 0, std::sin(an) * r);
        n += norm(grad(f, q, 0.0007f, true));
      }
      n = norm(n);
      for (int c = 0; c < 3; c++) out.normal.px[i * 3 + c] = (unsigned char)std::lround(clampf((&n.x)[c] * 127.5f + 127.5f, 0, 255));
      full[i] = 1;
    }, 256);
    spread(out.normal, full, 10);
  }
  double t4 = now();
  // Shade and mask at half size.
  {
    const int size = o.size / 2;
    auto tx = raster(size);
    out.shade.w = out.shade.h = out.mask.w = out.mask.h = size;
    out.shade.px.assign((size_t)size * size * 3, 128);
    out.mask.px.assign((size_t)size * size * 3, 0);
    std::vector<unsigned char> full((size_t)size * size, 0);
    parallelFor(tx.size(), [&](size_t i) {
      if (tx[i].part < 0) return;
      const int own = tx[i].part;
      const Field &f = piece.parts[own].f;
      V3 p = settle(f, tx[i].p, 3);
      V3 n = norm(grad(f, p, 0.0012f, false));
      M3 fr = alignY(n);
      V3 q = p + n * 0.0022f;
      float self = 0, rest = 0;
      for (int k = 0; k < o.rays; k++) {
        float u = (k + hash1((int)i, k, 1)) / o.rays, v = hash1((int)i, k, 2) * TAU, r = std::sqrt(u);
        V3 d = norm(fr * V3(r * std::cos(v), std::sqrt(1 - u) + 0.01f, r * std::sin(v)));
        const float far = 0.55f;
        float t = grids[own].march(q, d, 1e-4f, far);
        float open = t < 0 ? 1.0f : sq(t / far) * 0.9f;
        self += open;
        float tr = t;
        for (size_t j = 0; j < P; j++) {
          if ((int)j == own) continue;
          float s = grids[j].march(q, d, 1e-4f, tr < 0 ? far : tr);
          if (s > 0) tr = s;
        }
        rest += tr < 0 ? 1.0f : sq(tr / far) * 0.9f;
      }
      // Bend of the surface at two scales: above the middle convex, below it hollow.
      auto bend = [&](float r) {
        float s = 0;
        for (int k = 0; k < 8; k++) {
          float an = k * PI / 4;
          s += f(p + fr * V3(std::cos(an) * r, 0, std::sin(an) * r)).d;
        }
        return s / (8 * r);
      };
      float c = 1.1f * bend(0.0035f) + 0.9f * bend(0.012f);
      out.shade.px[i * 3] = (unsigned char)std::lround(255 * sat(self / o.rays));
      out.shade.px[i * 3 + 1] = (unsigned char)std::lround(255 * sat(rest / o.rays));
      out.shade.px[i * 3 + 2] = (unsigned char)std::lround(255 * sat(0.5f + c * 1.15f));
      // Material, softened over the texel.
      float trim = 0, iron = 0;
      for (int k = 0; k < 9; k++) {
        float an = k * PI / 4, r = k == 8 ? 0 : 0.0011f;
        int m = f(p + fr * V3(std::cos(an) * r, 0, std::sin(an) * r)).m;
        trim += m == METAL || m == EYE ? 1.0f : m == POLISH ? 0.5f : 0.0f;
        iron += m == IRON || m == EYE;  // (metal and iron at once: an eye)
      }
      out.mask.px[i * 3] = (unsigned char)std::lround(255 * trim / 9);
      out.mask.px[i * 3 + 1] = (unsigned char)std::lround(255 * iron / 9);
      out.mask.px[i * 3 + 2] = cells ? (unsigned char)std::lround(255 * sat(cells->border(p, own) / 0.05f)) : 255;
      full[i] = 1;
    }, 128);
    spread(out.shade, full, 8);
    spread(out.mask, full, 8);
  }
  // The far level carries light and material per vertex: x = light at rest, y = trim, z = iron, in the uv/normal spare room of Vtx.
  out.lowShade.resize(out.atlas.lowV.size());
  parallelFor(out.atlas.lowV.size(), [&](size_t i) {
    const Vtx &v = out.atlas.lowV[i];
    const Field &f = piece.parts[v.part].f;
    V3 n = v.n;
    M3 fr = alignY(n);
    float open = 0, trim = 0, iron = 0;
    const int K = 7, R = 14;
    for (int k = 0; k < K; k++) {
      V3 p = v.p;
      if (k) p = p + fr * V3(std::cos(k * PI / 3) * 0.014f, 0, std::sin(k * PI / 3) * 0.014f);
      p = settle(f, p, 3);
      int m = f(p).m;
      trim += m == METAL || m == EYE ? 1.0f : m == POLISH ? 0.5f : 0.0f;
      iron += m == IRON || m == EYE;  // (metal and iron at once: an eye)
      V3 q = p + n * 0.004f;
      for (int r = 0; r < R; r++) {
        float u = (r + hash1((int)i, k, r)) / R, a = hash1((int)i, k, r + 50) * TAU, s = std::sqrt(u);
        V3 d = norm(fr * V3(s * std::cos(a), std::sqrt(1 - u) + 0.01f, s * std::sin(a)));
        bool hit = false;
        for (size_t j = 0; j < P && !hit; j++) hit = grids[j].march(q, d, 1e-4f, 0.45f) > 0;
        open += !hit;
      }
    }
    out.lowShade[i] = {open / (K * R), trim / K, iron / K};
  }, 64);
  double t5 = now();
  if (o.verbose)
    printf("%-7s %6zu tris (%zu verts, %zu low), error %.2f mm, %u charts, %.0f%% filled, %.2f mm a texel | mesh %.1fs simplify %.1fs unwrap %.1fs normals %.1fs shade %.1fs\n", piece.name.c_str(), got,
           out.atlas.v.size(), out.atlas.low.size() / 3, b * 1000, charts, util * 100, 1000 / tpu, t1 - t0, t2 - t1, t3 - t2, t4 - t3, t5 - t4);
  return out;
}
