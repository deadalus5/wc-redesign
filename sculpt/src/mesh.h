#pragma once
#include "engine.h"

struct Mesh {
  std::vector<V3> v;
  std::vector<uint32_t> i;
};

/** Closed triangle mesh of a part, by marching tetrahedra over its sampled grid. */
Mesh extract(const Part &p, const Grid &g);
/** Drops shells nobody can see from outside (hollows sealed inside the stone). */
void dropSealed(Mesh &m, const Grid &g);
/** Simplify to an absolute error in metres. */
Mesh simplify(const Mesh &m, float error);
float areaOf(const Mesh &m);
/** Number of edges that do not have exactly one partner running the other way. */
size_t openEdges(const Mesh &m);
