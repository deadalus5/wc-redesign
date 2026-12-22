#pragma once
// Vectors, rotations and noise for the sculpting tool. Metres, y up; a figure faces +z and
// its own left hand is on +x (the convention the game uses).
#include <algorithm>
#include <cmath>
#include <cstdint>

struct V3 {
  float x = 0, y = 0, z = 0;
  V3() = default;
  V3(float a, float b, float c) : x(a), y(b), z(c) {}
};
struct V2 {
  float x = 0, y = 0;
  V2() = default;
  V2(float a, float b) : x(a), y(b) {}
};

inline V3 operator+(V3 a, V3 b) { return {a.x + b.x, a.y + b.y, a.z + b.z}; }
inline V3 operator-(V3 a, V3 b) { return {a.x - b.x, a.y - b.y, a.z - b.z}; }
inline V3 operator-(V3 a) { return {-a.x, -a.y, -a.z}; }
inline V3 operator*(V3 a, float s) { return {a.x * s, a.y * s, a.z * s}; }
inline V3 operator*(float s, V3 a) { return a * s; }
inline V3 operator*(V3 a, V3 b) { return {a.x * b.x, a.y * b.y, a.z * b.z}; }
inline V3 operator/(V3 a, float s) { return a * (1.0f / s); }
inline V3 &operator+=(V3 &a, V3 b) { a = a + b; return a; }
inline float dot(V3 a, V3 b) { return a.x * b.x + a.y * b.y + a.z * b.z; }
inline V3 cross(V3 a, V3 b) { return {a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x}; }
inline float len(V3 a) { return std::sqrt(dot(a, a)); }
inline V3 norm(V3 a) { float l = len(a); return l > 1e-20f ? a / l : V3(0, 1, 0); }
inline V3 abs3(V3 a) { return {std::fabs(a.x), std::fabs(a.y), std::fabs(a.z)}; }

inline V2 operator+(V2 a, V2 b) { return {a.x + b.x, a.y + b.y}; }
inline V2 operator-(V2 a, V2 b) { return {a.x - b.x, a.y - b.y}; }
inline V2 operator*(V2 a, float s) { return {a.x * s, a.y * s}; }
inline float dot(V2 a, V2 b) { return a.x * b.x + a.y * b.y; }
inline float len(V2 a) { return std::sqrt(dot(a, a)); }

constexpr float PI = 3.14159265358979f;
constexpr float TAU = 6.28318530717959f;
inline float rad(float deg) { return deg * PI / 180.0f; }
inline float clampf(float x, float a, float b) { return x < a ? a : x > b ? b : x; }
inline float sat(float x) { return clampf(x, 0, 1); }
inline float mix(float a, float b, float t) { return a + (b - a) * t; }
inline V3 mix(V3 a, V3 b, float t) { return a + (b - a) * t; }
inline float smooth(float a, float b, float x) { float t = sat((x - a) / (b - a)); return t * t * (3 - 2 * t); }
inline float fract(float x) { return x - std::floor(x); }
inline float sq(float x) { return x * x; }
/** 1 at the middle of a..b, 0 outside, smooth. */
inline float bump(float a, float b, float x) { float t = sat((x - a) / (b - a)); return 16 * t * t * (1 - t) * (1 - t); }

/** A rotation matrix, stored by rows. */
struct M3 {
  V3 r0{1, 0, 0}, r1{0, 1, 0}, r2{0, 0, 1};
  V3 operator*(V3 v) const { return {dot(r0, v), dot(r1, v), dot(r2, v)}; }
  /** Multiply by the transpose: the inverse rotation. */
  V3 inv(V3 v) const { return r0 * v.x + r1 * v.y + r2 * v.z; }
};
inline M3 operator*(const M3 &a, const M3 &b) {
  V3 c0{b.r0.x, b.r1.x, b.r2.x}, c1{b.r0.y, b.r1.y, b.r2.y}, c2{b.r0.z, b.r1.z, b.r2.z};
  return {{dot(a.r0, c0), dot(a.r0, c1), dot(a.r0, c2)}, {dot(a.r1, c0), dot(a.r1, c1), dot(a.r1, c2)}, {dot(a.r2, c0), dot(a.r2, c1), dot(a.r2, c2)}};
}
inline M3 rotX(float a) { float c = std::cos(a), s = std::sin(a); return {{1, 0, 0}, {0, c, -s}, {0, s, c}}; }
inline M3 rotY(float a) { float c = std::cos(a), s = std::sin(a); return {{c, 0, s}, {0, 1, 0}, {-s, 0, c}}; }
inline M3 rotZ(float a) { float c = std::cos(a), s = std::sin(a); return {{c, -s, 0}, {s, c, 0}, {0, 0, 1}}; }
/** Rotate a point about an axis through the origin: cheap forms for bending and leaning things. */
inline V3 turnX(V3 p, float a) { float c = std::cos(a), s = std::sin(a); return {p.x, c * p.y - s * p.z, s * p.y + c * p.z}; }
inline V3 turnY(V3 p, float a) { float c = std::cos(a), s = std::sin(a); return {c * p.x + s * p.z, p.y, -s * p.x + c * p.z}; }
inline V3 turnZ(V3 p, float a) { float c = std::cos(a), s = std::sin(a); return {c * p.x - s * p.y, s * p.x + c * p.y, p.z}; }
/** The rotation that carries +y onto `dir` (roll left at whatever is simplest). */
inline M3 alignY(V3 dir) {
  V3 y = norm(dir);
  V3 x = std::fabs(y.x) > 0.9f ? V3(0, 0, 1) : V3(1, 0, 0);
  V3 z = norm(cross(x, y));
  x = cross(y, z);
  // Columns x, y, z.
  return {{x.x, y.x, z.x}, {x.y, y.y, z.y}, {x.z, y.z, z.z}};
}

// ------------------------------------------------------------------ noise

inline uint32_t hashu(int32_t x, int32_t y, int32_t z, uint32_t seed = 0) {
  uint32_t h = (uint32_t)x * 374761393u + (uint32_t)y * 668265263u + (uint32_t)z * 2147483647u + seed * 1274126177u;
  h = (h ^ (h >> 13)) * 1274126177u;
  h ^= h >> 16;
  h *= 2246822519u;
  return h ^ (h >> 13);
}
inline float hash1(int32_t x, int32_t y, int32_t z, uint32_t seed = 0) { return (hashu(x, y, z, seed) & 0xffffff) / 16777216.0f; }

/** Smooth value noise, -1..1. */
inline float noise3(V3 p, uint32_t seed = 0) {
  float fx = std::floor(p.x), fy = std::floor(p.y), fz = std::floor(p.z);
  int ix = (int)fx, iy = (int)fy, iz = (int)fz;
  float x = p.x - fx, y = p.y - fy, z = p.z - fz;
  float u = x * x * x * (x * (x * 6 - 15) + 10), v = y * y * y * (y * (y * 6 - 15) + 10), w = z * z * z * (z * (z * 6 - 15) + 10);
  auto h = [&](int a, int b, int c) { return hash1(ix + a, iy + b, iz + c, seed); };
  float a = mix(mix(h(0, 0, 0), h(1, 0, 0), u), mix(h(0, 1, 0), h(1, 1, 0), u), v);
  float b = mix(mix(h(0, 0, 1), h(1, 0, 1), u), mix(h(0, 1, 1), h(1, 1, 1), u), v);
  return mix(a, b, w) * 2 - 1;
}
inline float fbm3(V3 p, int octaves, uint32_t seed = 0) {
  float a = 0.5f, s = 0;
  for (int i = 0; i < octaves; i++) {
    s += a * noise3(p, seed + i);
    p = V3(p.x * 2.03f + 1.7f, p.y * 2.03f + 9.2f, p.z * 2.03f + 3.1f);
    a *= 0.5f;
  }
  return s;
}
/** Distance to the nearest and second nearest of a jittered grid of points. */
inline V2 worley3(V3 p, uint32_t seed = 0) {
  int ix = (int)std::floor(p.x), iy = (int)std::floor(p.y), iz = (int)std::floor(p.z);
  float a = 1e9f, b = 1e9f;
  for (int k = -1; k <= 1; k++)
    for (int j = -1; j <= 1; j++)
      for (int i = -1; i <= 1; i++) {
        V3 q(ix + i + hash1(ix + i, iy + j, iz + k, seed), iy + j + hash1(ix + i, iy + j, iz + k, seed + 1), iz + k + hash1(ix + i, iy + j, iz + k, seed + 2));
        float d = len(q - p);
        if (d < a) { b = a; a = d; } else if (d < b) b = d;
      }
  return {a, b};
}
