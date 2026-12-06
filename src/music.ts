import type { Note } from "./tabs";
export type K = Note & { label?: string | null };
export const NN = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
export const pname = (p: number) => NN[((p % 12) + 12) % 12] + (Math.floor(p / 12) - 1);
const KAL = [60, 62, 64, 65, 67, 69, 71, 72, 74, 76, 77, 79, 81, 83, 84, 86, 88];
const DEG: Record<number, string> = { 0: "1", 2: "2", 4: "3", 5: "4", 7: "5", 9: "6", 11: "7" };
export const mapKalimba = (ns: Note[]): K[] => ns.map(n => KAL.includes(n.pitch) ? { ...n, label: DEG[n.pitch % 12] + "'".repeat(Math.floor((n.pitch - 60) / 12)) } : { ...n, label: null });
export const mapPiano = (ns: Note[]): K[] => ns.map(n => ({ ...n, label: pname(n.pitch) }));
export function mapStylophone(ns: Note[], base = 60): K[] {
  const out: K[] = []; let grp: Note[] = [];
  const flush = () => { if (!grp.length) return; const t = grp.reduce((a, b) => (b.pitch > a.pitch ? b : a)); const k = t.pitch - base + 1; out.push({ ...t, label: k >= 1 && k <= 20 ? String(k) : null }); grp = []; };
  for (const n of [...ns].sort((a, b) => a.start - b.start)) { if (grp.length && n.start - grp[0].start > 0.05) flush(); grp.push(n); }
  flush(); return out;
}
export function estimateBpm(starts: number[]): number {
  const s = starts.filter((x, i) => i === 0 || x - starts[i - 1] > 0.03);
  if (s.length < 4) return 100;
  let best = 100, bs = Infinity;
  for (let b = 60; b <= 180; b++) {
    const g = 60 / b / 4; let e = 0;
    for (const t of s) { const r = (t - s[0]) / g; e += Math.abs(r - Math.round(r)); }
    const sc = e / s.length + 0.003 * Math.abs(b - 110);
    if (sc < bs) { bs = sc; best = b; }
  }
  return best;
}
const DUR: [number, string][] = [[1, "1/16"], [2, "1/8"], [3, "1/8."], [4, "1/4"], [6, "1/4."], [8, "1/2"], [12, "1/2."], [16, "1"]];
export const durLabel = (d: number) => DUR.reduce((a, b) => (Math.abs(b[0] - d) < Math.abs(a[0] - d) ? b : a))[1];

export type Chord = { root: number; name: string; tones: number[] };
const TPL: [string, number[], number][] = [["", [0, 4, 7], 0], ["m", [0, 3, 7], 0], ["7", [0, 4, 7, 10], .08], ["m7", [0, 3, 7, 10], .08], ["maj7", [0, 4, 7, 11], .1], ["sus4", [0, 5, 7], .12], ["sus2", [0, 2, 7], .12], ["dim", [0, 3, 6], .1]];
export function detectChord(w: number[]): Chord | null {
  const tot = w.reduce((a, b) => a + b, 0); if (tot <= 0) return null;
  let best: Chord | null = null, bs = 0.4;
  for (let r = 0; r < 12; r++) for (const [nm, iv, pen] of TPL) {
    const set = iv.map(i => (r + i) % 12);
    const inside = set.reduce((a, p) => a + w[p], 0);
    if (set.filter(p => w[p] > 0.05 * tot).length < 3) continue;
    const sc = (inside + 0.2 * w[r] - 0.7 * (tot - inside)) / tot - pen;
    if (sc > bs) { bs = sc; best = { root: r, name: NN[r] + nm, tones: iv }; }
  }
  return best;
}
export function chordsAt(notes: Note[], bpm: number, offset: number) {
  const win = 120 / bpm; const end = notes.length ? Math.max(...notes.map(n => n.end)) : 0; const list: (Chord | null)[] = [];
  for (let t = offset; t < end; t += win) {
    const w = Array(12).fill(0);
    for (const n of notes) { const ov = Math.min(n.end, t + win) - Math.max(n.start, t); if (ov > 0) w[n.pitch % 12] += ov * (0.5 + n.confidence); }
    list.push(detectChord(w));
  }
  return { win, list };
}
export function chordShape(c: Chord, tuning: number[], capo: number, guitar: boolean): number[] | null {
  const t = tuning.map(x => x + capo), n = t.length;
  const req = c.tones.filter(iv => !(c.tones.length >= 4 && iv === 7)).map(iv => (c.root + iv) % 12);
  const minP = guitar ? 4 : 3; let best: number[] | null = null, bc = 1e9;
  for (let w = 0; w <= 9; w++) {
    const opts = t.map(() => { const o: number[] = []; if (guitar) o.push(-1); if (w === 0) o.push(0); for (let f = Math.max(1, w); f <= w + 3; f++) o.push(f); return o; });
    const cur: number[] = [];
    const ev = () => {
      const pl = cur.map((f, i) => (f >= 0 ? i : -1)).filter(i => i >= 0); if (pl.length < minP) return;
      const pcs = new Set(pl.map(i => (t[i] + cur[i]) % 12)); const all = new Set(c.tones.map(iv => (c.root + iv) % 12)); if (!req.every(p => pcs.has(p)) || [...pcs].some(p => !all.has(p))) return;
      if (guitar && (t[pl[0]] + cur[pl[0]]) % 12 !== c.root) return;
      const pos = cur.filter(f => f > 0); const mn = pos.length ? Math.min(...pos) : 0, mx = pos.length ? Math.max(...pos) : 0;
      const cm = pos.filter(f => f === mn).length;
      const cost = pos.length - (cm >= 2 ? cm - 1 : 0) + 0.3 * Math.max(0, mn - 1) + 0.5 * (mx - mn) + 0.5 * cur.filter(f => f === -1).length;
      if (cost < bc) { bc = cost; best = [...cur]; }
    };
    const rec = (s: number) => { if (s === n) { ev(); return; } for (const f of opts[s]) { if (f === -1 && s > 0 && cur[s - 1] !== -1) continue; cur.push(f); rec(s + 1); cur.pop(); } };
    rec(0);
  }
  return best;
}
