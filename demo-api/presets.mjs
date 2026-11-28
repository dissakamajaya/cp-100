// Validation for the shared preset file (full panel v4 format). Kept out of worker.mjs:
// workerd only accepts handlers as a Worker module's exports.
const WAVES = ['sine', 'sawtooth', 'triangle'];
const HARMONICS = ['odd', 'even', 'both'];
const KEYS = ['frequencyHz', 'levelPct', 'wave', 'foldPct', 'harmonics'];
export const MAX_BODY = 4096;

const inRange = (v, min, max) => typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max;

function cleanPreset(p) {
  if (p === null) return null;
  if (!p || typeof p !== 'object' || Array.isArray(p)) return undefined;
  const keys = Object.keys(p);
  if (keys.length !== KEYS.length || !KEYS.every(k => keys.includes(k))) return undefined;
  if (!inRange(p.frequencyHz, 20, 4000) || !inRange(p.levelPct, 0, 100) || !inRange(p.foldPct, 0, 100)
    || !WAVES.includes(p.wave) || !HARMONICS.includes(p.harmonics)) return undefined;
  return { frequencyHz: Math.round(p.frequencyHz * 10) / 10, levelPct: Math.round(p.levelPct), wave: p.wave,
    foldPct: Math.round(p.foldPct * 10) / 10, harmonics: p.harmonics };
}

// Same file shape the full panel exports (version 4); returns null when anything is off.
export function parsePresets(text) {
  let o;
  try { o = JSON.parse(text); } catch { return null; }
  if (!o || o.schema !== 'chladni-08' || o.version !== 4 || o.folding !== 'parity-fold-v2'
    || !Array.isArray(o.presets) || o.presets.length !== 8) return null;
  const presets = o.presets.map(cleanPreset);
  if (presets.includes(undefined)) return null;
  return { schema: 'chladni-08', version: 4, folding: 'parity-fold-v2', presets };
}
