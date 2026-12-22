#pragma once
// A piece is a handful of rigid stone parts. Each part is one closed solid given by its distance
// field, modelled in place (piece space, at rest), and hangs from a parent part at a joint.
#include "sdf.h"
#include <atomic>
#include <functional>
#include <map>
#include <string>
#include <thread>
#include <vector>

using Field = std::function<S(V3)>;

struct Part {
  std::string name;
  std::string parent;  ///< the part it hangs from; empty for the root
  V3 pivot;            ///< joint centre, piece space
  V3 lo, hi;           ///< bounds of the solid, piece space
  Field f;
  float detail = 1;  ///< texels per metre relative to the piece's average
  float tris = 1;    ///< share of triangles relative to its area
  V3 axis{1, 0, 0};  ///< hinge axis at rest, for fingers and jaws
};

/** Turn (and shift) of one part about its joint. */
struct Turn {
  M3 r;
  V3 t;
};
using Pose = std::map<std::string, Turn>;

struct Piece {
  std::string name;
  float height = 2;
  float radius = 0.45f;
  std::vector<Part> parts;
  std::map<std::string, Pose> poses;
  /** Named points at rest that the game needs: joints, grips, blade tips. */
  std::map<std::string, V3> marks;
  /** Where to look for a close-up. */
  V3 face{0, 1.8f, 0.1f};
  float faceSize = 0.5f;
};

template <class F> void parallelFor(size_t n, F &&fn, size_t grain = 1) {
  unsigned k = std::max(1u, std::thread::hardware_concurrency());
  std::atomic<size_t> next{0};
  std::vector<std::thread> pool;
  for (unsigned t = 0; t < k; t++)
    pool.emplace_back([&] {
      for (;;) {
        size_t a = next.fetch_add(grain);
        if (a >= n) return;
        for (size_t i = a; i < std::min(n, a + grain); i++) fn(i);
      }
    });
  for (auto &t : pool) t.join();
}

/** Distances sampled near the surface only: bricks of 8 cubed cells, empty space stored as one number. */
class Grid {
public:
  static constexpr int B = 8, N = 9, N3 = N * N * N;
  V3 lo;
  float h = 0.003f;
  int bx = 0, by = 0, bz = 0;
  std::vector<int> index;    ///< per brick: slot in `data`, or -1
  std::vector<float> centre;  ///< per brick: distance at its centre
  std::vector<float> data;

  void build(const Part &p, float cell);
  /** Distance, trilinear. Outside the box: at least the distance to the box. */
  float at(V3 p) const;
  /** First hit along the ray (origin, unit direction), or a negative number. */
  float march(V3 o, V3 d, float tmin, float tmax) const;
  V3 hi() const { return lo + V3(bx * B * h, by * B * h, bz * B * h); }
};

/** Gradient of a part's real field, normalised. */
inline V3 normalOf(const Field &f, V3 p, float e) {
  const V3 a(1, -1, -1), b(-1, -1, 1), c(-1, 1, -1), d(1, 1, 1);
  return norm(a * f(p + a * e).d + b * f(p + b * e).d + c * f(p + c * e).d + d * f(p + d * e).d);
}

struct Xform {
  M3 r;
  V3 t;  // world = r * p + t
  V3 fwd(V3 p) const { return r * p + t; }
  V3 back(V3 p) const { return r.inv(p - t); }
};
std::vector<Xform> solvePose(const Piece &piece, const Pose *pose);

struct Image {
  int w = 0, h = 0;
  std::vector<V3> px;
  Image(int a = 0, int b = 0) : w(a), h(b), px((size_t)a * b) {}
};

struct Camera {
  V3 eye, at;
  float fov = 24;
  /** Orthographic height in metres when above zero. */
  float ortho = 0;
};
struct Built {
  const Piece *piece;
  std::vector<Grid> grids;
  std::vector<Xform> x;
};
void renderView(const std::vector<Built> &scene, const std::vector<V3> &offsets, const std::vector<float> &yaw, Camera cam, Image &out, int x0, int y0, int w, int h, int look = 0);
void savePng(const std::string &file, const Image &img);

// Every piece's sculptor.
Piece makePawn();
Piece makeRook();
Piece makeKnight();
Piece makeBishop();
Piece makeQueen();
Piece makeKing();
