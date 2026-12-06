import os, shutil, tempfile, uuid, threading
from concurrent.futures import ThreadPoolExecutor
from fastapi import FastAPI, UploadFile, File, HTTPException, Form
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from .tabs import map_to_tab, TUNINGS
from . import transcribe as T

MAX_BYTES = int(os.getenv("MAX_UPLOAD_MB", "50")) * 1024 * 1024
EXT = {".wav", ".mp3", ".flac", ".ogg", ".m4a"}
app = FastAPI(title="Music2Tabs")
app.add_middleware(CORSMiddleware, allow_origins=os.getenv("CORS_ORIGINS", "*").split(","),
                   allow_methods=["*"], allow_headers=["*"])
pool = ThreadPoolExecutor(max_workers=1)
JOBS, LOCK = {}, threading.Lock()

def _run(job_id, path, tuning, capo, max_fret):
    def st(**k):
        with LOCK: JOBS[job_id].update(k)
    try:
        st(status="processing", stage="transcription")
        notes = T.transcribe(path)
        st(stage="tab_mapping")
        tab = map_to_tab(notes, tuning, capo, max_fret)
        st(status="done", stage="done", result={"notes": tab, "tuning": tuning, "capo": capo})
    except Exception as e:
        st(status="error", error=str(e))
    finally:
        shutil.rmtree(os.path.dirname(path), ignore_errors=True)  # audio is never kept

@app.get("/api/health")
def health(): return {"ok": True}

@app.post("/api/jobs", status_code=202)
async def create(file: UploadFile = File(...), tuning: str = Form("standard"),
                 capo: int = Form(0), max_fret: int = Form(24)):
    ext = os.path.splitext(file.filename or "")[1].lower()
    if ext not in EXT: raise HTTPException(415, f"Nepodporovaný formát: {ext}")
    if tuning not in TUNINGS: raise HTTPException(422, "Neznámé ladění")
    if not (0 <= capo <= 12 and 12 <= max_fret <= 30): raise HTTPException(422, "Neplatné parametry")
    d = tempfile.mkdtemp(prefix="m2t_"); path = os.path.join(d, "in" + ext); size = 0
    with open(path, "wb") as f:
        while chunk := await file.read(1 << 20):
            size += len(chunk)
            if size > MAX_BYTES:
                shutil.rmtree(d, ignore_errors=True); raise HTTPException(413, "Soubor je příliš velký")
            f.write(chunk)
    jid = uuid.uuid4().hex
    with LOCK: JOBS[jid] = {"status": "queued", "stage": "queued"}
    pool.submit(_run, jid, path, tuning, capo, max_fret)
    return {"id": jid}

@app.get("/api/jobs/{jid}")
def status(jid: str):
    j = JOBS.get(jid)
    if not j: raise HTTPException(404, "Úloha neexistuje")
    return {k: v for k, v in j.items() if k != "result"}

@app.get("/api/jobs/{jid}/result")
def result(jid: str):
    j = JOBS.get(jid)
    if not j: raise HTTPException(404, "Úloha neexistuje")
    if j["status"] != "done": raise HTTPException(409, "Zpracování neskončilo")
    return j["result"]

@app.get("/api/jobs/{jid}/midi")
def midi(jid: str):
    j = JOBS.get(jid)
    if not j or j["status"] != "done": raise HTTPException(409, "Výsledek není k dispozici")
    p = os.path.join(tempfile.gettempdir(), f"{jid}.mid")
    T.notes_to_midi(j["result"]["notes"], p)
    return FileResponse(p, media_type="audio/midi", filename="music2tabs.mid")
