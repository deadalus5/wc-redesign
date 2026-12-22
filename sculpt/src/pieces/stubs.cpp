#include "../common.h"
static Piece stub(const char *n, float h) {
  Piece p; p.name = n; p.height = h;
  p.parts.push_back({"root", "", {}, {-0.5f, 0, -0.5f}, {0.5f, h, 0.5f}, [h](V3 q) { return S{cylinder(q - V3(0, h / 2, 0), 0.3f, h / 2, 0.02f), STONE}; }});
  return p;
}
