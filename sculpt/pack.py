"""Second half of the piece pipeline: breaks every part into chunks and packs meshes and textures.

    uv run --no-project --python 3.12 --with numpy --with pillow --with manifold3d python -I pack.py RAW OUT [piece ...]

RAW holds what `sculpt build` wrote. OUT receives, per piece, one compressed geometry file and three
WebP textures, plus a half-size set of textures under OUT/../lite/pieces.
"""
import gzip
import json
import struct
import sys
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import numpy as np
from PIL import Image

# ------------------------------------------------------------------ the same noise as src/math.h


def _hash(x, y, z, seed):
    with np.errstate(over="ignore"):
        u = np.uint32
        h = x.astype(np.int64).astype(u) * u(374761393) + y.astype(np.int64).astype(u) * u(668265263) + z.astype(np.int64).astype(u) * u(2147483647) + u(seed) * u(1274126177)
        h = (h ^ (h >> u(13))) * u(1274126177)
        h ^= h >> u(16)
        h *= u(2246822519)
        h ^= h >> u(13)
    return (h & u(0xFFFFFF)).astype(np.float64) / 16777216.0


def noise3(p, seed):
    f = np.floor(p)
    i = f.astype(np.int64)
    x, y, z = (p - f).T
    s = lambda t: t * t * t * (t * (t * 6 - 15) + 10)
    u, v, w = s(x), s(y), s(z)
    h = lambda a, b, c: _hash(i[:, 0] + a, i[:, 1] + b, i[:, 2] + c, seed)
    mix = lambda a, b, t: a + (b - a) * t
    a = mix(mix(h(0, 0, 0), h(1, 0, 0), u), mix(h(0, 1, 0), h(1, 1, 0), u), v)
    b = mix(mix(h(0, 0, 1), h(1, 0, 1), u), mix(h(0, 1, 1), h(1, 1, 1), u), v)
    return mix(a, b, w) * 2 - 1


def warp(p):
    def n(f, s):
        q = p * f
        return np.stack([noise3(q, s), noise3(q + [31.4, 0, 0], s + 1), noise3(q + [0, 47.1, 0], s + 2)], 1)

    return n(6.5, 501) * 0.030 + n(15.0, 511) * 0.0095


# ------------------------------------------------------------------ breaking


def weld(p):
    """Merge lists for vertices that sit at the same place on both sides of a texture seam."""
    key = np.round(p * 1e6).astype(np.int64)
    _, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True)
    to = first[inv.reshape(-1)]
    frm = np.nonzero(to != np.arange(len(p)))[0]
    return frm.astype(np.uint32), to[frm].astype(np.uint32)


def cell_solid(m3, seeds, k, lo, hi):
    """The Voronoi cell of seed k inside a box, its faces subdivided and pushed about by the warp."""
    c = m3.Manifold.cube((hi - lo).tolist()).translate(lo.tolist())
    s = seeds[k]
    order = np.argsort(((seeds - s) ** 2).sum(1))
    reach = None
    for j in order[1:]:
        d = seeds[j] - s
        l = float(np.linalg.norm(d))
        if l < 1e-6:
            continue
        if reach is not None and l * 0.5 > reach:
            break
        n = -d / l
        c = c.trim_by_plane(n.tolist(), float(np.dot(n, (s + seeds[j]) * 0.5)))
        b = np.array(c.bounding_box()).reshape(2, 3)
        reach = float(np.linalg.norm(np.maximum(np.abs(b[0] - s), np.abs(b[1] - s))))
    c = c.refine_to_length(0.052)
    return c.warp_batch(lambda v: (np.asarray(v) + warp(np.asarray(v, np.float64))).astype(np.asarray(v).dtype))


def fracture(name, v, idx, part, seeds, owner):
    import manifold3d as m3

    # Properties carried through the cuts: position, normal, uv, far shading.
    chunks = []
    lost = 0.0
    for who in np.unique(part[idx[:, 0]]):
        tri = idx[part[idx[:, 0]] == who]
        used, inv = np.unique(tri.reshape(-1), return_inverse=True)
        prop = v[used].astype(np.float32)
        tri = inv.reshape(-1, 3).astype(np.uint32)
        frm, to = weld(prop[:, :3])
        mesh = m3.Mesh(prop, tri, merge_from_vert=frm, merge_to_vert=to)
        solid = m3.Manifold(mesh)
        if solid.status() != m3.Error.NoError:
            print(f"  {name}: part {who} is not a clean solid ({solid.status()}), healing", flush=True)
            mesh.merge()
            solid = m3.Manifold(mesh)
        if solid.is_empty():
            print(f"  {name}: part {who} could not be broken; it stays whole", flush=True)
            continue
        solid = solid.as_original()
        mine = np.nonzero(owner == who)[0]
        s = seeds[mine]
        lo = prop[:, :3].min(0) - 0.12
        hi = prop[:, :3].max(0) + 0.12
        rest = solid
        own = solid.original_id()
        for k in range(len(mine)):
            if k + 1 < len(mine):
                piece, rest = rest.split(cell_solid(m3, s, k, lo, hi))
            else:
                piece = rest
            for bit in piece.decompose():
                vol = bit.volume()
                if vol < 4e-6:
                    lost += vol
                    continue
                out = bit.to_mesh()
                chunks.append((int(who), vol, out, own))
    return chunks, lost


def smooth_normals(p, tri):
    n = np.zeros_like(p)
    f = np.cross(p[tri[:, 1]] - p[tri[:, 0]], p[tri[:, 2]] - p[tri[:, 0]])
    # Join by place, not by index, so the broken face shades as one.
    key = np.round(p * 1e5).astype(np.int64)
    _, inv = np.unique(key, axis=0, return_inverse=True)
    inv = inv.reshape(-1)
    acc = np.zeros((inv.max() + 1, 3))
    for c in range(3):
        np.add.at(acc, inv[tri[:, c]], f)
    n = acc[inv]
    return n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)


def hull_points(p, most=14):
    """A few points that span the chunk: extremes along spread-out directions."""
    i = np.arange(most) + 0.5
    phi = np.arccos(1 - 2 * i / most)
    th = np.pi * (1 + 5**0.5) * i
    d = np.stack([np.cos(th) * np.sin(phi), np.cos(phi), np.sin(th) * np.sin(phi)], 1)
    return p[np.unique(np.argmax(p @ d.T, axis=0))]


# ------------------------------------------------------------------ packing


def delta16(a):
    """Difference along the list, then low bytes before high bytes: gzip likes it."""
    a = a.astype(np.uint16)
    d = np.diff(a, axis=0, prepend=np.zeros((1,) + a.shape[1:], np.uint16)).astype(np.uint16)
    d = d.T.reshape(-1) if a.ndim > 1 else d
    return (d & 255).astype(np.uint8).tobytes() + (d >> 8).astype(np.uint8).tobytes()


def delta32(a):
    a = a.reshape(-1).astype(np.int64)
    d = np.diff(a, prepend=0)
    z = ((d << 1) ^ (d >> 63)).astype(np.uint32)
    return b"".join(((z >> s) & 255).astype(np.uint8).tobytes() for s in (0, 8, 16))


def delta8(a):
    a = a.astype(np.uint8)
    return np.diff(a, axis=0, prepend=np.zeros((1, a.shape[1]), np.uint8)).astype(np.uint8).T.tobytes()


class Pack:
    def __init__(self):
        self.table = {}
        self.blob = b""

    def add(self, name, kind, items, count, data):
        self.table[name] = {"kind": kind, "items": items, "count": int(count), "at": len(self.blob), "bytes": len(data)}
        self.blob += data

    def geometry(self, tag, pos, nrm, uv, info, lo, span):
        q = np.clip(np.round((pos - lo) / span * 65535), 0, 65535)
        self.add(tag + ".position", "d16", 3, len(pos), delta16(q))
        self.add(tag + ".normal", "d8", 3, len(pos), delta8(np.round(np.clip(nrm, -1, 1) * 127).astype(np.int8).view(np.uint8)))
        if uv is not None:
            self.add(tag + ".uv", "d16", 2, len(pos), delta16(np.clip(np.round(uv * 65535), 0, 65535)))
        self.add(tag + ".info", "d8", 4, len(pos), delta8(info))

    def write(self, path, meta):
        meta = dict(meta, arrays=self.table)
        head = json.dumps(meta, separators=(",", ":")).encode()
        raw = struct.pack("<4sI", b"WCR1", len(head)) + head + self.blob
        path.write_bytes(gzip.compress(raw, 9, mtime=0))
        return len(raw), path.stat().st_size


def order_vertices(idx, *arrays):
    """Renumber vertices in order of first use."""
    flat = idx.reshape(-1)
    _, first = np.unique(flat, return_index=True)
    old = flat[np.sort(first)]
    new = np.full(flat.max() + 1, -1, np.int64)
    new[old] = np.arange(len(old))
    return new[idx], [a[old] for a in arrays]


def eye_of(parts, vt, idx, mask, sample):
    """Where a piece looks out of: the middle of its left eye and how far the eye reaches round it, metres.

    Read off the baked masks (an eye is metal and iron at once), so it follows the sculpt.
    """
    looks = [i for i, part in enumerate(parts) if part["name"] in ("head", "eyes")]
    tri = idx[np.isin(vt["part"][idx[:, 0]], looks)]
    w = np.random.default_rng(1).dirichlet((1, 1, 1), 24)
    p = np.einsum("sc,tcd->tsd", w, vt["p"][tri].astype(np.float64)).reshape(-1, 3)
    uv = np.einsum("sc,tcd->tsd", w, vt["uv"][tri].astype(np.float64)).reshape(-1, 2)
    m = sample(mask, uv)
    lit = np.minimum(m[:, 0], m[:, 1]) > 215
    # (A tower has loops all round; it looks out of the front ones.)
    lit &= p[:, 2] > 0.6 * p[lit, 2].max()
    a, b, c = (vt["p"][tri[:, k]].astype(np.float64) for k in range(3))
    area = np.repeat(np.linalg.norm(np.cross(b - a, c - a), axis=1), len(w))[lit]
    q = p[lit]
    q[:, 0] = np.abs(q[:, 0])
    middle = (q * area[:, None]).sum(0) / area.sum()
    # An eye is a disc and a loop is a slit: the middle one of the three extents is what is seen of either.
    reach = np.sort(np.sqrt(((q - middle) ** 2 * area[:, None]).sum(0) / area.sum()))[1] * 2
    return [round(float(x), 4) for x in (*middle, reach)]


def pack(raw, out, name):
    raw, out = Path(raw), Path(out)
    meta = json.loads((raw / f"{name}.json").read_text())
    b = (raw / f"{name}.bin").read_bytes()
    nv, ni, nm, nw, nl, ns = struct.unpack_from("<6I", b)
    at = 24
    vertex = np.dtype([("p", "<f4", 3), ("n", "<f4", 3), ("uv", "<f4", 2), ("part", "<u4")])
    vt = np.frombuffer(b, vertex, nv, at)
    at += vt.nbytes
    idx = np.frombuffer(b, "<u4", ni, at).reshape(-1, 3).astype(np.int64)
    at += ni * 4
    mid = np.frombuffer(b, "<u4", nm, at).reshape(-1, 3).astype(np.int64)
    at += nm * 4
    far_v = np.frombuffer(b, vertex, nw, at)
    at += far_v.nbytes
    far_s = np.frombuffer(b, "<f4", nw * 3, at).reshape(-1, 3).astype(np.float64)
    at += nw * 12
    low = np.frombuffer(b, "<u4", nl, at).reshape(-1, 3).astype(np.int64)
    at += nl * 4
    seeds = np.frombuffer(b, "<f4", ns * 3, at).reshape(-1, 3).astype(np.float64)
    at += ns * 12
    owner = np.frombuffer(b, "<u4", ns, at).astype(np.int64)

    shade = np.asarray(Image.open(raw / f"{name}_shade.png").convert("RGB"), np.float32)
    mask = np.asarray(Image.open(raw / f"{name}_mask.png").convert("RGB"), np.float32)

    def sample(img, uv):
        h, w = img.shape[:2]
        x = np.clip(uv[:, 0] * w - 0.5, 0, w - 1.001)
        y = np.clip(uv[:, 1] * h - 0.5, 0, h - 1.001)
        i, j = x.astype(int), y.astype(int)
        a, c = (x - i)[:, None], (y - j)[:, None]
        return (img[j, i] * (1 - a) + img[j, i + 1] * a) * (1 - c) + (img[j + 1, i] * (1 - a) + img[j + 1, i + 1] * a) * c

    meta["eye"] = eye_of(meta["parts"], vt, idx, mask, sample)

    # Per-vertex shading for distant views: averaged over the triangles round each vertex.
    tri_uv = vt["uv"][idx]
    mids = np.concatenate([tri_uv.mean(1), (tri_uv[:, 0] * 2 + tri_uv[:, 1] + tri_uv[:, 2]) / 4, (tri_uv[:, 1] * 2 + tri_uv[:, 0] + tri_uv[:, 2]) / 4, (tri_uv[:, 2] * 2 + tri_uv[:, 1] + tri_uv[:, 0]) / 4])
    sh, mk = sample(shade, mids), sample(mask, mids)
    n = len(idx)
    face = np.concatenate([(sh[:n] + sh[n : 2 * n] + sh[2 * n : 3 * n] + sh[3 * n :]) / 4, (mk[:n] + mk[n : 2 * n] + mk[2 * n : 3 * n] + mk[3 * n :]) / 4], 1)
    p = vt["p"].astype(np.float64)
    fa = np.linalg.norm(np.cross(p[idx[:, 1]] - p[idx[:, 0]], p[idx[:, 2]] - p[idx[:, 0]]), axis=1)
    acc, wsum = np.zeros((nv, 6)), np.zeros(nv)
    for c in range(3):
        np.add.at(acc, idx[:, c], face * fa[:, None])
        np.add.at(wsum, idx[:, c], fa)
    far = acc / np.maximum(wsum, 1e-12)[:, None]
    # part, ambient light at rest, trim/polish, iron
    info = np.stack([vt["part"].astype(np.float64), far[:, 1], far[:, 3], far[:, 4]], 1)

    box = Pack()
    lo, hi = p.min(0), p.max(0)
    span = np.maximum(hi - lo, 1e-6)
    # The two near levels share one vertex list.
    every = np.concatenate([idx, mid])
    every, (pos, nrm, uv, inf) = order_vertices(every, p, vt["n"].astype(np.float64), vt["uv"].astype(np.float64), info)
    box.geometry("whole", pos, nrm, uv, np.round(np.clip(inf, 0, 255)).astype(np.uint8), lo, span)
    a = len(idx)
    for tag, t in (("whole.index", every[:a]), ("whole.mid", every[a:])):
        box.add(tag, "i24", 1, t.size, delta32(t))
    far_i = np.concatenate([far_v["part"].astype(np.float64)[:, None], far_s * 255], 1)
    low, (lp, ln, lu, li) = order_vertices(low, far_v["p"].astype(np.float64), far_v["n"].astype(np.float64), far_v["uv"].astype(np.float64), far_i)
    box.geometry("far", lp, ln, None, np.round(np.clip(li, 0, 255)).astype(np.uint8), lo, span)
    box.add("far.index", "i24", 1, low.size, delta32(low))

    # Break the middle level.
    props = np.concatenate([p, vt["n"], vt["uv"], info[:, 1:]], 1)
    bits, lost = fracture(name, props, mid, vt["part"].astype(np.int64), seeds, owner)
    P, N, U, I, C, T, chunks, ends = [], [], [], [], [], [], [], []
    base = 0
    planes = {}
    for number, (who, vol, m, own) in enumerate(bits):
        vp = np.asarray(m.vert_properties, np.float64)
        tv = np.asarray(m.tri_verts, np.int64)
        run = np.asarray(m.run_index, np.int64) // 3
        rid = np.asarray(m.run_original_id)
        inside = np.ones(len(tv), bool)
        for r in range(len(rid)):
            if rid[r] == own:
                inside[run[r] : run[r + 1]] = False
        q = vp[:, :3]
        # Outside first, then the broken faces, each with their own vertices.
        for flag, part_tri in ((0, tv[~inside]), (1, tv[inside])):
            if not len(part_tri):
                continue
            used, inv = np.unique(part_tri.reshape(-1), return_inverse=True)
            t = inv.reshape(-1, 3)
            pp = q[used]
            if flag:
                nn = smooth_normals(pp, t)
                uu = np.zeros((len(used), 2))
                ii = np.stack([np.full(len(used), who), np.full(len(used), 200), np.zeros(len(used)), np.zeros(len(used))], 1)
                for c0 in np.round(pp[t].mean(1) * 4000).astype(np.int64):
                    planes.setdefault(tuple(c0), []).append(number)
            else:
                nn = vp[used, 3:6]
                nn = nn / np.maximum(np.linalg.norm(nn, axis=1, keepdims=True), 1e-9)
                uu = vp[used, 6:8]
                ii = np.concatenate([np.full((len(used), 1), who), vp[used, 8:11]], 1)
            P.append(pp), N.append(nn), U.append(uu), I.append(ii)
            C.append(np.stack([np.full(len(used), number), np.full(len(used), flag)], 1))
            T.append((flag, t + base))
            base += len(used)
        # Centre of mass from signed tetrahedra.
        A, B, D = q[tv[:, 0]], q[tv[:, 1]], q[tv[:, 2]]
        six = np.einsum("ij,ij->i", A, np.cross(B, D))
        com = (six[:, None] * (A + B + D)).sum(0) / 4 / max(six.sum(), 1e-12)
        if not np.all((com > q.min(0) - 0.01) & (com < q.max(0) + 0.01)):
            com = (q.min(0) + q.max(0)) / 2
        chunks.append({"bone": who, "volume": round(vol, 7), "centre": np.round(com, 4).tolist(), "hull": np.round(hull_points(q) - com, 4).tolist()})
    near = [set() for _ in chunks]
    for owners in planes.values():
        for x in owners:
            for y in owners:
                if x != y:
                    near[x].add(y)
    # Parts touch each other as well: join chunks of different parts that lie close together.
    for x, c in enumerate(chunks):
        c["near"] = sorted(near[x])
    P, N, U, I, C = map(np.concatenate, (P, N, U, I, C))
    outer = np.concatenate([t for f, t in T if f == 0])
    inner = np.concatenate([t for f, t in T if f == 1]) if any(f for f, _ in T) else np.zeros((0, 3), np.int64)
    box.geometry("broken", P, N, U, np.round(np.clip(I, 0, 255)).astype(np.uint8), lo, span)
    box.add("broken.chunk", "d16", 2, len(C), delta16(C))
    box.add("broken.index", "i24", 1, outer.size + inner.size, delta32(np.concatenate([outer, inner])))
    meta.update({"lo": lo.tolist(), "span": span.tolist(), "chunks": chunks, "outer": int(outer.size)})
    size = box.write(out / f"{name}.wcr", meta)

    # Textures.
    lite = out.parent / "lite" / "pieces"
    lite.mkdir(parents=True, exist_ok=True)
    made = []
    for kind, q in (("normal", 90), ("shade", 84), ("mask", 88)):
        im = Image.open(raw / f"{name}_{kind}.png").convert("RGB")
        im.save(out / f"{name}_{kind}.webp", quality=q, method=5)
        im.resize((im.width // 2, im.height // 2), Image.Resampling.BOX).save(lite / f"{name}_{kind}.webp", quality=q, method=5)
        made.append((out / f"{name}_{kind}.webp").stat().st_size // 1024)
    return (
        f"{name:7s} eye {meta['eye']} | whole {len(idx)}/{len(mid)}/{len(low)} tris on {len(pos)} verts | broken {len(outer)}+{len(inner)} tris on {len(P)} verts, "
        f"{len(chunks)} chunks, {lost * 1e6:.1f} cm3 dropped | {size[1] // 1024} KB packed ({size[0] // 1024} raw), textures {made} KB"
    )


if __name__ == "__main__":
    raw, out = sys.argv[1], sys.argv[2]
    names = sys.argv[3:] or ["pawn", "rook", "knight", "bishop", "queen", "king"]
    Path(out).mkdir(parents=True, exist_ok=True)
    with ProcessPoolExecutor() as pool:
        for line in pool.map(pack, [raw] * len(names), [out] * len(names), names):
            print(line, flush=True)
