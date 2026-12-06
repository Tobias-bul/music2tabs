export type Note = { start: number; end: number; pitch: number; confidence: number; uncertain: boolean; string?: number | null; fret?: number | null };
export const TUNINGS: Record<string, number[]> = { standard: [40, 45, 50, 55, 59, 64], dropd: [38, 45, 50, 55, 59, 64], dadgad: [38, 45, 50, 55, 57, 62], ukulele: [67, 60, 64, 69], bass: [28, 33, 38, 43] };
type Cand = [number, number][];
const groupNotes = (notes: Note[], tol = 0.03) => {
  const g: Note[][] = [];
  for (const n of [...notes].sort((a, b) => a.start - b.start || a.pitch - b.pitch)) {
    const last = g[g.length - 1];
    if (last && n.start - last[0].start <= tol) last.push(n); else g.push([n]);
  }
  return g;
};
const nz = (c: Cand) => c.map(x => x[1]).filter(f => f > 0);
const span = (c: Cand) => { const f = nz(c); return f.length ? Math.max(...f) - Math.min(...f) : 0; };
const center = (c: Cand) => { const f = nz(c); return f.length ? f.reduce((a, b) => a + b, 0) / f.length : 0; };
const meanStr = (c: Cand) => c.reduce((a, x) => a + x[0], 0) / c.length;
function candidates(pitches: number[], t: number[], capo: number, maxFret: number, cap = 60): Cand[] {
  const opts = pitches.map(p => t.map((s, i) => [i, p - s - capo] as [number, number]).filter(o => o[1] >= 0 && o[1] <= maxFret));
  if (opts.some(o => o.length === 0)) return [];
  const out: Cand[] = [];
  const rec = (i: number, cur: Cand, used: Set<number>) => {
    if (i === opts.length) { out.push([...cur]); return; }
    for (const o of opts[i]) if (!used.has(o[0])) { used.add(o[0]); cur.push(o); rec(i + 1, cur, used); cur.pop(); used.delete(o[0]); }
  };
  rec(0, [], new Set());
  return out.sort((a, b) => span(a) - span(b)).slice(0, cap);
}
function cost(prev: Cand | null, cur: Cand, pos: number | null) {
  let c = span(cur) * 2 + center(cur) * 0.2 + (pos !== null ? Math.abs(center(cur) - pos) * 0.5 : 0);
  if (prev) c += Math.abs(center(cur) - center(prev)) + Math.abs(meanStr(cur) - meanStr(prev)) * 0.3;
  return c;
}
export function mapToTab(notes: Note[], tuning = "standard", capo = 0, maxFret = 24, position: number | null = null): Note[] {
  const t = TUNINGS[tuning];
  const groups = groupNotes(notes);
  const layers = groups.map(g => candidates(g.map(n => n.pitch), t, capo, maxFret));
  const idx = layers.map((l, i) => (l.length ? i : -1)).filter(i => i >= 0);
  const best: [number, number][][] = [];
  idx.forEach((i, k) => best.push(layers[i].map(cand => k === 0 ? [cost(null, cand, position), -1] as [number, number] :
    layers[idx[k - 1]].reduce<[number, number]>((m, p, j) => { const v = best[k - 1][j][0] + cost(p, cand, position); return v < m[0] ? [v, j] : m; }, [Infinity, -1]))));
  const choice = new Map<number, Cand>();
  if (idx.length) {
    let j = best[idx.length - 1].reduce((m, r, q) => (r[0] < best[idx.length - 1][m][0] ? q : m), 0);
    for (let k = idx.length - 1; k >= 0; k--) { choice.set(idx[k], layers[idx[k]][j]); j = best[k][j][1]; }
  }
  const out: Note[] = [];
  groups.forEach((g, i) => { const c = choice.get(i); g.forEach((n, q) => out.push(c ? { ...n, string: c[q][0], fret: c[q][1] } : { ...n, string: null, fret: null })); });
  return out;
}
