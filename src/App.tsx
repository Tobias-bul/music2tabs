import { useEffect, useMemo, useRef, useState } from "react";
import { Capacitor } from "@capacitor/core";
import { Filesystem, Directory } from "@capacitor/filesystem";
import { Share } from "@capacitor/share";
import { transcribe } from "./transcribe";
import { mapToTab, TUNINGS, type Note } from "./tabs";
import { toMidi } from "./midi";

const NN = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
const INSTR: Record<string, { label: string; max: number }> = {
  standard: { label: "Kytara – standardní (E)", max: 24 }, dropd: { label: "Kytara – Drop D", max: 24 },
  dadgad: { label: "Kytara – DADGAD", max: 24 }, ukulele: { label: "Ukulele (GCEA)", max: 15 }, bass: { label: "Basa – 4 struny", max: 24 } };
type Project = { id: string; name: string; date: string; tuning: string; notes: Note[] };
const KEY = "m2t_projects";
const load = (): Project[] => { try { return JSON.parse(localStorage.getItem(KEY) || "[]"); } catch { return []; } };
const save = (p: Project[]) => { try { localStorage.setItem(KEY, JSON.stringify(p)); } catch { /* full */ } };
function columns(notes: Note[]) {
  const cols: Note[][] = [];
  for (const n of notes) { const l = cols[cols.length - 1]; if (l && Math.abs(n.start - l[0].start) <= 0.05) l.push(n); else cols.push([n]); }
  return cols;
}
const css = `body{margin:0;background:#0d1117}.wrap{font-family:system-ui,sans-serif;color:#e6edf3;padding:16px;max-width:720px;margin:0 auto}
h1{margin:8px 0 4px;font-size:26px}.muted{color:#8b949e;font-size:14px}.card{background:#161b22;border:1px solid #30363d;border-radius:14px;padding:14px;margin:14px 0}
label.f{display:block;font-size:13px;color:#8b949e;margin:10px 0 4px}select,input[type=number],input.nm{width:100%;box-sizing:border-box;background:#0d1117;color:#e6edf3;border:1px solid #30363d;border-radius:10px;padding:10px;font-size:16px}
.btn{display:block;text-align:center;background:#2f81f7;color:#fff;border:0;border-radius:12px;padding:14px;font-size:17px;font-weight:600;margin-top:12px;width:100%;box-sizing:border-box}
.btn.alt{background:#21262d;border:1px solid #30363d}.row{display:flex;gap:8px}.row>*{flex:1}
.bar{height:10px;background:#21262d;border-radius:6px;overflow:hidden;margin:10px 0}.bar>div{height:100%;background:#2f81f7}
.proj{display:flex;align-items:center;justify-content:space-between;padding:12px 0;border-top:1px solid #21262d}.proj:first-child{border-top:0}
.tab{display:flex;overflow-x:auto;background:#0d1117;border:1px solid #30363d;border-radius:12px;padding:8px 0}
.labels{position:sticky;left:0;background:#0d1117;z-index:2;padding:0 8px;color:#8b949e;font-weight:600}.cols{display:flex}
.cell{height:30px;min-width:34px;display:flex;align-items:center;justify-content:center;background:linear-gradient(transparent 14px,#3d444d 14px,#3d444d 15px,transparent 15px)}
.cell span{background:#0d1117;padding:0 3px;font-weight:600}.u{opacity:.5;font-style:italic}.col.on{background:#1f3a6e;border-radius:6px}.bad{color:#f85149;text-align:center;font-weight:700}
.hint{background:#3a2e12;border:1px solid #6e5516;border-radius:10px;padding:10px;font-size:14px;margin-top:10px}.err{color:#f85149}`;

export default function App() {
  const [view, setView] = useState<"home" | "result">("home");
  const [projects, setProjects] = useState<Project[]>(load);
  const [cur, setCur] = useState<Project | null>(null);
  const [tuning, setTuning] = useState("standard"); const [capo, setCapo] = useState(0); const [shift, setShift] = useState(0);
  const [busy, setBusy] = useState(false); const [prog, setProg] = useState(0); const [err, setErr] = useState("");
  const [playing, setPlaying] = useState(false); const [active, setActive] = useState(-1);
  const cancelled = useRef(false); const ctxRef = useRef<AudioContext | null>(null); const raf = useRef(0); const t0 = useRef(0);

  const tab = useMemo(() => cur ? mapToTab(cur.notes.map(n => ({ ...n, pitch: n.pitch + shift })), tuning, capo, INSTR[tuning].max) : [], [cur?.id, tuning, capo, shift]);
  const cols = useMemo(() => columns(tab), [tab]);
  const bad = tab.filter(n => n.string == null).length;
  const frets = tab.filter(n => n.fret != null && n.fret > 0).map(n => n.fret as number);
  const avg = frets.length ? frets.reduce((a, b) => a + b, 0) / frets.length : 0;

  useEffect(() => { const el = document.getElementById("c" + active); el?.scrollIntoView({ inline: "center", block: "nearest" }); }, [active]);
  useEffect(() => () => stop(), []);

  function persist(all: Project[]) { setProjects(all); save(all); }
  function open(p: Project) { stop(); setCur(p); setTuning(p.tuning); setCapo(0); setShift(0); setView("result"); }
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
  function stop() { cancelAnimationFrame(raf.current); ctxRef.current?.close(); ctxRef.current = null; setPlaying(false); setActive(-1); }
  function play() {
    stop(); if (!tab.length) return;
    const ctx = new AudioContext(); ctxRef.current = ctx; const t = ctx.currentTime + 0.1; t0.current = t;
    for (const n of tab) {
      const o = ctx.createOscillator(), g = ctx.createGain(); o.type = "triangle"; o.frequency.value = 440 * Math.pow(2, (n.pitch - shift - 69) / 12);
      const s = t + n.start, e = t + Math.max(n.end, n.start + 0.12);
      g.gain.setValueAtTime(0.0001, s); g.gain.linearRampToValueAtTime(0.18, s + 0.01); g.gain.exponentialRampToValueAtTime(0.001, e);
      o.connect(g); g.connect(ctx.destination); o.start(s); o.stop(e + 0.05);
    }
    setPlaying(true); const end = Math.max(...tab.map(n => n.end));
    const tick = () => { const el = ctx.currentTime - t0.current; let a = -1;
      for (let i = 0; i < cols.length; i++) { if (cols[i][0].start <= el) a = i; else break; }
      setActive(a); if (el > end + 0.3) stop(); else raf.current = requestAnimationFrame(tick); };
    tick();
  }
  async function exportMidi() {
    try {
      const bytes = toMidi(tab.map(n => ({ ...n, pitch: n.pitch - shift })));
      const name = (cur?.name || "music2tabs").replace(/[^\w-]+/g, "_") + ".mid";
      if (Capacitor.isNativePlatform()) {
        let bin = ""; bytes.forEach(b => { bin += String.fromCharCode(b); });
        const r = await Filesystem.writeFile({ path: name, data: btoa(bin), directory: Directory.Cache });
        await Share.share({ title: name, url: r.uri });
      } else { const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([bytes], { type: "audio/midi" })); a.download = name; a.click(); }
    } catch (e) { setErr("Export selhal: " + String(e)); }
  }

  if (view === "result" && cur) {
    const t = TUNINGS[tuning]; const rows = Array.from({ length: t.length }, (_, i) => t.length - 1 - i);
    return <div className="wrap"><style>{css}</style>
      <button className="btn alt" style={{ marginTop: 0 }} onClick={() => { stop(); setView("home"); }}>← Zpět</button>
      <div className="card"><input className="nm" value={cur.name} onChange={e => upd({ name: e.target.value })} />
        <div className="row"><div><label className="f">Nástroj</label><select value={tuning} onChange={e => { setTuning(e.target.value); upd({ tuning: e.target.value }); }}>{Object.entries(INSTR).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select></div>
          <div><label className="f">Capo</label><input type="number" min={0} max={12} value={capo} onChange={e => setCapo(+e.target.value)} /></div></div>
        <label className="f">Posun výšky (oktávy)</label>
        <div className="row"><button className="btn alt" style={{ marginTop: 0 }} onClick={() => setShift(shift - 12)}>−12</button><div style={{ textAlign: "center", alignSelf: "center" }}>{shift} půltónů</div><button className="btn alt" style={{ marginTop: 0 }} onClick={() => setShift(shift + 12)}>+12</button></div>
        <div className="row"><button className="btn" onClick={playing ? stop : play}>{playing ? "■ Stop" : "▶ Přehrát"}</button><button className="btn alt" onClick={exportMidi}>Exportovat MIDI</button></div>
        <p className="muted">{tab.length} not · {tab.filter(n => n.uncertain).length} nejistých (šedě kurzívou) · {bad} nehratelných (?)</p>
        {(bad / Math.max(tab.length, 1) > 0.15 || avg > 12) && <div className="hint">Tabulatura vychází příliš vysoko nebo ne všechny noty jsou hratelné. Zkuste jiný nástroj nebo posun o −12.</div>}
        {err && <p className="err">{err}</p>}</div>
      <div className="tab"><div className="labels">{rows.map(i => <div key={i} className="cell" style={{ background: "none" }}>{NN[t[i] % 12]}</div>)}</div>
        <div className="cols">{cols.map((c, ci) => <div id={"c" + ci} key={ci} className={"col" + (ci === active ? " on" : "")}>
          {rows.map(si => { const n = c.find(x => x.string === si); return <div key={si} className="cell">{n && <span className={n.uncertain ? "u" : ""}>{n.fret}</span>}</div>; })}
          {c.some(x => x.string == null) && <div className="bad">?</div>}</div>)}</div></div>
      <p className="muted">Sloupce jdou za sebou podle času. Rytmus (délky not) zatím není zobrazen.</p></div>;
  }
  return <div className="wrap"><style>{css}</style><h1>🎸 Music2Tabs</h1><p className="muted">Nahrávka → tabulatura. Vše se počítá v telefonu, nahrávka nikam neodchází.</p>
    <div className="card"><label className="f">Nástroj</label><select value={tuning} onChange={e => setTuning(e.target.value)}>{Object.entries(INSTR).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select>
      <label className="btn" style={{ opacity: busy ? 0.5 : 1 }}>Nahrát nahrávku<input type="file" accept="audio/*" hidden disabled={busy} onChange={e => { const f = e.target.files?.[0]; e.target.value = ""; if (f) run(f); }} /></label>
      {busy && <><div className="bar"><div style={{ width: Math.round(prog * 100) + "%" }} /></div><p className="muted">Přepisuji noty… {Math.round(prog * 100)} % (u delších nahrávek minuty)</p>
        <button className="btn alt" onClick={() => { cancelled.current = true; setBusy(false); }}>Zrušit</button></>}
      {err && <p className="err">{err}</p>}</div>
    <div className="card"><b>Poslední projekty</b>{projects.length === 0 && <p className="muted">Zatím žádné.</p>}
      {projects.map(p => <div key={p.id} className="proj"><div onClick={() => open(p)} style={{ flex: 1 }}>{p.name}<div className="muted">{p.date} · {p.notes.length} not</div></div>
        <button className="btn alt" style={{ width: "auto", margin: 0, padding: "8px 12px" }} onClick={() => persist(projects.filter(x => x.id !== p.id))}>Smazat</button></div>)}</div></div>;
}
