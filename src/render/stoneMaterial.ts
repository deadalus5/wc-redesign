import * as THREE from 'three';
import type { PieceTemplate, StoneShared } from '../pieces/kit';

/** The look of one kind of stone (one per army). */
export interface StoneLook {
  base: THREE.ColorRepresentation;
  /** Second tone the base drifts towards in broad clouds. */
  base2: THREE.ColorRepresentation;
  vein: THREE.ColorRepresentation;
  /** Vein half-width in noise units (0.02 hairline .. 0.1 bold). */
  veinWidth: number;
  /** Soft discolouration around the main veins, 0..1. */
  veinHalo: number;
  /** How strongly veins tint the stone, 0..1. */
  veinAmount: number;
  /** 0 = veins everywhere, 1 = only in a few patches. */
  veinSparsity: number;
  /** Strength of the finer secondary veining, 0..1. */
  veinFine: number;
  /** Roughness of tooled stone and of polished stone. */
  roughness: number;
  polish: number;
  /** What the polished parts (rings, plinth) are multiplied by. */
  polishTint: THREE.ColorRepresentation;
  /** What has gathered in the hollows over the centuries, and how much of it. */
  hollow: THREE.ColorRepresentation;
  hollowAmount: number;
  /** Colour and strength of edges worn by handling. */
  edge: THREE.ColorRepresentation;
  edgeAmount: number;
  /** How far diffuse light wraps past the terminator (a cheap stand-in for light inside the stone). */
  sssWrap: number;
  sssTint: THREE.ColorRepresentation;
  /** The stone inside, where it has been broken open. */
  inside: THREE.ColorRepresentation;
  trim: THREE.ColorRepresentation;
  trimRoughness: number;
  /** Multiplier on environment reflections for metal (a dark hall leaves metal with little to reflect). */
  trimEnv: number;
  /** How much of the metal's colour shows without a reflection, like gold leaf (0 bare metal .. 1 paint). */
  trimLeaf: number;
  /** Multiplier on environment reflections for stone. */
  stoneEnv: number;
  iron: THREE.ColorRepresentation;
  /** The ember behind the eyes of a piece that has woken. */
  ember: THREE.ColorRepresentation;
  /** Dust and chips. */
  dust: THREE.ColorRepresentation;
  /** Noise tiling: larger means smaller features. */
  scale: number;
}

export const IVORY: StoneLook = {
  base: new THREE.Color(0.86, 0.775, 0.63),
  base2: new THREE.Color(0.74, 0.665, 0.545),
  vein: new THREE.Color(0.36, 0.31, 0.26),
  veinWidth: 0.02,
  veinHalo: 0.35,
  veinAmount: 0.6,
  veinSparsity: 0.35,
  veinFine: 0.45,
  roughness: 0.52,
  polish: 0.25,
  polishTint: new THREE.Color(0.95, 0.9, 0.82),
  hollow: new THREE.Color(0.25, 0.17, 0.1),
  hollowAmount: 0.75,
  edge: new THREE.Color(0.97, 0.9, 0.78),
  edgeAmount: 0.55,
  sssWrap: 0.28,
  sssTint: new THREE.Color(1.0, 0.78, 0.58),
  inside: new THREE.Color(0.9, 0.86, 0.78),
  trim: new THREE.Color(0.98, 0.62, 0.2),
  trimRoughness: 0.33,
  trimEnv: 3.0,
  trimLeaf: 0.45,
  stoneEnv: 1.0,
  iron: new THREE.Color(0.5, 0.48, 0.45),
  ember: new THREE.Color(5.0, 1.9, 0.35),
  dust: new THREE.Color(0.74, 0.66, 0.6),
  scale: 1.0,
};

/** Black basalt with a satin skin: dark, but every plane and edge of the carving still catches the light. */
export const OBSIDIAN: StoneLook = {
  base: new THREE.Color(0.05, 0.053, 0.06),
  base2: new THREE.Color(0.105, 0.11, 0.122),
  vein: new THREE.Color(0.5, 0.52, 0.56),
  veinWidth: 0.016,
  veinHalo: 0.05,
  veinAmount: 0.55,
  veinSparsity: 0.55,
  veinFine: 0.35,
  roughness: 0.46,
  polish: 0.27,
  polishTint: new THREE.Color(0.92, 0.92, 0.95),
  hollow: new THREE.Color(0.03, 0.03, 0.032),
  hollowAmount: 0.55,
  edge: new THREE.Color(0.36, 0.37, 0.39),
  edgeAmount: 0.9,
  sssWrap: 0.0,
  sssTint: new THREE.Color(1, 1, 1),
  inside: new THREE.Color(0.2, 0.21, 0.225),
  trim: new THREE.Color(0.78, 0.8, 0.84),
  trimRoughness: 0.3,
  trimEnv: 3.0,
  trimLeaf: 0.3,
  stoneEnv: 2.2,
  iron: new THREE.Color(0.34, 0.35, 0.375),
  ember: new THREE.Color(5.0, 0.7, 0.1),
  dust: new THREE.Color(0.275, 0.25, 0.268),
  scale: 1.0,
};

/** Blows a piece can carry cracks from at once. */
export const CRACKS = 4;

export interface StoneUniforms {
  [uniform: string]: THREE.IUniform;
  /** Rows of three texels: where each rigid stone (or broken lump) is. */
  tGroups: THREE.IUniform<THREE.Texture | null>;
  /** x ember in the eyes, y crumbled away 0..1, z how far from the carved pose (0..1), w unused */
  uLife: THREE.IUniform<THREE.Vector4>;
  /** Cracks spreading from blows: centre in piece space at rest, radius reached. */
  uCracks: THREE.IUniform<THREE.Vector4[]>;
  uSeed: THREE.IUniform<THREE.Vector3>;
}

// Every vertex belongs to one rigid stone, whose matrix is read from a small float texture:
// the parts of a whole piece, or the lumps of a broken one. Nothing ever bends.
const GROUP_PARS = /* glsl */ `
attribute vec2 aGroup;
uniform highp sampler2D tGroups;
vec4 stoneR0;
vec4 stoneR1;
vec4 stoneR2;
void stoneFetch() {
  int row = int( aGroup.x + 0.5 );
  stoneR0 = texelFetch( tGroups, ivec2( 0, row ), 0 );
  stoneR1 = texelFetch( tGroups, ivec2( 1, row ), 0 );
  stoneR2 = texelFetch( tGroups, ivec2( 2, row ), 0 );
}
vec3 stoneTurn( vec3 v ) { return vec3( dot( stoneR0.xyz, v ), dot( stoneR1.xyz, v ), dot( stoneR2.xyz, v ) ); }
vec3 stonePlace( vec3 v ) { return stoneTurn( v ) + vec3( stoneR0.w, stoneR1.w, stoneR2.w ); }
`;

const VERTEX_PARS = /* glsl */ `
${GROUP_PARS}
attribute vec4 aInfo;
varying vec3 vRest;
varying vec2 vStoneUv;
varying vec3 vFarShade;
flat varying vec3 vTurnX;
flat varying vec3 vTurnY;
flat varying vec3 vTurnZ;
flat varying float vKind;
`;

const VERTEX_NORMAL = /* glsl */ `
stoneFetch();
objectNormal = stoneTurn( objectNormal );
`;

const VERTEX_BEGIN = /* glsl */ `
vRest = position;
vStoneUv = uv;
vFarShade = aInfo.yzw / 255.0;
vKind = aGroup.y;
// Columns of the turn from piece space at rest to view space, for the baked normals.
vTurnX = normalMatrix * vec3( stoneR0.x, stoneR1.x, stoneR2.x );
vTurnY = normalMatrix * vec3( stoneR0.y, stoneR1.y, stoneR2.y );
vTurnZ = normalMatrix * vec3( stoneR0.z, stoneR1.z, stoneR2.z );
transformed = stonePlace( transformed );
`;

const FRAGMENT_PARS = /* glsl */ `
uniform highp sampler3D tNoise;
uniform sampler2D tStoneNormal;
uniform sampler2D tStoneShade;
uniform sampler2D tStoneMask;
uniform float uTime;
uniform vec3 uBase;
uniform vec3 uBase2;
uniform vec3 uVeinColor;
uniform vec4 uVein;
uniform float uVeinFine;
uniform vec4 uSurface;
uniform vec3 uPolishTint;
uniform vec4 uHollow;
uniform vec4 uEdge;
uniform vec4 uSss;
uniform vec3 uInside;
uniform vec3 uTrim;
uniform vec3 uTrimSet;
uniform vec3 uIron;
uniform vec3 uEmber;
uniform vec4 uEye;
uniform float uEyeGilt;
uniform float uTrimLeaf;
uniform vec4 uLife;
uniform vec4 uCracks[ ${CRACKS} ];
uniform vec3 uSeed;
uniform float uScale;
varying vec3 vRest;
varying vec2 vStoneUv;
varying vec3 vFarShade;
flat varying vec3 vTurnX;
flat varying vec3 vTurnY;
flat varying vec3 vTurnZ;
flat varying float vKind;

// Set in main(), read by the patched lighting below.
vec4 stoneSss = vec4( 1.0, 1.0, 1.0, 0.0 );
float stoneAO = 1.0;
float stoneIsMetal = 0.0;

/** Tilt a normal by the slope of a height field seen in screen space. */
vec3 stoneBump( vec3 surfPos, vec3 surfNorm, vec2 dHdxy ) {
  vec3 sigmaX = dFdx( surfPos );
  vec3 sigmaY = dFdy( surfPos );
  vec3 r1 = cross( sigmaY, surfNorm );
  vec3 r2 = cross( surfNorm, sigmaX );
  float det = dot( sigmaX, r1 );
  vec3 grad = sign( det ) * ( dHdxy.x * r1 + dHdxy.y * r2 );
  return normalize( abs( det ) * surfNorm - grad );
}
`;

// Replaces <map_fragment>: solid marble from the 3D noise field, then what time did to it.
const FRAGMENT_COLOR = /* glsl */ `
bool stoneBroken = vKind > 0.5 && vKind < 1.5;
bool stoneFar = vKind > 1.5;
vec3 stoneShade = texture2D( tStoneShade, vStoneUv ).rgb;
vec3 stoneMask = texture2D( tStoneMask, vStoneUv ).rgb;
if ( stoneFar ) {
  stoneShade = vec3( vFarShade.x, vFarShade.x, 0.5 );
  stoneMask = vec3( vFarShade.yz, 1.0 );
} else if ( stoneBroken ) {
  stoneShade = vec3( 0.8, 0.8, 0.5 );
  stoneMask = vec3( 0.0, 0.0, 1.0 );
}

vec3 stoneP = vRest * uScale + uSeed;
vec4 stoneLow = texture( tNoise, stoneP * 0.23 );
vec3 stoneWarp = stoneLow.xyz - 0.5;
vec4 stoneMain = texture( tNoise, stoneP * 0.52 + stoneWarp * 0.42 );
vec4 stoneFine = texture( tNoise, stoneP * 1.73 + stoneWarp * 0.9 + 0.31 );
vec4 stoneGrain = texture( tNoise, stoneP * 9.1 );

// Rubble crumbles away along the stone's own grain.
float stoneCrumbleN = stoneFine.b * 0.45 + stoneGrain.g * 0.55;
if ( uLife.y > 0.0 && stoneCrumbleN < uLife.y * 1.2 - 0.1 ) discard;

// Veins are the 0.5 iso-surfaces of the noise fields: sheets through the stone that show as
// lines where they meet the surface, and carry on across a broken face.
float stoneD1 = abs( stoneMain.r - 0.5 ) * 2.0;
float stoneAA1 = fwidth( stoneD1 ) * 1.25 + 1e-4;
float stoneSparse = smoothstep( uVein.w - 0.12, uVein.w + 0.12, stoneLow.b );
float stoneVein1 = ( 1.0 - smoothstep( uVein.x - stoneAA1, uVein.x + stoneAA1, stoneD1 ) ) * stoneSparse;
float stoneD2 = abs( stoneFine.g - 0.5 ) * 2.0;
float stoneAA2 = fwidth( stoneD2 ) * 1.25 + 1e-4;
float stoneVein2 = ( 1.0 - smoothstep( uVein.x * 0.5 - stoneAA2, uVein.x * 0.5 + stoneAA2, stoneD2 ) ) * smoothstep( 0.5, 0.7, stoneLow.a ) * uVeinFine;
float stoneVein = clamp( stoneVein1 + stoneVein2, 0.0, 1.0 );
float stoneHalo = ( 1.0 - smoothstep( 0.0, uVein.x * 7.0, stoneD1 ) ) * uVein.y * stoneSparse;

// What the carving left where: metal, iron, polish, and the eyes (metal and iron at once).
float stoneEye = smoothstep( 0.72, 0.95, min( stoneMask.r, stoneMask.g ) );
float stoneTrim = smoothstep( 0.62, 0.88, stoneMask.r ) * ( 1.0 - smoothstep( 0.3, 0.6, stoneMask.g ) );
stoneTrim = max( stoneTrim, stoneEye * uEyeGilt );
float stoneIron = smoothstep( 0.35, 0.65, stoneMask.g ) * ( 1.0 - stoneEye );
float stonePolish = smoothstep( 0.2, 0.45, stoneMask.r ) * ( 1.0 - stoneTrim ) * ( 1.0 - stoneIron );

// Light that reaches a point: as carved while the piece holds its pose, each stone's own
// hollows only once it moves.
stoneAO = mix( stoneShade.g, stoneShade.r, uLife.z );
// Bend of the surface: above the middle an edge, below it a hollow.
float stoneBend = ( stoneShade.b - 0.5 ) * 2.0;
float stoneHollow = clamp( smoothstep( 0.04, 0.5, - stoneBend ) * 0.75 + smoothstep( 0.55, 0.12, stoneShade.g ) * 0.65, 0.0, 1.0 );
stoneHollow *= 0.65 + 0.7 * stoneFine.a;
float stoneEdge = smoothstep( 0.1, 0.55, stoneBend + ( stoneGrain.r - 0.5 ) * 0.35 + ( stoneFine.r - 0.5 ) * 0.4 );

vec3 stoneColor = mix( uBase, uBase2, smoothstep( 0.3, 0.7, stoneLow.g ) );
stoneColor = mix( stoneColor, uVeinColor, clamp( stoneVein * uVein.z + stoneHalo, 0.0, 1.0 ) );
stoneColor *= 0.93 + 0.14 * stoneGrain.b;
stoneColor *= mix( vec3( 1.0 ), uPolishTint, stonePolish );
float stoneRough = mix( uSurface.x + 0.16 * ( stoneGrain.a - 0.5 ), uSurface.y + 0.1 * ( stoneMain.a - 0.5 ), stonePolish );
stoneColor = mix( stoneColor, uEdge.rgb, stoneEdge * uEdge.a * ( 1.0 - 0.45 * stonePolish ) );
stoneRough = mix( stoneRough, stoneRough * 0.86, stoneEdge );
stoneColor = mix( stoneColor, uHollow.rgb, clamp( stoneHollow * uHollow.a, 0.0, 1.0 ) );
stoneRough = mix( stoneRough, 0.85, stoneHollow * 0.7 );

// Metal: worn bright on the edges, dark with age in the hollows.
vec3 stoneTrimColor = uTrim * ( 0.8 + 0.25 * stoneFine.g ) * mix( 1.0, 0.28, stoneHollow ) * ( 1.0 + 0.25 * stoneEdge );
float stoneTrimRough = clamp( uTrimSet.x + 0.22 * ( stoneFine.r - 0.5 ) + 0.3 * stoneHollow - 0.08 * stoneEdge, 0.12, 1.0 );
stoneColor = mix( stoneColor, stoneTrimColor, stoneTrim );
stoneRough = mix( stoneRough, stoneTrimRough, stoneTrim );
vec3 stoneIronColor = uIron * ( 0.7 + 0.5 * stoneFine.g ) * mix( 1.0, 0.4, stoneHollow ) + vec3( 0.16, 0.15, 0.14 ) * stoneEdge;
stoneColor = mix( stoneColor, stoneIronColor, stoneIron );
stoneRough = mix( stoneRough, clamp( 0.38 + 0.3 * ( stoneFine.r - 0.5 ) + 0.3 * stoneHollow - 0.12 * stoneEdge, 0.18, 1.0 ), stoneIron );
stoneIsMetal = max( stoneTrim, stoneIron );

// Freshly broken faces: raw stone, paler than the old skin.
if ( stoneBroken ) {
  stoneColor = mix( uInside, uInside * 0.72, smoothstep( 0.3, 0.7, stoneFine.g ) );
  stoneColor = mix( stoneColor, uVeinColor, stoneVein * 0.4 );
  stoneColor *= 0.8 + 0.4 * stoneGrain.b;
  stoneRough = 0.88;
}

// Cracks run outward from a blow along the very lines the piece will come apart on.
float stoneCrack = 0.0;
float stoneCrackLip = 0.0;
if ( ! stoneBroken ) {
  float gap = stoneMask.b * 0.05;
  float open = 0.0;
  for ( int i = 0; i < ${CRACKS}; i ++ ) {
    if ( uCracks[ i ].w <= 0.0 ) continue;
    float reach = uCracks[ i ].w * ( 0.75 + 0.5 * stoneFine.b );
    open = max( open, 1.0 - smoothstep( reach * 0.35, reach, distance( vRest, uCracks[ i ].xyz ) ) );
  }
  if ( open > 0.0 ) {
    float wide = mix( 0.0006, 0.0052, open ) * ( 0.7 + 0.6 * stoneGrain.r );
    float soft = fwidth( gap ) + 0.0006;
    stoneCrack = ( 1.0 - smoothstep( wide - soft, wide + soft, gap ) ) * smoothstep( 0.0, 0.12, open );
    stoneCrackLip = ( 1.0 - smoothstep( wide * 2.4, wide * 3.4 + soft, gap ) ) * smoothstep( 0.05, 0.4, open ) - stoneCrack;
    stoneColor = mix( stoneColor, uInside, clamp( stoneCrackLip, 0.0, 1.0 ) * 0.7 );
    stoneColor = mix( stoneColor, uInside * 0.03, stoneCrack );
    stoneRough = mix( stoneRough, 0.95, max( stoneCrack, clamp( stoneCrackLip, 0.0, 1.0 ) ) );
    stoneIsMetal *= 1.0 - stoneCrack;
    stoneAO *= 1.0 - 0.8 * stoneCrack;
  }
}
diffuseColor.rgb = stoneColor;
`;

// Replaces <normal_fragment_maps>: the carving, baked in piece space, turned with its stone.
const FRAGMENT_NORMAL = /* glsl */ `
{
  float stoneFlat = 1.0;
  if ( ! stoneFar && ! stoneBroken ) {
    vec3 n = texture2D( tStoneNormal, vStoneUv ).xyz * 2.0 - 1.0;
    // Carving finer than a pixel averages out in the smaller copies of the map; what is lost
    // in length comes back as roughness, so distant carving shines softly instead of crawling.
    stoneFlat = clamp( length( n ), 0.3, 1.0 );
    normal = normalize( vTurnX * n.x + vTurnY * n.y + vTurnZ * n.z );
  }
  roughnessFactor = min( 1.0, sqrt( roughnessFactor * roughnessFactor + 0.5 * ( 1.0 - stoneFlat ) / stoneFlat ) );
  if ( stoneBroken ) {
    float h = ( stoneGrain.r - 0.5 ) * 0.02 + ( stoneFine.b - 0.5 ) * 0.05;
    normal = stoneBump( - vViewPosition, normal, vec2( dFdx( h ), dFdy( h ) ) );
  }
  stoneSss = vec4( uSss.rgb, uSss.a * ( 1.0 - stoneIsMetal ) );
}
`;

const FRAGMENT_EMISSIVE = /* glsl */ `
{
  float flicker = 0.86 + 0.14 * sin( uTime * 7.3 + uSeed.x * 9.0 ) * sin( uTime * 4.1 + uSeed.y * 5.0 );
  // Too far off for the map to show an eye, the ember is drawn where the eye is, never smaller
  // than a pixel or two: that a piece has woken is seen from across the board.
  float pixel = min( 0.7 * length( fwidth( vRest ) ), 0.025 );
  float reach = max( uEye.w, 1.3 * pixel );
  float spot = 1.0 - smoothstep( 0.6, 1.3, distance( vec3( abs( vRest.x ), vRest.yz ), uEye.xyz ) / reach );
  float glow = max( stoneEye, 1.8 * spot * smoothstep( 0.25, 0.6, pixel / uEye.w ) );
  // A tower's loops are many times the size of an iris: the fire in them is dimmer, and burns low.
  float fire = clamp( 0.012 / uEye.w, 0.25, 1.0 ) * ( 1.35 - 0.95 * smoothstep( -0.09, 0.09, vRest.y - uEye.y ) );
  totalEmissiveRadiance += uEmber * glow * fire * uLife.x * flicker;
}
`;

const FRAGMENT_AO = /* glsl */ `
float ambientOcclusion = stoneAO;
reflectedLight.indirectDiffuse *= ambientOcclusion;
#if defined( USE_ENVMAP ) && defined( STANDARD )
  float stoneNV = saturate( dot( geometryNormal, geometryViewDir ) );
  reflectedLight.indirectSpecular *= computeSpecularOcclusion( stoneNV, ambientOcclusion, material.roughness );
#endif
// Only the key light casts shadows; deep folds should not catch the others in full.
float stoneOpen = mix( 0.22, 1.0, smoothstep( 0.0, 0.75, ambientOcclusion ) );
reflectedLight.directDiffuse *= stoneOpen;
reflectedLight.directSpecular *= stoneOpen;
`;

// Direct diffuse with light wrapping a little past the terminator, tinted by the stone.
const DIRECT_DIFFUSE = 'reflectedLight.directDiffuse += irradiance * diffuseBRDF * ( 1.0 - F );';
const DIRECT_DIFFUSE_WRAPPED = /* glsl */ `
	float stoneWrapNL = saturate( ( dot( geometryNormal, directLight.direction ) + stoneSss.a ) / ( 1.0 + stoneSss.a ) );
	vec3 stoneScatter = max( stoneWrapNL - dotNL, 0.0 ) * directLight.color * stoneSss.rgb;
	reflectedLight.directDiffuse += ( irradiance + stoneScatter ) * diffuseBRDF * ( 1.0 - F );
`;

const replace = (src: string, token: string, by: string): string => {
  if (!src.includes(token)) throw new Error(`stone material: shader chunk ${token} not found`);
  return src.replace(token, by);
};

function patch(shader: THREE.WebGLProgramParametersWithUniforms): void {
  let v = shader.vertexShader;
  v = replace(v, '#include <common>', `#include <common>\n${VERTEX_PARS}`);
  v = replace(v, '#include <beginnormal_vertex>', `#include <beginnormal_vertex>\n${VERTEX_NORMAL}`);
  v = replace(v, '#include <begin_vertex>', `#include <begin_vertex>\n${VERTEX_BEGIN}`);
  shader.vertexShader = v;

  let f = shader.fragmentShader;
  f = replace(f, '#include <common>', `#include <common>\n${FRAGMENT_PARS}`);
  f = replace(f, '#include <map_fragment>', FRAGMENT_COLOR);
  f = replace(f, '#include <roughnessmap_fragment>', 'float roughnessFactor = clamp( stoneRough, 0.05, 1.0 );');
  f = replace(f, '#include <metalnessmap_fragment>', 'float metalnessFactor = stoneIsMetal * ( 1.0 - uTrimLeaf * stoneTrim );');
  f = replace(f, '#include <normal_fragment_maps>', FRAGMENT_NORMAL);
  f = replace(f, '#include <emissivemap_fragment>', FRAGMENT_EMISSIVE);
  f = replace(f, '#include <aomap_fragment>', FRAGMENT_AO);
  const lightsPars = THREE.ShaderChunk.lights_physical_pars_fragment;
  if (!lightsPars.includes(DIRECT_DIFFUSE)) throw new Error('stone material: direct diffuse line not found in lights_physical_pars_fragment');
  f = replace(f, '#include <lights_physical_pars_fragment>', lightsPars.replace(DIRECT_DIFFUSE, DIRECT_DIFFUSE_WRAPPED));
  f = replace(f, '#include <lights_fragment_maps>', '#include <lights_fragment_maps>\n#ifdef USE_ENVMAP\n\tradiance *= mix( uTrimSet.z, uTrimSet.y, stoneIsMetal );\n#endif');
  shader.fragmentShader = f;
}

export type StoneMaterial = THREE.MeshStandardMaterial & { userData: { stone: StoneUniforms } };

/** Colour and shadow materials of one piece. They share the texture that says where its stones are. */
export interface StoneMaterials {
  color: StoneMaterial;
  depth: THREE.MeshDepthMaterial;
}

const color4 = (c: THREE.ColorRepresentation, w: number): THREE.Vector4 => {
  const k = new THREE.Color(c);
  return new THREE.Vector4(k.r, k.g, k.b, w);
};

/** The uniforms that come from the look, so that it can be edited live. */
function lookUniforms(look: StoneLook): Record<string, THREE.IUniform> {
  return {
    uBase: { value: new THREE.Color(look.base) },
    uBase2: { value: new THREE.Color(look.base2) },
    uVeinColor: { value: new THREE.Color(look.vein) },
    uVein: { value: new THREE.Vector4(look.veinWidth, look.veinHalo, look.veinAmount, look.veinSparsity) },
    uVeinFine: { value: look.veinFine },
    uSurface: { value: new THREE.Vector4(look.roughness, look.polish, 0, 0) },
    uPolishTint: { value: new THREE.Color(look.polishTint) },
    uHollow: { value: color4(look.hollow, look.hollowAmount) },
    uEdge: { value: color4(look.edge, look.edgeAmount) },
    uSss: { value: color4(look.sssTint, look.sssWrap) },
    uInside: { value: new THREE.Color(look.inside) },
    uTrim: { value: new THREE.Color(look.trim) },
    uTrimSet: { value: new THREE.Vector3(look.trimRoughness, look.trimEnv, look.stoneEnv) },
    uTrimLeaf: { value: look.trimLeaf },
    uIron: { value: new THREE.Color(look.iron) },
    uEmber: { value: new THREE.Color(look.ember) },
    uScale: { value: look.scale },
  };
}

/**
 * The materials of one piece. All pieces share one compiled program; each has its own uniform
 * values (where its stones are, its seed, its cracks).
 */
export function createStoneMaterials(shared: StoneShared, { type, maps, eye }: Pick<PieceTemplate, 'type' | 'maps' | 'eye'>, look: StoneLook, seed = new THREE.Vector3()): StoneMaterials {
  const color = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, metalness: 0 }) as StoneMaterial;
  const uniforms: StoneUniforms = {
    ...lookUniforms(look),
    tNoise: shared.tNoise,
    uTime: shared.uTime,
    tStoneNormal: { value: maps.normal },
    tStoneShade: { value: maps.shade },
    tStoneMask: { value: maps.mask },
    tGroups: { value: null },
    uLife: { value: new THREE.Vector4(0, 0, 0, 0) },
    uCracks: { value: Array.from({ length: CRACKS }, () => new THREE.Vector4(0, 0, 0, 0)) },
    uSeed: { value: seed.clone() },
    uEye: { value: eye },
    // The horse's eyes are of its army's metal, like its mane.
    uEyeGilt: { value: type === 'n' ? 1 : 0 },
  };
  color.userData.stone = uniforms;
  color.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    patch(shader);
  };
  color.customProgramCacheKey = () => 'carved-stone-v1';
  color.name = 'stone';

  const depth = new THREE.MeshDepthMaterial();
  depth.onBeforeCompile = (shader) => {
    shader.uniforms.tGroups = uniforms.tGroups;
    let v = replace(shader.vertexShader, '#include <common>', `#include <common>\n${GROUP_PARS}`);
    v = replace(v, '#include <begin_vertex>', '#include <begin_vertex>\nstoneFetch();\ntransformed = stonePlace( transformed );');
    shader.vertexShader = v;
  };
  depth.customProgramCacheKey = () => 'carved-stone-depth-v1';
  depth.name = 'stone-depth';
  return { color, depth };
}

/** Copy look values into an existing material (for live tuning). */
export function applyStoneLook(material: StoneMaterial, look: StoneLook): void {
  const u = material.userData.stone;
  for (const [name, from] of Object.entries(lookUniforms(look))) {
    const to = u[name];
    if (typeof from.value === 'number') to.value = from.value;
    else (to.value as { copy(v: unknown): void }).copy(from.value);
  }
}
