import * as THREE from 'three';
import { homeYaw, restYaw, squareCentre, type Side } from '../game/squares';
import { createStoneMaterials, CRACKS, type StoneLook, type StoneMaterials, type StoneUniforms } from '../render/stoneMaterial';
import { GroupField } from './groupField';
import type { PieceTemplate, PieceType, StoneShared } from './kit';
import { Rig } from './rig';

/** How heavy a piece is, 0..1: how hard it lands and how low it sounds. */
const HEFT: Record<PieceType, number> = { p: 0.3, n: 0.7, b: 0.55, r: 0.95, q: 0.75, k: 1 };

export type Detail = 'auto' | 'full' | 'mid' | 'far';

/**
 * The picture a level of detail is chosen for: how many pixels tall it is, and which camera
 * is the player's (any other camera is the mirror, which can do with less).
 */
export const view = { camera: null as THREE.Camera | null, pixels: 1000, best: 'full' as 'full' | 'mid' };

/** A piece on the board: the stones of its design plus its place in the game. */
export class Actor {
  private static nextId = 1;
  readonly id = Actor.nextId++;
  /** Where the piece stands and which way it faces. Its stones move within it. */
  readonly root = new THREE.Group();
  readonly mesh: THREE.Mesh;
  readonly materials: StoneMaterials;
  readonly rig: Rig;
  readonly heft: number;
  private readonly field: GroupField;

  private ember = 0;
  private emberGoal = 0;
  private cracks = 0;

  square = 'a1';
  /** False once captured (the actor is then hidden and can be recycled). */
  alive = true;
  /** True while the piece is breaking apart; it must not be recycled until that ends. */
  breaking = false;
  /** Whether it is the subject of a shot: its shadow is then drawn from a finer mesh. */
  featured = false;

  constructor(
    readonly type: PieceType,
    readonly side: Side,
    readonly template: PieceTemplate,
    shared: StoneShared,
    look: StoneLook,
    seed: THREE.Vector3,
  ) {
    this.heft = HEFT[type];
    this.materials = createStoneMaterials(shared, template.maps, look, seed);
    this.rig = new Rig(template);
    this.field = new GroupField(template.parts.length);
    this.uniforms.tGroups.value = this.field.texture;
    this.mesh = new THREE.Mesh(template.whole, this.materials.color);
    this.mesh.customDepthMaterial = this.materials.depth;
    this.mesh.castShadow = this.mesh.receiveShadow = true;
    this.mesh.name = 'stones';
    this.mesh.onBeforeRender = (_r, _s, camera, geometry) => this.choose(geometry, camera);
    this.mesh.onBeforeShadow = (_r, _o, _c, _sc, geometry) => {
      if (geometry !== this.template.whole) return;
      const [start, count] = this.template.levels[this.featured ? 'mid' : 'far'];
      geometry.setDrawRange(start, count);
    };
    this.root.add(this.mesh);
    this.root.rotation.y = homeYaw(side);
    this.root.name = `${side}${type}#${this.id}`;
  }

  /** Pick the level of detail by the size of the piece in the picture. */
  private choose(geometry: THREE.BufferGeometry, camera: THREE.Camera): void {
    if (geometry !== this.template.whole) return;
    const { levels, height } = this.template;
    const p = (camera as THREE.PerspectiveCamera).projectionMatrix.elements[5];
    const distance = Math.max(0.5, _v.setFromMatrixPosition(camera.matrixWorld).distanceTo(this.root.position));
    const size = ((height * p) / (2 * distance)) * view.pixels;
    let level: 'full' | 'mid' | 'far';
    if (camera !== view.camera) level = size > 700 ? 'mid' : 'far';
    else level = size > 420 ? view.best : size > 40 ? 'mid' : 'far';
    geometry.setDrawRange(levels[level][0], levels[level][1]);
  }

  get uniforms(): StoneUniforms {
    return this.materials.color.userData.stone;
  }

  /** Metres, crown and all. */
  get height(): number {
    return this.template.height;
  }

  get restHeight(): number {
    return this.template.height;
  }

  /** Radius of the cylinder used for picking and for keeping the camera clear. */
  get radius(): number {
    return this.template.radius;
  }

  /** Put the piece on a square, facing the enemy, in its carved pose. */
  placeOn(square: string): void {
    this.square = square;
    squareCentre(square, this.root.position);
    // The whole rotation, not only the heading: a move abandoned mid-lean must not leave a tilt.
    this.root.rotation.set(0, restYaw(this.side, this.type, square), 0);
    this.rest();
  }

  /** Return to the carved pose, whole and dormant. */
  rest(): void {
    this.rig.reset();
    this.pose(0);
    this.featured = false;
    this.mend();
  }

  /** Show the rig's pose. `away` is how far it is from the carved one, 0..1 (for the baked shade). */
  pose(away = 1): void {
    this.rig.commit(this.field);
    this.uniforms.uLife.value.z = away;
  }

  /** Where a named point carried by a part is now, in the world. */
  point(mark: string, part: string, out = new THREE.Vector3()): THREE.Vector3 {
    this.root.updateMatrixWorld();
    return this.rig.mark(mark, part, out).applyMatrix4(this.root.matrixWorld);
  }

  /**
   * Start a crack where a blow landed (world space), or widen the last one if `more`.
   * `reach` is how far from the blow it runs, metres.
   */
  crack(at: THREE.Vector3, part: string, reach: number, more = false): THREE.Vector4 {
    const list = this.uniforms.uCracks.value;
    if (!more) this.cracks = (this.cracks + 1) % CRACKS;
    const c = list[this.cracks];
    if (!more) {
      // Cracks live on the stone as it was carved.
      this.root.updateMatrixWorld();
      _m.copy(this.root.matrixWorld).multiply(this.rig.of(this.rig.part(part))).invert();
      _v.copy(at).applyMatrix4(_m);
      c.set(_v.x, _v.y, _v.z, reach);
    } else c.w = reach;
    return c;
  }

  mend(): void {
    for (const c of this.uniforms.uCracks.value) c.w = 0;
    this.cracks = 0;
  }

  /** Brightness of the ember in the eyes (0 = dormant stone), applied at once. */
  setLife(ember: number): void {
    this.ember = this.emberGoal = ember;
    this.uniforms.uLife.value.x = ember;
  }

  /** Ask the piece to wake (or go dormant); the ember eases towards this. */
  wake(ember: number): void {
    this.emberGoal = ember;
  }

  /** Ease the ember towards its goal. Returns true while it is still changing. */
  updateLife(dt: number): boolean {
    if (this.ember === this.emberGoal) return false;
    this.ember += (this.emberGoal - this.ember) * (1 - Math.exp(-dt * 5));
    if (Math.abs(this.ember - this.emberGoal) < 0.002) this.ember = this.emberGoal;
    this.uniforms.uLife.value.x = this.ember;
    return true;
  }

  setVisible(visible: boolean): void {
    this.root.visible = visible;
  }

  /** Switch to the broken geometry, whose lumps are placed by `field`. */
  showBroken(field: GroupField): void {
    this.mesh.geometry = this.template.broken;
    this.uniforms.tGroups.value = field.texture;
  }

  /** Undo everything a break did to this piece, so it can stand on the board again. */
  restoreAfterShatter(): void {
    this.mesh.geometry = this.template.whole;
    this.mesh.castShadow = true;
    this.uniforms.tGroups.value = this.field.texture;
    this.uniforms.uLife.value.y = 0;
    this.mend();
    this.breaking = false;
  }
}

const _v = new THREE.Vector3();
const _m = new THREE.Matrix4();
