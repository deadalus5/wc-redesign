import * as THREE from 'three';
import { createNoise3D } from '../render/noise3d';
import { ASSETS, fetchAsset, LITE_ASSETS, loadTexture } from './assets';

export type PieceType = 'p' | 'r' | 'n' | 'b' | 'q' | 'k';
export const PIECE_TYPES: readonly PieceType[] = ['p', 'r', 'n', 'b', 'q', 'k'];
export const PIECE_FILE: Record<PieceType, string> = { p: 'pawn', r: 'rook', n: 'knight', b: 'bishop', q: 'queen', k: 'king' };

/** One rigid stone of a piece. Everything about it is given in piece space, as it stands at rest. */
export interface PartInfo {
  name: string;
  /** The stone it hangs from (-1: the one that stands on the board). Parents come before children. */
  parent: number;
  /** Centre of the joint. */
  pivot: THREE.Vector3;
  /** Hinge axis, for fingers and jaws. */
  axis: THREE.Vector3;
}

/** One closed lump of a broken piece. */
export interface ChunkInfo {
  id: number;
  /** The part it was broken from. */
  part: number;
  /** Cubic metres. */
  volume: number;
  /** Centre of mass at rest, piece space. */
  centre: THREE.Vector3;
  /** A few points that span the lump, relative to its centre (x, y, z, x, ...). */
  hull: Float32Array;
  /** Lumps it shares a broken face with. */
  near: number[];
}

/** Where each level of detail lies in the index buffer. */
export interface Levels {
  full: [start: number, count: number];
  mid: [start: number, count: number];
  /** Few triangles and shading per vertex: for shadows, the mirror and small pictures. */
  far: [start: number, count: number];
}

/** Everything the pieces of one kind have in common. */
export interface PieceTemplate {
  type: PieceType;
  parts: PartInfo[];
  index: Map<string, number>;
  /** Named points at rest: grips, joints, eyes, tips. */
  marks: Record<string, THREE.Vector3>;
  /** The middle of its left eye at rest (the right one mirrors it), and how far the eye reaches. */
  eye: THREE.Vector4;
  /** Metres. */
  height: number;
  /** Of its base. */
  radius: number;
  whole: THREE.BufferGeometry;
  levels: Levels;
  broken: THREE.BufferGeometry;
  chunks: ChunkInfo[];
  maps: { normal: THREE.Texture; shade: THREE.Texture; mask: THREE.Texture };
}

/** Textures and clock shared by every stone material. */
export interface StoneShared {
  tNoise: THREE.IUniform<THREE.Data3DTexture | null>;
  uTime: THREE.IUniform<number>;
}

/** What a vertex belongs to: read by the stone shader as the second part of `aGroup`. */
export const KIND = { textured: 0, brokenFace: 1, far: 2 } as const;

// ---------------------------------------------------------------- unpacking (see sculpt/pack.py)

interface ArrayInfo {
  kind: 'd16' | 'd8' | 'i24';
  items: number;
  count: number;
  at: number;
  bytes: number;
}

interface PackedMeta {
  height: number;
  radius: number;
  parts: { name: string; parent: number; pivot: [number, number, number]; axis: [number, number, number] }[];
  marks: Record<string, [number, number, number]>;
  eye: [number, number, number, number];
  lo: [number, number, number];
  span: [number, number, number];
  chunks: { bone: number; volume: number; centre: [number, number, number]; hull: [number, number, number][]; near: number[] }[];
  /** How many indices of the broken mesh belong to the old outside; the rest are broken faces. */
  outer: number;
  arrays: Record<string, ArrayInfo>;
}

/** Columns of 16-bit numbers stored as differences, low bytes before high bytes. */
export function undelta16(bytes: Uint8Array, count: number, items: number): Uint16Array {
  const out = new Uint16Array(count * items);
  const high = count * items;
  for (let c = 0; c < items; c++) {
    let v = 0;
    for (let i = 0, at = c * count; i < count; i++, at++) {
      v = (v + bytes[at] + (bytes[high + at] << 8)) & 0xffff;
      out[i * items + c] = v;
    }
  }
  return out;
}

export function undelta8(bytes: Uint8Array, count: number, items: number): Uint8Array {
  const out = new Uint8Array(count * items);
  for (let c = 0; c < items; c++) {
    let v = 0;
    for (let i = 0, at = c * count; i < count; i++, at++) out[i * items + c] = v = (v + bytes[at]) & 0xff;
  }
  return out;
}

/** Triangle indices: signed differences, folded to positive numbers, in three planes of bytes. */
export function undeltaIndex(bytes: Uint8Array, count: number): Uint32Array {
  const out = new Uint32Array(count);
  let v = 0;
  for (let i = 0; i < count; i++) {
    const z = bytes[i] | (bytes[count + i] << 8) | (bytes[2 * count + i] << 16);
    v += (z >>> 1) ^ -(z & 1);
    out[i] = v;
  }
  return out;
}

async function gunzip(data: ArrayBuffer): Promise<ArrayBuffer> {
  const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Response(stream).arrayBuffer();
}

interface Vertices {
  count: number;
  position: Float32Array;
  normal: Int8Array;
  uv: Uint16Array | null;
  info: Uint8Array;
}

const vec = (v: [number, number, number]): THREE.Vector3 => new THREE.Vector3(v[0], v[1], v[2]);

/** Turn the bytes of a packed piece (already gunzipped) into its template. */
export function unpack(type: PieceType, raw: ArrayBuffer, maps: PieceTemplate['maps']): PieceTemplate {
  const head = new DataView(raw);
  if (head.getUint32(0, false) !== 0x57435231) throw new Error(`${PIECE_FILE[type]}: not a packed piece`);
  const length = head.getUint32(4, true);
  const meta = JSON.parse(new TextDecoder().decode(new Uint8Array(raw, 8, length))) as PackedMeta;
  const bytes = (name: string): [ArrayInfo, Uint8Array] => {
    const a = meta.arrays[name];
    if (!a) throw new Error(`${PIECE_FILE[type]}: no ${name}`);
    return [a, new Uint8Array(raw, 8 + length + a.at, a.bytes)];
  };
  const index = (name: string): Uint32Array => {
    const [a, b] = bytes(name);
    return undeltaIndex(b, a.count);
  };
  const vertices = (tag: string): Vertices => {
    const [a, b] = bytes(`${tag}.position`);
    const q = undelta16(b, a.count, 3);
    const position = new Float32Array(q.length);
    for (let i = 0; i < q.length; i++) position[i] = meta.lo[i % 3] + (q[i] / 65535) * meta.span[i % 3];
    const [, n] = bytes(`${tag}.normal`);
    const [, inf] = bytes(`${tag}.info`);
    let uv: Uint16Array | null = null;
    if (meta.arrays[`${tag}.uv`]) uv = undelta16(bytes(`${tag}.uv`)[1], a.count, 2);
    return { count: a.count, position, normal: new Int8Array(undelta8(n, a.count, 3).buffer as ArrayBuffer), uv, info: undelta8(inf, a.count, 4) };
  };

  // The whole piece: the near levels share one set of vertices, the far level brings its own.
  const near = vertices('whole');
  const far = vertices('far');
  const total = near.count + far.count;
  const position = new Float32Array(total * 3);
  position.set(near.position);
  position.set(far.position, near.count * 3);
  const normal = new Int8Array(total * 4);
  const uv = new Uint16Array(total * 2);
  uv.set(near.uv!);
  const info = new Uint8Array(total * 4);
  info.set(near.info);
  info.set(far.info, near.count * 4);
  const group = new Uint16Array(total * 2);
  for (let i = 0; i < total; i++) {
    const src = i < near.count ? near.normal : far.normal;
    const at = (i < near.count ? i : i - near.count) * 3;
    normal[i * 4] = src[at];
    normal[i * 4 + 1] = src[at + 1];
    normal[i * 4 + 2] = src[at + 2];
    group[i * 2] = info[i * 4];
    group[i * 2 + 1] = i < near.count ? KIND.textured : KIND.far;
  }
  const full = index('whole.index');
  const mid = index('whole.mid');
  const low = index('far.index');
  const order = new Uint32Array(full.length + mid.length + low.length);
  order.set(full);
  order.set(mid, full.length);
  for (let i = 0; i < low.length; i++) order[full.length + mid.length + i] = low[i] + near.count;
  const whole = geometry(position, normal, uv, info, group, order);

  // The broken piece: closed lumps, the old outside first and the broken faces after it.
  const bits = vertices('broken');
  const [ca, cb] = bytes('broken.chunk');
  const owner = undelta16(cb, ca.count, 2);
  const brokenNormal = new Int8Array(bits.count * 4);
  for (let i = 0; i < bits.count; i++) for (let c = 0; c < 3; c++) brokenNormal[i * 4 + c] = bits.normal[i * 3 + c];
  const broken = geometry(bits.position, brokenNormal, bits.uv!, bits.info, owner, index('broken.index'));

  // Room for a piece in motion: arms, weapons and lean reach past the resting shape.
  const sphere = new THREE.Sphere(new THREE.Vector3(0, meta.height * 0.55, 0), meta.height * 1.15);
  whole.boundingSphere = sphere;
  broken.boundingSphere = sphere;
  whole.boundingBox = new THREE.Box3(vec(meta.lo), vec(meta.lo).add(vec(meta.span)));

  const parts = meta.parts.map((p) => ({ name: p.name, parent: p.parent, pivot: vec(p.pivot), axis: vec(p.axis).normalize() }));
  parts.forEach((p, i) => {
    if (p.parent >= i) throw new Error(`${PIECE_FILE[type]}: ${p.name} is listed before its parent`);
  });
  return {
    type,
    parts,
    index: new Map(parts.map((p, i) => [p.name, i])),
    marks: Object.fromEntries(Object.entries(meta.marks).map(([k, v]) => [k, vec(v)])),
    eye: new THREE.Vector4(...meta.eye),
    height: meta.height,
    radius: meta.radius,
    whole,
    levels: { full: [0, full.length], mid: [full.length, mid.length], far: [full.length + mid.length, low.length] },
    broken,
    chunks: meta.chunks.map((c, id) => ({ id, part: c.bone, volume: c.volume, centre: vec(c.centre), hull: Float32Array.from(c.hull.flat()), near: c.near })),
    maps,
  };
}

function geometry(position: Float32Array, normal: Int8Array, uv: Uint16Array, info: Uint8Array, group: Uint16Array, index: Uint32Array): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(position, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(normal, 4, true));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2, true));
  // Part, light at rest, trim, iron (0..255 each).
  g.setAttribute('aInfo', new THREE.BufferAttribute(info, 4));
  // The rigid group a vertex moves with, and what kind of surface it is (KIND).
  g.setAttribute('aGroup', new THREE.BufferAttribute(group, 2));
  g.setIndex(new THREE.BufferAttribute(index, 1));
  return g;
}

export interface KitOptions {
  /** Phones and tablets: half-size textures. */
  lite: boolean;
  anisotropy: number;
  /** Called after each piece has arrived. */
  progress?: (done: number, of: number) => void;
}

/** The six designs, unpacked and ready to be stamped out, plus what their stone shares. */
export class PieceKit {
  readonly shared: StoneShared = { tNoise: { value: null }, uTime: { value: 0 } };

  private constructor(readonly templates: Record<PieceType, PieceTemplate>) {}

  static async load({ lite, anisotropy, progress }: KitOptions): Promise<PieceKit> {
    let done = 0;
    const all = await Promise.all(
      PIECE_TYPES.map(async (type) => {
        const name = PIECE_FILE[type];
        const from = lite ? `${LITE_ASSETS}/pieces` : `${ASSETS}/pieces`;
        const map = (kind: string): Promise<THREE.Texture> => loadTexture(`${from}/${name}_${kind}.webp`, { flipY: false, anisotropy });
        const packed = fetchAsset(`${ASSETS}/pieces/${name}.wcr`).then(async (r) => {
          if (!r.ok) throw new Error(`${r.status} for ${name}`);
          return gunzip(await r.arrayBuffer());
        });
        const [raw, normal, shade, mask] = await Promise.all([packed, map('normal'), map('shade'), map('mask')]);
        const template = unpack(type, raw, { normal, shade, mask });
        progress?.(++done, PIECE_TYPES.length);
        return template;
      }),
    );
    const kit = new PieceKit(Object.fromEntries(all.map((t) => [t.type, t])) as Record<PieceType, PieceTemplate>);
    kit.shared.tNoise.value = createNoise3D();
    return kit;
  }
}
