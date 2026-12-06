import { useState } from "react";
import { transcribe } from "./transcribe";
import { mapToTab, type Note } from "./tabs";
import { toMidi } from "./midi";
const NAMES = ["E", "A", "D", "G", "B", "e"];
function render(notes: Note[]) {
  const out: string[] = [];
  for (let i = 0; i < notes.length; i += 12) {
    const rows = NAMES.map(n => n + "|");
    for (const n of notes.slice(i, i + 12)) { const t = n.fret == null ? "?" : String(n.fret) + (n.uncertain ? "~" : "");
      for (let s = 0; s < 6; s++) rows[s] += (n.string === s ? t : "-").padEnd(4, "-"); }
    out.push(rows.reverse().join("|\n") + "|");
  }
  return out.join("\n\n");
}
export default function App() {
  const [stage, setStage] = useState(""); const [notes, setNotes] = useState<Note[]>([]); const [err, setErr] = useState("");
  const [tuning, setTuning] = useState("standard"); const [capo, setCapo] = useState(0);
  async function run(f: File) {
    setErr(""); setNotes([]); setStage("Dekóduji a přepisuji (může trvat minuty)… 0 %");
    try {
      const raw = await transcribe(f, p => setStage(`Přepisuji… ${Math.round(p * 100)} %`));
      setStage("Mapuji na tabulaturu…");
      await new Promise(r => setTimeout(r, 30));
      setNotes(mapToTab(raw, tuning, capo)); setStage(`Hotovo: ${raw.length} not`);
    } catch (e) { setErr(String(e)); setStage(""); }
  }
  const midi = notes.length ? URL.createObjectURL(new Blob([toMidi(notes)], { type: "audio/midi" })) : "";
  return <main style={{ fontFamily: "sans-serif", padding: 16, background: "#111", color: "#eee", minHeight: "100vh" }}>
    <h1>Music2Tabs</h1>
    <p>Ladění: <select value={tuning} onChange={e => setTuning(e.target.value)}><option value="standard">Standardní E</option><option value="dropd">Drop D</option><option value="dadgad">DADGAD</option></select>
    {" "}Capo: <input type="number" min={0} max={12} value={capo} onChange={e => setCapo(+e.target.value)} style={{ width: 50 }} /></p>
    <input type="file" accept="audio/*" onChange={e => e.target.files?.[0] && run(e.target.files[0])} />
    <p>{stage}</p>{err && <p style={{ color: "#f66" }}>{err}</p>}
    {notes.length > 0 && <><p>~ = nejistá nota, ? = nehratelná</p><pre style={{ overflowX: "auto", fontSize: 13 }}>{render(notes)}</pre><a style={{ color: "#8cf" }} href={midi} download="music2tabs.mid">Stáhnout MIDI</a></>}
  </main>;
}
