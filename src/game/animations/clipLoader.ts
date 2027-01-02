import * as THREE from 'three';

// Loader for the baked animation clips served as plain JSON at
// /assets/animations/*.json. The format is a bare
// `{ name, duration, tracks: [{ name, times, values }] }` blob, so the track
// kind has to be inferred from the target property and the value stride.

export interface ClipTrackJson {
  name: string;
  times: number[];
  values: number[];
  /** Optional explicit three.js track type, e.g. "quaternion". */
  type?: string;
}

export interface ClipJson {
  name?: string;
  duration?: number;
  tracks?: ClipTrackJson[];
}

/** Retargeted clips ship wrapped: `{ ok, bones_matched, ..., clip: {...} }`. */
function unwrap(json: unknown): ClipJson | null {
  if (!json || typeof json !== 'object') return null;
  const record = json as Record<string, unknown>;
  const wrapped = record.clip;
  if (wrapped && typeof wrapped === 'object') return unwrap(wrapped);
  if (Array.isArray(record.tracks)) return record as unknown as ClipJson;
  return null;
}

type TrackKind = 'quaternion' | 'vector' | 'number';

/** Decide which KeyframeTrack subclass a serialized track needs. */
export function trackKind(track: ClipTrackJson): TrackKind {
  if (track.type === 'quaternion' || track.type === 'vector' || track.type === 'number') {
    return track.type;
  }
  const property = track.name.split('.').pop() ?? '';
  if (/quaternion|rotation/i.test(property) && !/^rotation$/.test(track.name)) {
    // `.quaternion` is unambiguous; a bare `.rotation` below is decided by stride.
    return 'quaternion';
  }
  if (/scale|position|translation/i.test(property)) return 'vector';
  if (/morph|influence|weight/i.test(property)) return 'number';
  // Fall back to the value stride: 4 floats per key is a quaternion.
  const keys = track.times.length || 1;
  if (track.values.length === keys * 4) return 'quaternion';
  if (track.values.length === keys * 3) return 'vector';
  return 'number';
}

function buildTrack(track: ClipTrackJson): THREE.KeyframeTrack | null {
  if (!track.name || !track.times?.length || !track.values?.length) return null;
  const times = Float32Array.from(track.times);
  const values = Float32Array.from(track.values);
  switch (trackKind(track)) {
    case 'quaternion':
      return new THREE.QuaternionKeyframeTrack(track.name, times, values);
    case 'vector':
      return new THREE.VectorKeyframeTrack(track.name, times, values);
    default:
      return new THREE.NumberKeyframeTrack(track.name, times, values);
  }
}

/** Convert a serialized clip into an AnimationClip, or null when unusable. */
export function parseClipJson(json: ClipJson, fallbackName = 'clip'): THREE.AnimationClip | null {
  const tracks = (json.tracks ?? []).map(buildTrack).filter((t): t is THREE.KeyframeTrack => t !== null);
  if (tracks.length === 0) return null;
  const longest = tracks.reduce((max, track) => Math.max(max, track.times[track.times.length - 1] ?? 0), 0);
  const duration = Number.isFinite(json.duration) && (json.duration ?? 0) > 0 ? (json.duration as number) : longest;
  const clip = new THREE.AnimationClip(json.name ?? fallbackName, duration, tracks);
  clip.optimize();
  return clip;
}

const clipCache = new Map<string, Promise<THREE.AnimationClip | null>>();

/** Fetch and parse one clip file. Never rejects: a missing clip is not fatal. */
export function loadClipJson(url: string): Promise<THREE.AnimationClip | null> {
  const cached = clipCache.get(url);
  if (cached) return cached;
  const promise = (async () => {
    try {
      const response = await fetch(url);
      if (!response.ok) return null;
      const text = await response.text();
      if (!text.trim().startsWith('{')) return null;
      const json = unwrap(JSON.parse(text));
      return json ? parseClipJson(json, url) : null;
    } catch {
      return null;
    }
  })();
  clipCache.set(url, promise);
  return promise;
}

/** Load a list of clip urls, dropping the ones that failed. */
export async function loadClips(urls: readonly string[]): Promise<THREE.AnimationClip[]> {
  const loaded = await Promise.all(urls.map((url) => loadClipJson(url)));
  return loaded.filter((clip): clip is THREE.AnimationClip => clip !== null);
}



/**
 * Remap clip track node names to match a skeleton's naming convention.
 * Mixamo exports vary: "Hips" vs "mixamorig:Hips" vs "mixamorigHips".
 * Detect the rig's prefix from its nodes and rewrite tracks accordingly.
 */
export function retargetClipToRig(clip: THREE.AnimationClip, root: THREE.Object3D): THREE.AnimationClip {
  const names = new Set<string>();
  root.traverse((o) => { if (o.name) names.add(o.name); });
  const hasMixamoColon = names.has('mixamorig:Hips');
  const hasMixamoPlain = names.has('mixamorigHips');
  const hasPlain = names.has('Hips');

  const remapName = (name: string): string => {
    const dot = name.indexOf('.');
    if (dot <= 0) return name;
    const node = name.slice(0, dot);
    const prop = name.slice(dot);
    const stripped = node.replace(/^mixamorig[:_]?/, '');
    if (names.has(node)) return name;
    if (hasMixamoColon && names.has('mixamorig:' + stripped)) return 'mixamorig:' + stripped + prop;
    if (hasMixamoPlain && names.has('mixamorig' + stripped)) return 'mixamorig' + stripped + prop;
    if (hasPlain && names.has(stripped)) return stripped + prop;
    const lower = stripped.toLowerCase();
    for (const n of names) {
      const nStripped = n.replace(/^mixamorig[:_]?/, '').toLowerCase();
      if (nStripped === lower) return n + prop;
    }
    return name;
  };

  const tracks = clip.tracks.map((tr) => {
    const newName = remapName(tr.name);
    if (newName === tr.name) return tr;
    const cloned = tr.clone();
    cloned.name = newName;
    return cloned;
  });
  return new THREE.AnimationClip(clip.name, clip.duration, tracks, clip.blendMode);
}


/** Drop tracks that don't resolve on the given rig (prevents binding warnings). */
export function filterClipTracksToRig(clip: THREE.AnimationClip, root: THREE.Object3D): THREE.AnimationClip {
  const tracks = clip.tracks.filter((tr) => {
    const nodeName = tr.name.split('.')[0];
    return !!(nodeName && THREE.PropertyBinding.findNode(root, nodeName));
  });
  return tracks.length === clip.tracks.length ? clip : new THREE.AnimationClip(clip.name, clip.duration, tracks, clip.blendMode);
}
export function clearClipCache(): void {
  clipCache.clear();
}
