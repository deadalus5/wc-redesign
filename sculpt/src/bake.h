#pragma once
#include "mesh.h"

struct Vtx {
  V3 p, n;
  V2 uv;
  uint32_t part;
};
struct Atlas {
  std::vector<Vtx> v;
  std::vector<uint32_t> i;     ///< full detail
  std::vector<uint32_t> mid;   ///< the same vertices, fewer triangles
  /** For distant views: its own few vertices, no texture; shading is carried per vertex. */
  std::vector<Vtx> lowV;
  std::vector<uint32_t> low;
};
struct Bitmap {
  int w = 0, h = 0;
  std::vector<unsigned char> px;  // RGB
};
struct Baked {
  Atlas atlas;
  Bitmap normal, shade, mask;
  std::vector<V3> lowShade;  ///< far level: light at rest, trim, iron
};
struct BakeOptions {
  int size = 2048;
  int tris = 40000, midTris = 16000, lowTris = 5000;
  float cell = 0.003f;
  int rays = 64;
  float chartCost = 3, chartBend = 1.6f;
  int pad = 4;  ///< gutter at 2048, texels
  bool verbose = true;
};

/** Stone cells for the breaking of a piece: seeds, and the warp that makes the breaks uneven. */
struct Cells {
  std::vector<V3> seed;
  std::vector<int> part;  ///< cells belong to one part
  V3 lo, hi;
  /** Shift of a point in the uneven stone. */
  static V3 warp(V3 p);
  /** Distance from a point of a part's surface to the nearest border between its cells. */
  float border(V3 p, int part) const;
};
Cells makeCells(const Piece &p, const std::vector<Grid> &grids, int count, uint32_t seed);

Baked bake(const Piece &p, const BakeOptions &o, const Cells *cells, std::vector<Grid> &grids);
