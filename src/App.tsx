import { useState } from "react";
const API = (import.meta.env.VITE_API_URL as string) || "http://localhost:8000";
type Note = { start: number; pitch: number; string: number | null; fret: number | null; uncertain: boolean };
const STAGES: Record<string, string> = { queued: "Ve frontě", transcription: "Přepis not", tab_mapping: "Mapování na tabulaturu", done: "Hotovo" };
function render(notes: Note[]) {
  const rows = Array.from({ length: 6 }, () => "");
  for (const n of notes) { const t = n.fret === null ? "?" : String(n.fret) + (n.uncertain ? "~" : "");
    for (let s = 0; s < 6; s++) rows[s] += (n.string === s ? t : "-").padEnd(4, "-"); }
  return rows.reverse().join("\n"); // high e on top
}
export default function App() {
  const [stage, setStage] = useState(""); const [tab, setTab] = useState(""); const [jid, setJid] = useState(""); const [err, setErr] = useState("");
  async function upload(f: File) {
    setErr(""); setTab(""); const fd = new FormData(); fd.append("file", f);
    const r = await fetch(`${API}/api/jobs`, { method: "POST", body: fd });
    if (!r.ok) { setErr((await r.json()).detail ?? "Chyba"); return; }
    const { id } = await r.json(); setJid(id);
    for (;;) { const s = await (await fetch(`${API}/api/jobs/${id}`)).json(); setStage(STAGES[s.stage] ?? s.stage);
      if (s.status === "error") { setErr(s.error); return; }
      if (s.status === "done") break; await new Promise(r => setTimeout(r, 1500)); }
    setTab(render((await (await fetch(`${API}/api/jobs/${id}/result`)).json()).notes));
  }
  return <main style={{ fontFamily: "sans-serif", padding: 16, background: "#111", color: "#eee", minHeight: "100vh" }}>
    <h1>Music2Tabs</h1>
    <input type="file" accept="audio/*" onChange={e => e.target.files?.[0] && upload(e.target.files[0])} />
    <p>{stage}</p>{err && <p style={{ color: "#f66" }}>{err}</p>}
    {tab && <><pre style={{ overflowX: "auto" }}>{tab}</pre><a style={{ color: "#8cf" }} href={`${API}/api/jobs/${jid}/midi`}>Stáhnout MIDI</a></>}
  </main>;
}
