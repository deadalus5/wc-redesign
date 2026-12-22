import * as THREE from 'three';

/**
 * Where every rigid stone of a piece is, as a float texture the vertex shader reads: one row
 * of three texels (the rows of an affine matrix) per part of a whole piece, or per lump of a
 * broken one.
 */
export class GroupField {
  readonly data: Float32Array;
  readonly texture: THREE.DataTexture;

  constructor(readonly rows: number) {
    this.data = new Float32Array(rows * 12);
    this.texture = new THREE.DataTexture(this.data, 3, rows, THREE.RGBAFormat, THREE.FloatType);
    this.texture.minFilter = this.texture.magFilter = THREE.NearestFilter;
    this.texture.generateMipmaps = false;
    this.texture.name = 'stone-groups';
    this.reset();
  }

  /** Every stone where it was carved. */
  reset(): void {
    this.data.fill(0);
    for (let r = 0; r < this.rows; r++) this.data[r * 12] = this.data[r * 12 + 5] = this.data[r * 12 + 10] = 1;
    this.texture.needsUpdate = true;
  }

  set(row: number, m: THREE.Matrix4): void {
    const e = m.elements;
    const d = this.data;
    const at = row * 12;
    d[at] = e[0];
    d[at + 1] = e[4];
    d[at + 2] = e[8];
    d[at + 3] = e[12];
    d[at + 4] = e[1];
    d[at + 5] = e[5];
    d[at + 6] = e[9];
    d[at + 7] = e[13];
    d[at + 8] = e[2];
    d[at + 9] = e[6];
    d[at + 10] = e[10];
    d[at + 11] = e[14];
  }

  /** Copy one row to another field (a part's place, handed to the lumps it breaks into). */
  commit(): void {
    this.texture.needsUpdate = true;
  }

  dispose(): void {
    this.texture.dispose();
  }
}
