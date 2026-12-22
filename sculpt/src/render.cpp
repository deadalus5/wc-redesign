#define STB_IMAGE_WRITE_IMPLEMENTATION
#include "../third_party/stb/stb_image_write.h"
#include "engine.h"

std::vector<Xform> solvePose(const Piece &piece, const Pose *pose) {
  std::vector<Xform> out(piece.parts.size());
  std::map<std::string, size_t> at;
  for (size_t i = 0; i < piece.parts.size(); i++) {
    const Part &p = piece.parts[i];
    at[p.name] = i;
    Turn turn;
    if (pose) {
      auto it = pose->find(p.name);
      if (it != pose->end()) turn = it->second;
    }
    // local: about the pivot
    Xform local;
    local.r = turn.r;
    local.t = p.pivot + turn.t - turn.r * p.pivot;
    if (!p.parent.empty()) {
      const Xform &up = out[at.at(p.parent)];
      out[i].r = up.r * local.r;
      out[i].t = up.r * local.t + up.t;
    } else out[i] = local;
  }
  return out;
}

struct Hit {
  float t = 1e9f;
  int b = -1, part = -1;
};

struct Placed {
  const Built *b;
  Xform w;  // piece -> world
};

static Hit trace(const std::vector<Placed> &s, V3 o, V3 d, float tmax, bool any = false) {
  Hit best;
  best.t = tmax;
  for (size_t b = 0; b < s.size(); b++) {
    // Rough bound: a tall cylinder round the piece.
    V3 c = s[b].w.t + V3(0, s[b].b->piece->height * 0.5f, 0);
    V3 oc = c - o;
    float tc = dot(oc, d);
    float d2 = dot(oc, oc) - tc * tc, R = s[b].b->piece->height * 1.1f;
    if (d2 > R * R) continue;
    V3 o1 = s[b].w.back(o), d1 = s[b].w.r.inv(d);
    for (size_t i = 0; i < s[b].b->grids.size(); i++) {
      const Xform &x = s[b].b->x[i];
      V3 o2 = x.back(o1), d2v = x.r.inv(d1);
      float t = s[b].b->grids[i].march(o2, d2v, 1e-4f, best.t);
      if (t > 0 && t < best.t) {
        best.t = t, best.b = (int)b, best.part = (int)i;
        if (any) return best;
      }
    }
  }
  return best;
}

static V3 cosine(V3 n, float u, float v) {
  float r = std::sqrt(u), a = TAU * v;
  M3 m = alignY(n);
  return m * V3(r * std::cos(a), std::sqrt(std::max(0.0f, 1 - u)), r * std::sin(a));
}

void renderView(const std::vector<Built> &scene, const std::vector<V3> &offsets, const std::vector<float> &yaw, Camera cam, Image &out, int x0, int y0, int w, int h, int look) {
  std::vector<Placed> s;
  for (size_t i = 0; i < scene.size(); i++) s.push_back({&scene[i], {rotY(i < yaw.size() ? yaw[i] : 0), i < offsets.size() ? offsets[i] : V3()}});
  V3 f = norm(cam.at - cam.eye), r = norm(cross(f, V3(0, 1, 0))), u = cross(r, f);
  const V3 key = norm(look == 2 ? V3(-0.25f, 0.8f, 0.55f) : V3(-0.62f, 0.72f, 0.5f)), rim = norm(V3(0.75f, 0.45f, -0.65f));
  parallelFor((size_t)h, [&](size_t yy) {
    for (int xx = 0; xx < w; xx++) {
      float a = (xx + 0.5f - w * 0.5f) / h, b = (h * 0.5f - yy - 0.5f) / h;
      V3 o = cam.eye, d;
      if (cam.ortho > 0) o = cam.eye + r * (a * cam.ortho) + u * (b * cam.ortho), d = f;
      else {
        float k = 2 * std::tan(rad(cam.fov) * 0.5f);
        d = norm(f + r * (a * k) + u * (b * k));
      }
      V3 c = look == 1 ? V3(0.55f, 0.56f, 0.58f) : V3(0.035f, 0.038f, 0.045f) * (1.4f - 0.9f * len(V2(a, b)));
      Hit hit = trace(s, o, d, 100);
      float floorT = d.y < -1e-4f ? -o.y / d.y : -1;
      bool floor = floorT > 0 && floorT < hit.t;
      if (hit.b >= 0 || floor) {
        V3 p, n, alb(0.5f, 0.5f, 0.5f);
        float gloss = 0.1f, spec = 0.05f;
        V3 specTint(1, 1, 1);
        if (floor) {
          p = o + d * floorT;
          n = V3(0, 1, 0);
          alb = look == 1 ? V3(0.42f, 0.42f, 0.42f) : V3(0.1f, 0.1f, 0.11f);
        } else {
          p = o + d * hit.t;
          const Placed &pl = s[hit.b];
          const Part &part = pl.b->piece->parts[hit.part];
          const Xform &x = pl.b->x[hit.part];
          V3 lp = x.back(pl.w.back(p));
          for (int it = 0; it < 2; it++) lp = lp - normalOf(part.f, lp, 0.0006f) * clampf(part.f(lp).d, -0.004f, 0.004f);
          n = pl.w.r * (x.r * normalOf(part.f, lp, 0.0006f));
          if (dot(n, d) > 0) n = norm(n - d * (dot(n, d) * 1.02f));
          int m = part.f(lp).m;
          alb = m == METAL ? V3(0.30f, 0.21f, 0.08f) : m == IRON ? V3(0.05f, 0.05f, 0.055f) : m == POLISH ? V3(0.56f, 0.54f, 0.50f) : V3(0.52f, 0.50f, 0.46f);
          if (m == METAL) spec = 0.8f, specTint = V3(1.0f, 0.76f, 0.36f), gloss = 0.5f;
          if (m == IRON) spec = 0.5f, specTint = V3(0.6f, 0.62f, 0.66f), gloss = 0.4f;
          if (m == POLISH) spec = 0.10f, gloss = 0.55f;
          if (m == EYE) alb = alb * 0.75f;
        }
        V3 q = p + n * 0.0025f;
        // Light: a big soft key, a cool rim, sky through eight occlusion rays.
        uint32_t seed = hashu((int)xx, (int)yy, 7);
        auto rnd = [&]() { seed = seed * 1664525u + 1013904223u; return (seed >> 8) / 16777216.0f; };
        float sh = 0;
        const int KS = 4;
        for (int i = 0; i < KS; i++) {
          V3 l = norm(key + (cosine(key, (i + rnd()) / KS, rnd()) - key) * 0.09f);
          if (dot(l, n) > 0 && trace(s, q, l, 8, true).b < 0) sh += 1.0f / KS;
        }
        float ao = 0;
        const int AS = 12;
        for (int i = 0; i < AS; i++) {
          V3 l = cosine(n, (i + rnd()) / AS, rnd());
          Hit g = trace(s, q, l, 0.9f, true);
          ao += g.b < 0 ? 1 : 0.0f;
        }
        ao /= AS;
        float ndl = std::max(0.0f, dot(n, key));
        float back = std::max(0.0f, dot(n, rim));
        float rs = back > 0 && trace(s, q, rim, 8, true).b < 0 ? 1 : 0;
        V3 light = V3(1.0f, 0.96f, 0.9f) * (1.75f * ndl * sh) + V3(0.55f, 0.68f, 1.0f) * (1.1f * back * rs) + V3(0.26f, 0.29f, 0.34f) * (ao * (0.75f + 0.5f * n.y));
        c = alb * light;
        V3 hv = norm(key - d);
        float e = 8 + 120 * gloss * gloss;
        float sp = std::pow(std::max(0.0f, dot(n, hv)), e) * (e + 8) / 25.0f * ndl * sh;
        V3 hr = norm(rim - d);
        float sr = std::pow(std::max(0.0f, dot(n, hr)), e) * (e + 8) / 25.0f * back * rs;
        // Fake studio reflection for metal.
        V3 rr = d - n * (2 * dot(d, n));
        float env = 0.10f + 0.5f * smooth(0.1f, 0.9f, rr.y) + 0.35f * bump(-0.2f, 0.5f, rr.x);
        c += specTint * (spec * (sp * 1.2f + sr * 0.6f + env * ao * 0.7f));
      }
      c = V3(c.x / (1 + 0.35f * c.x), c.y / (1 + 0.35f * c.y), c.z / (1 + 0.35f * c.z)) * 1.25f;
      out.px[(size_t)(y0 + (int)yy) * out.w + x0 + xx] = c;
    }
  }, 4);
}

void savePng(const std::string &file, const Image &img) {
  std::vector<unsigned char> b(img.px.size() * 3);
  for (size_t i = 0; i < img.px.size(); i++) {
    const V3 &c = img.px[i];
    b[i * 3] = (unsigned char)(255 * std::pow(sat(c.x), 1 / 2.2f) + 0.5f);
    b[i * 3 + 1] = (unsigned char)(255 * std::pow(sat(c.y), 1 / 2.2f) + 0.5f);
    b[i * 3 + 2] = (unsigned char)(255 * std::pow(sat(c.z), 1 / 2.2f) + 0.5f);
  }
  stbi_write_png(file.c_str(), img.w, img.h, 3, b.data(), img.w * 3);
}
