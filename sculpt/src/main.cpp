#include "engine.h"
#include "bake.h"
#include "mesh.h"
#include "../third_party/stb/stb_image_write.h"
#include <chrono>
#include <cstdio>
#include <cstring>
#include <sstream>

static double now() { return std::chrono::duration<double>(std::chrono::steady_clock::now().time_since_epoch()).count(); }

static Piece make(const std::string &n) {
  if (n == "pawn") return makePawn();
  if (n == "rook") return makeRook();
  if (n == "knight") return makeKnight();
  if (n == "bishop") return makeBishop();
  if (n == "queen") return makeQueen();
  if (n == "king") return makeKing();
  fprintf(stderr, "no such piece: %s\n", n.c_str());
  exit(1);
}

static Built buildGrids(const Piece &p, float cell, const Pose *pose) {
  Built b;
  b.piece = &p;
  b.grids.resize(p.parts.size());
  for (size_t i = 0; i < p.parts.size(); i++) b.grids[i].build(p.parts[i], cell);
  b.x = solvePose(p, pose);
  return b;
}

static std::vector<std::string> split(const std::string &s, char c) {
  std::vector<std::string> out;
  std::stringstream ss(s);
  std::string t;
  while (std::getline(ss, t, c)) if (!t.empty()) out.push_back(t);
  return out;
}

static Camera viewOf(const Piece &p, const std::string &v) {
  Camera c;
  float H = p.height, mid = H * 0.5f;
  auto orbit = [&](float yaw, float pitch, float dist, V3 at) {
    c.at = at;
    c.eye = at + V3(std::sin(rad(yaw)) * std::cos(rad(pitch)), std::sin(rad(pitch)), std::cos(rad(yaw)) * std::cos(rad(pitch))) * dist;
  };
  float fit = H * 1.12f / (2 * std::tan(rad(12.0f)));
  c.fov = 24;
  if (v == "front") orbit(0, 3, fit, {0, mid, 0});
  else if (v == "quarter") orbit(-34, 9, fit, {0, mid, 0});
  else if (v == "quarter2") orbit(38, 9, fit, {0, mid, 0});
  else if (v == "side") orbit(90, 3, fit, {0, mid, 0});
  else if (v == "sideR") orbit(-90, 3, fit, {0, mid, 0});
  else if (v == "back") orbit(180, 6, fit, {0, mid, 0});
  else if (v == "backq") orbit(145, 10, fit, {0, mid, 0});
  else if (v == "seat") orbit(180 + 8, 44, fit * 1.05f, {0, mid, 0});
  else if (v == "seatf") orbit(-12, 44, fit * 1.05f, {0, mid, 0});
  else if (v == "top") orbit(0, 80, fit * 0.7f, {0, H * 0.8f, 0});
  else if (v == "face") orbit(0, 2, p.faceSize / (2 * std::tan(rad(12.0f))), p.face);
  else if (v == "faceq") orbit(-35, 6, p.faceSize / (2 * std::tan(rad(12.0f))), p.face);
  else if (v == "faceq2") orbit(40, 4, p.faceSize / (2 * std::tan(rad(12.0f))), p.face);
  else if (v == "faces") orbit(90, 2, p.faceSize / (2 * std::tan(rad(12.0f))), p.face);
  else if (v == "facelow") orbit(-20, -22, p.faceSize / (2 * std::tan(rad(12.0f))), p.face);
  else if (v == "hero") orbit(-28, -6, fit * 0.72f, {0, H * 0.62f, 0});
  else if (v == "base") orbit(-25, 14, 1.2f / (2 * std::tan(rad(12.0f))), {0, 0.35f, 0});
  else if (v == "mid") orbit(-15, 5, H * 0.55f / (2 * std::tan(rad(12.0f))), {0, H * 0.45f, 0});
  else if (v == "wide") orbit(-40, 10, fit * 1.35f, {0, mid, 0.2f});
  else if (v == "wides") orbit(-90, 6, fit * 1.35f, {0, mid, 0.2f});
  else { fprintf(stderr, "no such view: %s\n", v.c_str()); exit(1); }
  return c;
}

int main(int argc, char **argv) {
  std::map<std::string, std::string> opt;
  std::vector<std::string> pos;
  for (int i = 1; i < argc; i++) {
    std::string a = argv[i];
    size_t e = a.find('=');
    if (a.rfind("--", 0) == 0 && e != std::string::npos) opt[a.substr(2, e - 2)] = a.substr(e + 1);
    else pos.push_back(a);
  }
  auto get = [&](const char *k, const std::string &d) { return opt.count(k) ? opt[k] : d; };
  if (pos.size() >= 2 && pos[0] == "check") {
    // Every part of a piece must come out as one closed mesh.
    int bad = 0;
    for (auto &n : split(pos[1] == "all" ? "pawn,rook,knight,bishop,queen,king" : pos[1], ',')) {
      Piece p = make(n);
      std::vector<std::string> lines(p.parts.size());
      for (size_t i = 0; i < p.parts.size(); i++) {
        Grid g;
        g.build(p.parts[i], std::stof(get("cell", "0.004")));
        Mesh m = extract(p.parts[i], g);
        size_t before = m.i.size() / 3, open = openEdges(m);
        dropSealed(m, g);
        // Solid that touches its bounding box has been cut off by it.
        V3 lo(1e9f, 1e9f, 1e9f), hi(-1e9f, -1e9f, -1e9f);
        for (auto &v : m.v) lo = {std::min(lo.x, v.x), std::min(lo.y, v.y), std::min(lo.z, v.z)}, hi = {std::max(hi.x, v.x), std::max(hi.y, v.y), std::max(hi.z, v.z)};
        const Part &q = p.parts[i];
        bool cut = lo.x < q.lo.x - 0.010f || lo.y < q.lo.y - 0.010f || lo.z < q.lo.z - 0.010f || hi.x > q.hi.x + 0.010f || hi.y > q.hi.y + 0.010f || hi.z > q.hi.z + 0.010f;
        printf("%-7s %-8s %8zu tris, %6zu sealed off, %zu open edges, area %.3f%s\n", n.c_str(), q.name.c_str(), m.i.size() / 3, before - m.i.size() / 3, open, areaOf(m), cut ? "  <-- TOUCHES ITS BOUNDS" : "");
        bad += open > 0 || cut;
      }
    }
    printf("%s\n", bad ? "problems found" : "all closed");
    return bad > 0;
  }
  if (pos.size() >= 3 && pos[0] == "build") {
    // build <pieces> <folder>: meshes and textures, raw, for pack.py.
    for (auto &n : split(pos[1] == "all" ? "pawn,rook,knight,bishop,queen,king" : pos[1], ',')) {
      Piece p = make(n);
      BakeOptions o;
      o.size = std::stoi(get("size", "2048"));
      o.tris = std::stoi(get("tris", n == "pawn" ? "26000" : "42000"));
      o.midTris = std::stoi(get("mid", n == "pawn" ? "11000" : "17000"));
      o.lowTris = std::stoi(get("low", n == "pawn" ? "3200" : "5200"));
      o.rays = std::stoi(get("rays", "64"));
      o.cell = std::stof(get("cell", "0.003"));
      o.chartCost = std::stof(get("cost", "8")), o.chartBend = std::stof(get("bend", "0.8")), o.pad = std::stoi(get("pad", "2"));
      std::vector<Grid> grids;
      Cells cells = makeCells(p, grids, std::stoi(get("chunks", n == "pawn" ? "46" : "72")), 5);
      Baked b = bake(p, o, &cells, grids);
      std::string base = pos[2] + "/" + n;
      stbi_write_png((base + "_normal.png").c_str(), b.normal.w, b.normal.h, 3, b.normal.px.data(), b.normal.w * 3);
      stbi_write_png((base + "_shade.png").c_str(), b.shade.w, b.shade.h, 3, b.shade.px.data(), b.shade.w * 3);
      stbi_write_png((base + "_mask.png").c_str(), b.mask.w, b.mask.h, 3, b.mask.px.data(), b.mask.w * 3);
      FILE *f = fopen((base + ".bin").c_str(), "wb");
      uint32_t head[6] = {(uint32_t)b.atlas.v.size(), (uint32_t)b.atlas.i.size(), (uint32_t)b.atlas.mid.size(), (uint32_t)b.atlas.lowV.size(), (uint32_t)b.atlas.low.size(), (uint32_t)cells.seed.size()};
      fwrite(head, 4, 6, f);
      fwrite(b.atlas.v.data(), sizeof(Vtx), b.atlas.v.size(), f);
      fwrite(b.atlas.i.data(), 4, b.atlas.i.size(), f);
      fwrite(b.atlas.mid.data(), 4, b.atlas.mid.size(), f);
      fwrite(b.atlas.lowV.data(), sizeof(Vtx), b.atlas.lowV.size(), f);
      fwrite(b.lowShade.data(), sizeof(V3), b.lowShade.size(), f);
      fwrite(b.atlas.low.data(), 4, b.atlas.low.size(), f);
      fwrite(cells.seed.data(), sizeof(V3), cells.seed.size(), f);
      fwrite(cells.part.data(), 4, cells.part.size(), f);
      fclose(f);
      f = fopen((base + ".json").c_str(), "w");
      auto v3 = [](V3 v) { char t[96]; snprintf(t, sizeof t, "[%.5f,%.5f,%.5f]", v.x, v.y, v.z); return std::string(t); };
      fprintf(f, "{\n  \"name\": \"%s\", \"height\": %.4f, \"radius\": %.4f,\n  \"parts\": [\n", n.c_str(), p.height, p.radius);
      for (size_t i = 0; i < p.parts.size(); i++) {
        const Part &q = p.parts[i];
        int up = -1;
        for (size_t j = 0; j < p.parts.size(); j++) if (p.parts[j].name == q.parent) up = (int)j;
        fprintf(f, "    {\"name\": \"%s\", \"parent\": %d, \"pivot\": %s, \"axis\": %s}%s\n", q.name.c_str(), up, v3(q.pivot).c_str(), v3(q.axis).c_str(), i + 1 < p.parts.size() ? "," : "");
      }
      fprintf(f, "  ],\n  \"marks\": {");
      bool first = true;
      for (auto &m : p.marks) fprintf(f, "%s\n    \"%s\": %s", first ? "" : ",", m.first.c_str(), v3(m.second).c_str()), first = false;
      fprintf(f, "\n  }\n}\n");
      fclose(f);
    }
    return 0;
  }
  if (pos.size() < 3) {
    printf("sculpt preview <piece> <out.png> [--views=front,quarter,side,back] [--cell=0.004] [--pose=name|apart] [--w=420] [--h=1000] [--look=0]\n"
           "sculpt lineup <all|piece,piece> <out.png>\n");
    return 1;
  }
  if (pos[0] == "preview") {
    double t0 = now();
    Piece p = make(pos[1]);
    const Pose *pose = nullptr;
    std::string pn = get("pose", "");
    Pose apart;
    if (pn == "apart") {
      // Limbs and weapons drawn off to the sides, to see what they lay on.
      for (auto &q : p.parts) {
        bool left = q.pivot.x > 0;
        if (q.name == "lUpper" || q.name == "rUpper" || q.name == "lLeg" || q.name == "rLeg") apart[q.name].t = V3(left ? 0.42f : -0.42f, 0, 0);
        else if (q.name == "sword" || q.name == "staff" || q.name == "mace" || q.name == "shield") apart[q.name].t = V3(q.pivot.x > 0.05f ? 0.9f : -0.9f, 0, 0);
      }
      pose = &apart;
    } else if (!pn.empty()) {
      if (!p.poses.count(pn)) { fprintf(stderr, "no such pose: %s\n", pn.c_str()); return 1; }
      pose = &p.poses[pn];
    }
    std::vector<Built> scene;
    scene.push_back(buildGrids(p, std::stof(get("cell", "0.004")), pose));
    double t1 = now();
    auto views = split(get("views", "front,quarter,side,back"), ',');
    int w = std::stoi(get("w", "420")), h = std::stoi(get("h", "1000"));
    Image img(w * (int)views.size(), h);
    for (size_t i = 0; i < views.size(); i++) renderView(scene, {}, {}, viewOf(p, views[i]), img, (int)i * w, 0, w, h, std::stoi(get("look", "0")));
    savePng(pos[2], img);
    size_t bytes = 0;
    for (auto &g : scene[0].grids) bytes += g.data.size() * 4;
    printf("%s: %zu parts, grid %.0f MB in %.1fs, render %.1fs\n", pos[1].c_str(), p.parts.size(), bytes / 1e6, t1 - t0, now() - t1);
    return 0;
  }
  if (pos[0] == "lineup") {
    auto names = pos[1] == "all" ? std::vector<std::string>{"pawn", "rook", "knight", "bishop", "queen", "king"} : split(pos[1], ',');
    std::vector<Piece> ps;
    for (auto &n : names) ps.push_back(make(n));
    std::vector<Built> scene;
    std::vector<V3> off;
    std::vector<float> yaw;
    float step = std::stof(get("step", "1.25"));
    for (size_t i = 0; i < ps.size(); i++) {
      scene.push_back(buildGrids(ps[i], std::stof(get("cell", "0.006")), nullptr));
      off.push_back({(i - (ps.size() - 1) * 0.5f) * step, 0, 0});
      yaw.push_back(rad(std::stof(get("yaw", "0"))));
    }
    int w = std::stoi(get("w", "1900")), h = std::stoi(get("h", "800"));
    Image img(w, h);
    Camera c;
    float pitch = rad(std::stof(get("pitch", "8")));
    c.at = {0, std::stof(get("y", "1.25")), 0};
    c.fov = std::stof(get("fov", "20"));
    float dist = std::stof(get("dist", "9.5"));
    float side = rad(std::stof(get("side", "0")));
    c.eye = c.at + V3(std::sin(side) * std::cos(pitch), std::sin(pitch), std::cos(side) * std::cos(pitch)) * dist;
    renderView(scene, off, yaw, c, img, 0, 0, w, h, std::stoi(get("look", "0")));
    savePng(pos[2], img);
    return 0;
  }
  return 1;
}
