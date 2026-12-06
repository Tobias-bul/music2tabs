import { useEffect, useMemo, useRef, useState } from "react";
import { Capacitor } from "@capacitor/core";
import { Filesystem, Directory } from "@capacitor/filesystem";
import { Share } from "@capacitor/share";
import { transcribe } from "./transcribe";
import { mapToTab, TUNINGS, type Note } from "./tabs";
import { toMidi } from "./midi";
import { NN, mapKalimba, mapPiano, mapStylophone, estimateBpm, chordsAt, chordShape, durLabel, type K, type Chord } from "./music";

type Kind = "str" | "kal" | "pno" | "sty";
const I = (label: string, kind: Kind, max: number, chords: boolean, wave: OscillatorType) => ({ label, kind, max, chords, wave });
const INSTR: Record<string, ReturnType<typeof I>> = {
  standard: I("Kytara – standardní (E)", "str", 24, true, "triangle"), dropd: I("Kytara – Drop D", "str", 24, true, "triangle"),
  dadgad: I("Kytara – DADGAD", "str", 24, true, "triangle"), ukulele: I("Ukulele (GCEA)", "str", 15, true, "triangle"),
  bass: I("Basa – 4 struny", "str", 24, false, "triangle"), kalimba: I("Kalimba (17 tónů, C dur)", "kal", 0, false, "sine"),
  piano: I("Klavír", "pno", 0, false, "triangle"), stylophone: I("Stylophone (20 kláves)", "sty", 0, false, "sawtooth") };
type Project = { id: string; name: string; date: string; tuning: string; notes: Note[]; bpm?: number };
const KEY = "m2t_projects";
const load = (): Project[] => { try { return JSON.parse(localStorage.getItem(KEY) || "[]"); } catch { return []; } };
const save = (p: Project[]) => { try { localStorage.setItem(KEY, JSON.stringify(p)); } catch { /* full */ } };
function columns(notes: K[]) {
  const cols: K[][] = [];
  for (const n of notes) { const l = cols[cols.length - 1]; if (l && Math.abs(n.start - l[0].start) <= 0.05) l.push(n); else cols.push([n]); }
  return cols;
}
function Diagram({ f }: { f: number[] }) {
  const n = f.length, pos = f.filter(x => x > 0), mx = pos.length ? Math.max(...pos) : 0, mn = pos.length ? Math.min(...pos) : 1;
  const st = mx > 4 ? mn : 1, X = (i: number) => 10 + i * (44 / (n - 1));
  return <svg width="64" height="78" viewBox="0 0 64 78">
    {[0, 1, 2, 3, 4].map(r => <line key={r} x1={10} x2={54} y1={18 + r * 12} y2={18 + r * 12} stroke="#6e7681" strokeWidth={r === 0 && st === 1 ? 3 : 1} />)}
    {f.map((_, i) => <line key={i} x1={X(i)} x2={X(i)} y1={18} y2={66} stroke="#6e7681" />)}
    {f.map((x, i) => x > 0 ? <circle key={i} cx={X(i)} cy={18 + (x - st + 0.5) * 12} r={4.5} fill="#2f81f7" /> : <text key={i} x={X(i)} y={12} fontSize="10" textAnchor="middle" fill="#8b949e">{x === 0 ? "o" : "x"}</text>)}
    {st > 1 && <text x={58} y={30} fontSize="9" fill="#8b949e">{st}.</text>}</svg>;
}
const css = `body{margin:0;background:#0d1117}.wrap{font-family:system-ui,sans-serif;color:#e6edf3;padding:16px;max-width:720px;margin:0 auto}
h1{margin:8px 0 4px;font-size:26px}.muted{color:#8b949e;font-size:14px}.card{background:#161b22;border:1px solid #30363d;border-radius:14px;padding:14px;margin:14px 0}
label.f{display:block;font-size:13px;color:#8b949e;margin:10px 0 4px}select,input[type=number],input.nm{width:100%;box-sizing:border-box;background:#0d1117;color:#e6edf3;border:1px solid #30363d;border-radius:10px;padding:10px;font-size:16px}
.btn{display:block;text-align:center;background:#2f81f7;color:#fff;border:0;border-radius:12px;padding:12px;font-size:16px;font-weight:600;margin-top:10px;width:100%;box-sizing:border-box}
.btn.alt{background:#21262d;border:1px solid #30363d;color:#e6edf3}.btn.on{background:#238636}.row{display:flex;gap:8px;align-items:center}.row>*{flex:1}
.bar{height:10px;background:#21262d;border-radius:6px;overflow:hidden;margin:10px 0}.bar>div{height:100%;background:#2f81f7}
.proj{display:flex;align-items:center;justify-content:space-between;padding:12px 0;border-top:1px solid #21262d}.proj:first-child{border-top:0}
.tab{display:flex;overflow-x:auto;background:#0d1117;border:1px solid #30363d;border-radius:12px;padding:8px 0}
.labels{position:sticky;left:0;background:#0d1117;z-index:2;padding:0 8px;color:#8b949e;font-weight:600;font-size:13px}.cols{display:flex}.col{box-sizing:border-box}
.cell{height:30px;display:flex;align-items:center;justify-content:center;background:linear-gradient(transparent 14px,#3d444d 14px,#3d444d 15px,transparent 15px)}
.cell.p{background:none;border-bottom:1px solid #21262d}.cell span{background:#0d1117;padding:0 3px;font-weight:600}.u{opacity:.5;font-style:italic}
.col.on{background:#1f3a6e;border-radius:6px}.col.bar{border-left:2px solid #6e7681}.bad{color:#f85149;text-align:center;font-weight:700}
.mini{height:20px;line-height:20px;font-size:12px;text-align:center;color:#8b949e;white-space:nowrap}.mini.ch{color:#f2cc60;font-weight:700;font-size:14px}
.hint{background:#3a2e12;border:1px solid #6e5516;border-radius:10px;padding:10px;font-size:14px;margin-top:10px}.err{color:#f85149}
.chs{display:flex;flex-wrap:wrap;gap:12px}.chs div{text-align:center;font-size:13px}`;

export default function App() {
  const [view, setView] = useState<"home" | "result">("home");
  const [projects, setProjects] = useState<Project[]>(load);
  const [cur, setCur] = useState<Project | null>(null);
  const [tuning, setTuning] = useState("standard"); const [capo, setCapo] = useState(0); const [shift, setShift] = useState(0);
  const [bpm, setBpm] = useState(100); const [per, setPer] = useState(4); const [metroPlay, setMetroPlay] = useState(true); const [metroOn, setMetroOn] = useState(false);
  const [busy, setBusy] = useState(false); const [prog, setProg] = useState(0); const [err, setErr] = useState("");
  const [playing, setPlaying] = useState(false); const [active, setActive] = useState(-1);
  const cancelled = useRef(false); const ctxRef = useRef<AudioContext | null>(null); const raf = useRef(0); const t0 = useRef(0);
  const ins = INSTR[tuning] ?? INSTR.standard;

  const eff = useMemo(() => cur ? cur.notes.map(n => ({ ...n, pitch: n.pitch + shift })).sort((a, b) => a.start - b.start) : [], [cur?.id, shift]);
  const shown: K[] = useMemo(() => ins.kind === "str" ? mapToTab(eff, tuning, capo, ins.max) : ins.kind === "kal" ? mapKalimba(eff) : ins.kind === "pno" ? mapPiano(eff) : mapStylophone(eff), [eff, tuning, capo]);
  const cols = useMemo(() => columns(shown), [shown]);
  const isBad = (n: K) => ins.kind === "str" ? n.string == null : n.label == null;
  const bad = shown.filter(isBad).length;
  const frets = shown.filter(n => n.fret != null && n.fret > 0).map(n => n.fret as number);
  const avg = frets.length ? frets.reduce((a, b) => a + b, 0) / frets.length : 0;
  const offset = cols[0]?.[0].start ?? 0; const g16 = 15 / bpm;
  const q = cols.map(c => Math.round((c[0].start - offset) / g16));
  const endT = shown.length ? Math.max(...shown.map(n => n.end)) : 0;
  const d16 = cols.map((c, i) => i < cols.length - 1 ? Math.max(1, q[i + 1] - q[i]) : Math.max(1, Math.round((endT - c[0].start) / g16)));
  const ch = useMemo(() => ins.chords ? chordsAt(eff, bpm, offset) : { win: 1, list: [] as (Chord | null)[] }, [eff, bpm, offset, tuning]);
  const chName = (ci: number) => ch.list[Math.floor((cols[ci][0].start - offset) / ch.win)]?.name ?? "";
  const shapes = useMemo(() => {
    if (!ins.chords) return [];
    const seen = new Map<string, Chord>(); ch.list.forEach(c => { if (c && !seen.has(c.name)) seen.set(c.name, c); });
    return [...seen.values()].slice(0, 14).map(c => ({ c, f: chordShape(c, TUNINGS[tuning], capo, tuning !== "ukulele") }));
  }, [ch, tuning, capo]);

  useEffect(() => { document.getElementById("c" + active)?.scrollIntoView({ inline: "center", block: "nearest" }); }, [active]);
  useEffect(() => () => stop(), []);

  const persist = (all: Project[]) => { setProjects(all); save(all); };
  function open(p: Project) {
    stop(); setCur(p); setTuning(INSTR[p.tuning] ? p.tuning : "standard"); setCapo(0); setShift(0);
    const st = columns([...p.notes].sort((a, b) => a.start - b.start)).map(c => c[0].start); setBpm(p.bpm ?? estimateBpm(st)); setView("result");
  }
  function upd(patch: Partial<Project>) { if (!cur) return; const p = { ...cur, ...patch }; setCur(p); persist(projects.map(x => x.id === p.id ? p : x)); }
  async function run(f: File) {
    cancelled.current = false; setErr(""); setBusy(true); setProg(0);
    try {
      const raw = await transcribe(f, p => { if (!cancelled.current) setProg(p); });
      if (cancelled.current) return;
      const p: Project = { id: String(Date.now()), name: f.name.replace(/\.[^.]+$/, ""), date: new Date().toLocaleDateString("cs-CZ"), tuning, notes: raw };
      persist([p, ...projects]); open(p);
    } catch (e) { if (!cancelled.current) setErr("Přepis selhal: " + String(e)); } finally { setBusy(false); }
  }
  function autoShift() {
    let best = 0, bb = Infinity;
    for (let s = -24; s <= 24; s++) {
      const m = (ins.kind === "kal" ? mapKalimba : mapStylophone)(cur!.notes.map(n => ({ ...n, pitch: n.pitch + s })));
      const b = m.filter(n => n.label == null).length;
      if (b < bb || (b === bb && Math.abs(s) < Math.abs(best))) { bb = b; best = s; }
    }
    setShift(best);
  }
  function stop() { cancelAnimationFrame(raf.current); ctxRef.current?.close(); ctxRef.current = null; setPlaying(false); setMetroOn(false); setActive(-1); }
  function clicks(ctx: AudioContext, start: number, count: number) {
    for (let i = 0; i < count; i++) {
      const o = ctx.createOscillator(), g = ctx.createGain(), t = start + i * 60 / bpm; o.frequency.value = i % per === 0 ? 1600 : 1000;
      g.gain.setValueAtTime(0.3, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.05); o.connect(g); g.connect(ctx.destination); o.start(t); o.stop(t + 0.06);
    }
  }
  function toggleMetro() { if (metroOn) { stop(); return; } stop(); const ctx = new AudioContext(); ctxRef.current = ctx; clicks(ctx, ctx.currentTime + 0.1, Math.ceil(10 * bpm)); setMetroOn(true); }
  function play() {
    stop(); if (!shown.length) return;
    const ctx = new AudioContext(); ctxRef.current = ctx; const t = ctx.currentTime + 0.1; t0.current = t;
    for (const n of shown) {
      const o = ctx.createOscillator(), g = ctx.createGain(); o.type = ins.wave; o.frequency.value = 440 * Math.pow(2, (n.pitch - shift - 69) / 12);
      const s = t + n.start, e = t + Math.max(n.end, n.start + 0.12);
      g.gain.setValueAtTime(0.0001, s); g.gain.linearRampToValueAtTime(0.18, s + 0.01); g.gain.exponentialRampToValueAtTime(0.001, e);
      o.connect(g); g.connect(ctx.destination); o.start(s); o.stop(e + 0.05);
    }
    if (metroPlay) clicks(ctx, t + offset, Math.ceil((endT - offset) * bpm / 60) + 1);
    setPlaying(true);
    const tick = () => { const el = ctx.currentTime - t0.current; let a = -1;
      for (let i = 0; i < cols.length; i++) { if (cols[i][0].start <= el) a = i; else break; }
      setActive(a); if (el > endT + 0.3) stop(); else raf.current = requestAnimationFrame(tick); };
    tick();
  }
  async function exportMidi() {
    try {
      const bytes = toMidi(shown.map(n => ({ ...n, pitch: n.pitch - shift })));
      const name = (cur?.name || "music2tabs").replace(/[^\w-]+/g, "_") + ".mid";
      if (Capacitor.isNativePlatform()) {
        let bin = ""; bytes.forEach(b => { bin += String.fromCharCode(b); });
        const r = await Filesystem.writeFile({ path: name, data: btoa(bin), directory: Directory.Cache });
        await Share.share({ title: name, url: r.uri });
      } else { const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([bytes], { type: "audio/midi" })); a.download = name; a.click(); }
    } catch (e) { setErr("Export selhal: " + String(e)); }
  }
  const Sel = <select value={tuning} onChange={e => { setTuning(e.target.value); upd({ tuning: e.target.value }); }}>{Object.entries(INSTR).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select>;

  if (view === "result" && cur) {
    const t = TUNINGS[tuning] ?? []; const rows = Array.from({ length: t.length }, (_, i) => t.length - 1 - i);
    const stacks = cols.map(c => [...c].sort((a, b) => b.pitch - a.pitch)); const nst = Math.min(8, Math.max(1, ...stacks.map(s => s.length)));
    const bodyRows = ins.kind === "str" ? t.length : nst;
    const bar = cols.map((_, i) => i === 0 || Math.floor(q[i] / (per * 4)) !== Math.floor(q[i - 1] / (per * 4)));
    return <div className="wrap"><style>{css}</style>
      <button className="btn alt" style={{ marginTop: 0 }} onClick={() => { stop(); setView("home"); }}>← Zpět</button>
      <div className="card"><input className="nm" value={cur.name} onChange={e => upd({ name: e.target.value })} />
        <div className="row"><div><label className="f">Nástroj</label>{Sel}</div>
          {ins.kind === "str" && <div style={{ flex: 0.5 }}><label className="f">Capo</label><input type="number" min={0} max={12} value={capo} onChange={e => setCapo(+e.target.value)} /></div>}</div>
        <label className="f">Transpozice: {shift > 0 ? "+" : ""}{shift} půltónů</label>
        <div className="row">{[-12, -1, 1, 12].map(d => <button key={d} className="btn alt" style={{ marginTop: 0, padding: 10 }} onClick={() => setShift(shift + d)}>{d > 0 ? "+" : ""}{d}</button>)}</div>
        {(ins.kind === "kal" || ins.kind === "sty") && <button className="btn alt" onClick={autoShift}>Najít nejlepší transpozici</button>}
        <p className="muted">{shown.length} not · {shown.filter(n => n.uncertain).length} nejistých (šedě kurzívou) · {bad} nehratelných (?)</p>
        {ins.kind === "str" && (bad / Math.max(shown.length, 1) > 0.15 || avg > 12) && <div className="hint">Tabulatura vychází vysoko nebo ne všechny noty jsou hratelné. Zkuste jiný nástroj nebo posun o −12.</div>}
        {ins.kind === "kal" && <div className="hint">Čísla = stupně stupnice C dur (1=C), ' = o oktávu výš. Kalimba nemá půltóny, noty mimo stupnici jsou ?. Zkuste automatickou transpozici.</div>}
        {ins.kind === "sty" && <div className="hint">Stylophone je jednohlasý: z akordů zůstává nejvyšší nota. Čísla jsou klávesy 1–20 (klávesa 1 = C4). Rozsah jsem odhadl, ověřte si ho na svém modelu.</div>}
        {err && <p className="err">{err}</p>}</div>
      <div className="card"><div className="row"><div><label className="f">Tempo (BPM, odhad)</label><input type="number" min={40} max={220} value={bpm} onChange={e => { const v = Math.max(40, Math.min(220, +e.target.value || 100)); setBpm(v); upd({ bpm: v }); }} /></div>
        <div><label className="f">Doba v taktu</label><select value={per} onChange={e => setPer(+e.target.value)}><option value={2}>2/4</option><option value={3}>3/4</option><option value={4}>4/4</option></select></div></div>
        <div className="row"><button className="btn alt" onClick={() => { const v = Math.max(40, Math.round(bpm / 2)); setBpm(v); upd({ bpm: v }); }}>½</button><button className="btn alt" onClick={() => { const v = Math.min(220, bpm * 2); setBpm(v); upd({ bpm: v }); }}>×2</button>
          <button className={"btn " + (metroOn ? "on" : "alt")} onClick={toggleMetro}>{metroOn ? "■ Metronom" : "♩ Metronom"}</button></div>
        <label className="f"><input type="checkbox" checked={metroPlay} onChange={e => setMetroPlay(e.target.checked)} /> Metronom při přehrávání (první nota = 1. doba)</label>
        <div className="row"><button className="btn" onClick={playing ? stop : play}>{playing ? "■ Stop" : "▶ Přehrát"}</button><button className="btn alt" onClick={exportMidi}>Exportovat MIDI</button></div></div>
      <div className="tab"><div className="labels"><div className="mini">Takt</div>{ins.chords && <div className="mini">Akord</div>}
        {Array.from({ length: bodyRows }, (_, r) => <div key={r} className="cell p">{ins.kind === "str" ? NN[t[rows[r]] % 12] : ""}</div>)}<div className="mini">Délka</div></div>
        <div className="cols">{cols.map((c, ci) => {
          const w = Math.max(36, Math.min(d16[ci], 16) * 11);
          return <div id={"c" + ci} key={ci} className={"col" + (ci === active ? " on" : "") + (bar[ci] ? " bar" : "")} style={{ width: w, minWidth: w }}>
            <div className="mini">{bar[ci] ? Math.floor(q[ci] / (per * 4)) + 1 : ""}</div>
            {ins.chords && <div className="mini ch">{chName(ci) && chName(ci) !== (ci > 0 ? chName(ci - 1) : "") ? chName(ci) : ""}</div>}
            {ins.kind === "str" ? rows.map(si => { const n = c.find(x => x.string === si); return <div key={si} className="cell">{n && <span className={n.uncertain ? "u" : ""}>{n.fret ?? "?"}</span>}</div>; })
              : Array.from({ length: nst }, (_, r) => { const n = stacks[ci][r]; return <div key={r} className="cell p">{n && <span className={n.uncertain ? "u" : ""}>{n.label ?? "?"}</span>}</div>; })}
            <div className="mini">{durLabel(d16[ci])}</div></div>; })}</div></div>
      <p className="muted">Délka = odstup k další notě podle odhadnutého tempa (zaokrouhleno na šestnáctinu). Pauzy a přesná notace zatím nejsou.</p>
      {ins.chords && <div className="card"><b>Akordy</b><p className="muted">Odhad z přepsaných not po dvou dobách. U sólové melodie nemusí dávat smysl.</p>
        {shapes.length === 0 ? <p className="muted">Žádný akord nebyl rozpoznán.</p> : <div className="chs">{shapes.map(({ c, f }) => <div key={c.name}><b>{c.name}</b>{f ? <><Diagram f={f} /><div className="muted">{f.map(x => x < 0 ? "x" : x).join(" ")}</div></> : <div className="muted">bez hmatu</div>}</div>)}</div>}</div>}</div>;
  }
  return <div className="wrap"><style>{css}</style><h1>🎸 Music2Tabs</h1><p className="muted">Nahrávka → tabulatura. Vše se počítá v telefonu, nahrávka nikam neodchází.</p>
    <div className="card"><label className="f">Nástroj</label><select value={tuning} onChange={e => setTuning(e.target.value)}>{Object.entries(INSTR).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select>
      <label className="btn" style={{ opacity: busy ? 0.5 : 1 }}>Nahrát nahrávku<input type="file" accept="audio/*" hidden disabled={busy} onChange={e => { const f = e.target.files?.[0]; e.target.value = ""; if (f) run(f); }} /></label>
      {busy && <><div className="bar"><div style={{ width: Math.round(prog * 100) + "%" }} /></div><p className="muted">Přepisuji noty… {Math.round(prog * 100)} % (u delších nahrávek minuty)</p>
        <button className="btn alt" onClick={() => { cancelled.current = true; setBusy(false); }}>Zrušit</button></>}
      {err && <p className="err">{err}</p>}</div>
    <div className="card"><b>Poslední projekty</b>{projects.length === 0 && <p className="muted">Zatím žádné.</p>}
      {projects.map(p => <div key={p.id} className="proj"><div onClick={() => open(p)} style={{ flex: 1 }}>{p.name}<div className="muted">{p.date} · {p.notes.length} not · {INSTR[p.tuning]?.label}</div></div>
        <button className="btn alt" style={{ width: "auto", margin: 0, padding: "8px 12px" }} onClick={() => persist(projects.filter(x => x.id !== p.id))}>Smazat</button></div>)}</div></div>;
}
