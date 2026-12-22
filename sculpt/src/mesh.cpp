#include "mesh.h"
#include "../third_party/meshoptimizer/meshoptimizer.h"
#include <cstring>
#include <unordered_map>

namespace {

/** Open-addressing map from a 64-bit edge key to a vertex number. */
class KeyMap {
public:
  explicit KeyMap(size_t n) {
    size_t c = 1024;
    while (c < n * 2) c <<= 1;
    k_.assign(c, ~0ull), v_.resize(c), mask_ = c - 1;
  }
  uint32_t get(uint64_t key, bool &fresh) {
    uint64_t h = key * 0x9E3779B97F4A7C15ull;
    size_t i = (h ^ (h >> 32)) & mask_;
    while (k_[i] != ~0ull && k_[i] != key) i = (i + 1) & mask_;
    fresh = k_[i] == ~0ull;
    if (fresh) k_[i] = key, v_[i] = n_++;
    return v_[i];
  }
  uint32_t size() const { return n_; }

private:
  std::vector<uint64_t> k_;
  std::vector<uint32_t> v_;
  size_t mask_;
  uint32_t n_ = 0;
};

// Six tetrahedra per cube round the main diagonal (0,0,0)-(1,1,1); neighbours always agree on faces.
const int TET[6][4] = {{0, 1, 3, 7}, {0, 3, 2, 7}, {0, 2, 6, 7}, {0, 6, 4, 7}, {0, 4, 5, 7}, {0, 5, 1, 7}};

}  // namespace

Mesh extract(const Part &part, const Grid &g) {
  const int B = Grid::B, N = Grid::N;
  const size_t nx = (size_t)g.bx * B + 1, ny = (size_t)g.by * B + 1;
  struct Tri {
    uint64_t k[3];
  };
  std::vector<std::vector<Tri>> out(g.index.size());
  parallelFor(g.index.size(), [&](size_t b) {
    if (g.index[b] < 0) return;
    const float *q = &g.data[(size_t)g.index[b] * Grid::N3];
    int bi = b % g.bx, bj = (b / g.bx) % g.by, bk = (int)(b / ((size_t)g.bx * g.by));
    auto &tris = out[b];
    for (int k = 0; k < B; k++)
      for (int j = 0; j < B; j++)
        for (int i = 0; i < B; i++) {
          float d[8];
          int in = 0;
          for (int c = 0; c < 8; c++) {
            d[c] = q[(k + ((c >> 2) & 1)) * N * N + (j + ((c >> 1) & 1)) * N + i + (c & 1)];
            in += d[c] < 0;
          }
          if (in == 0 || in == 8) continue;
          size_t gx = (size_t)bi * B + i, gy = (size_t)bj * B + j, gz = (size_t)bk * B + k;
          auto corner = [&](int c) { return (gz + ((c >> 2) & 1)) * nx * ny + (gy + ((c >> 1) & 1)) * nx + gx + (c & 1); };
          // An edge is named by its lower corner and which corner of the cube it runs to.
          auto edge = [&](int a, int c) -> uint64_t {
            int lo = std::min(a, c), hi = std::max(a, c);
            return (uint64_t)corner(lo) * 8 + (hi ^ lo);
          };
          for (auto &t : TET) {
            int neg[4], pos[4], nn = 0, np = 0;
            for (int c = 0; c < 4; c++) (d[t[c]] < 0 ? neg[nn++] : pos[np++]) = c;
            if (nn == 0 || nn == 4) continue;
            // Orientation of the tetrahedron's own corner order is fixed; use the permutation's parity.
            auto parity = [&](int a, int b2, int c, int e) {
              int p[4] = {a, b2, c, e}, s = 0;
              for (int x = 0; x < 4; x++) for (int y = x + 1; y < 4; y++) s += p[x] > p[y];
              return s & 1;
            };
            auto add = [&](uint64_t a, uint64_t b2, uint64_t c, bool flip) {
              if (flip) std::swap(b2, c);
              tris.push_back({{a, b2, c}});
            };
            if (nn == 1) {
              int a = neg[0];
              bool f = parity(a, pos[0], pos[1], pos[2]);
              add(edge(t[a], t[pos[0]]), edge(t[a], t[pos[1]]), edge(t[a], t[pos[2]]), f);
            } else if (nn == 3) {
              int a = pos[0];
              bool f = !parity(a, neg[0], neg[1], neg[2]);
              add(edge(t[a], t[neg[0]]), edge(t[a], t[neg[1]]), edge(t[a], t[neg[2]]), f);
            } else {
              bool f = parity(neg[0], neg[1], pos[0], pos[1]);
              uint64_t e00 = edge(t[neg[0]], t[pos[0]]), e01 = edge(t[neg[0]], t[pos[1]]), e10 = edge(t[neg[1]], t[pos[0]]), e11 = edge(t[neg[1]], t[pos[1]]);
              add(e00, e01, e11, f);
              add(e00, e11, e10, f);
            }
          }
        }
  }, 8);
  size_t n = 0;
  for (auto &o : out) n += o.size();
  Mesh m;
  m.i.reserve(n * 3);
  KeyMap map(n);
  std::vector<uint64_t> keys;
  keys.reserve(n / 2 + 16);
  for (auto &o : out)
    for (auto &t : o) {
      uint32_t id[3];
      for (int c = 0; c < 3; c++) {
        bool fresh;
        id[c] = map.get(t.k[c], fresh);
        if (fresh) keys.push_back(t.k[c]);
      }
      m.i.insert(m.i.end(), {id[0], id[1], id[2]});
    }
  m.v.resize(keys.size());
  parallelFor(keys.size(), [&](size_t e) {
    uint64_t c = keys[e] / 8;
    int dir = keys[e] % 8;
    size_t x = c % nx, y = (c / nx) % ny, z = c / (nx * ny);
    V3 a = g.lo + V3(x, y, z) * g.h, b = a + V3(dir & 1, (dir >> 1) & 1, (dir >> 2) & 1) * g.h;
    // Bisect on the real field: the crossing is exact, not the grid's straight-line guess.
    float da = part.f(a).d, db = part.f(b).d;
    float lo = 0, hi = 1;
    bool inA = da < 0;
    if (inA != (db < 0)) {
      float t = clampf(da / (da - db), 0.05f, 0.95f);
      for (int it = 0; it < 5; it++) {
        float d = part.f(mix(a, b, t)).d;
        if ((d < 0) == inA) lo = t, da = d; else hi = t, db = d;
        t = mix(lo, hi, clampf(da / (da - db), 0.1f, 0.9f));
      }
      lo = hi = t;
    } else lo = hi = 0.5f;
    m.v[e] = mix(a, b, clampf(lo, 0.02f, 0.98f));
  }, 512);
  return m;
}

size_t openEdges(const Mesh &m) {
  std::unordered_map<uint64_t, int> e;
  e.reserve(m.i.size());
  for (size_t t = 0; t < m.i.size(); t += 3)
    for (int c = 0; c < 3; c++) {
      uint64_t a = m.i[t + c], b = m.i[t + (c + 1) % 3];
      if (a < b) e[(a << 32) | b]++; else e[(b << 32) | a]--;
    }
  size_t bad = 0;
  for (auto &k : e) bad += k.second != 0;
  return bad;
}

float areaOf(const Mesh &m) {
  double a = 0;
  for (size_t t = 0; t < m.i.size(); t += 3) a += 0.5 * len(cross(m.v[m.i[t + 1]] - m.v[m.i[t]], m.v[m.i[t + 2]] - m.v[m.i[t]]));
  return (float)a;
}

void dropSealed(Mesh &m, const Grid &g) {
  std::vector<uint32_t> root(m.v.size());
  for (size_t i = 0; i < root.size(); i++) root[i] = (uint32_t)i;
  auto find = [&](uint32_t a) { while (root[a] != a) a = root[a] = root[root[a]]; return a; };
  for (size_t t = 0; t < m.i.size(); t += 3) {
    uint32_t a = find(m.i[t]);
    root[find(m.i[t + 1])] = a;
    root[find(m.i[t + 2])] = a;
  }
  std::unordered_map<uint32_t, std::vector<size_t>> shells;
  for (size_t t = 0; t < m.i.size(); t += 3) shells[find(m.i[t])].push_back(t);
  std::vector<uint32_t> keep;
  for (auto &s : shells) {
    // Tiny crumbs go as well.
    bool open = false;
    if (s.second.size() > 60) {
      for (int k = 0; k < 400 && !open; k++) {
        size_t t = s.second[(size_t)(hash1(k, 1, 2) * s.second.size()) % s.second.size()];
        V3 a = m.v[m.i[t]], b = m.v[m.i[t + 1]], c = m.v[m.i[t + 2]];
        V3 n = norm(cross(b - a, c - a)), p = (a + b + c) / 3 + n * (g.h * 0.6f);
        M3 f = alignY(n);
        float u = hash1(k, 3, 4), v = hash1(k, 5, 6) * TAU, r = std::sqrt(u);
        V3 d = f * V3(r * std::cos(v), std::sqrt(1 - u) + 0.02f, r * std::sin(v));
        open = g.march(p, norm(d), 1e-4f, 10) < 0;
      }
    }
    if (open) for (size_t t : s.second) keep.insert(keep.end(), {m.i[t], m.i[t + 1], m.i[t + 2]});
  }
  m.i.swap(keep);
  std::vector<uint32_t> remap(m.v.size(), ~0u);
  std::vector<V3> v;
  for (auto &i : m.i) {
    if (remap[i] == ~0u) remap[i] = (uint32_t)v.size(), v.push_back(m.v[i]);
    i = remap[i];
  }
  m.v.swap(v);
}

Mesh simplify(const Mesh &m, float error) {
  Mesh o;
  o.i.resize(m.i.size());
  float got = 0;
  size_t n = meshopt_simplify(o.i.data(), m.i.data(), m.i.size(), &m.v[0].x, m.v.size(), sizeof(V3), 0, error, meshopt_SimplifyErrorAbsolute, &got);
  o.i.resize(n);
  std::vector<uint32_t> remap(m.v.size(), ~0u);
  for (auto &i : o.i) {
    if (remap[i] == ~0u) remap[i] = (uint32_t)o.v.size(), o.v.push_back(m.v[i]);
    i = remap[i];
  }
  return o;
}
