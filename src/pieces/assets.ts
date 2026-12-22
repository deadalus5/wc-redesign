import * as THREE from 'three';

// BASE_URL is '/' in dev and the Pages sub-path in builds; it always ends with a slash.
export const ASSETS = `${import.meta.env.BASE_URL}assets`;
/** Smaller copies of the textures, for phones and tablets (scripts/make-lite-assets.sh). */
export const LITE_ASSETS = `${ASSETS}/lite`;

const textureLoader = new THREE.TextureLoader();

/**
 * How many times a failed download is tried again. None by default (a desktop on a wire); the
 * touch profile sets a few, since one dropped request on a phone's connection would otherwise
 * end the loading for good.
 */
let retries = 0;

export function configureAssets(options: { retries: number }): void {
  retries = options.retries;
}

/** Run a download, trying again after a growing pause if it fails. */
export async function withRetries<T>(load: () => Promise<T>): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await load();
    } catch (err) {
      if (attempt >= retries) throw err;
      await new Promise((r) => setTimeout(r, 500 * 2 ** attempt));
    }
  }
}

/** `fetch` that fails on an error status and is tried again like the other downloads. */
export function fetchAsset(url: string): Promise<Response> {
  if (retries === 0) return fetch(url);
  return withRetries(async () => {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`${response.status} for ${url}`);
    return response;
  });
}

export interface TextureOptions {
  srgb?: boolean;
  repeat?: boolean;
  /** glTF UVs expect unflipped images. */
  flipY?: boolean;
  anisotropy?: number;
}

const textureCache = new Map<string, Promise<THREE.Texture>>();

export function loadTexture(url: string, opts: TextureOptions = {}): Promise<THREE.Texture> {
  const key = url + JSON.stringify(opts);
  let p = textureCache.get(key);
  if (!p) {
    p = (retries === 0 ? textureLoader.loadAsync(url) : withRetries(() => textureLoader.loadAsync(url))).then((tex) => {
      tex.colorSpace = opts.srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      tex.flipY = opts.flipY ?? true;
      if (opts.repeat) tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
      tex.anisotropy = opts.anisotropy ?? 8;
      tex.needsUpdate = true;
      return tex;
    });
    textureCache.set(key, p);
  }
  return p;
}
