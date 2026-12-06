import io, math, struct, wave
from fastapi.testclient import TestClient
from app.main import app
c = TestClient(app)
def test_bad_ext(): assert c.post("/api/jobs", files={"file": ("a.txt", b"x")}).status_code == 415
def test_unknown_job(): assert c.get("/api/jobs/nope").status_code == 404
def test_bad_tuning():
    assert c.post("/api/jobs", files={"file": ("a.wav", b"x")}, data={"tuning": "zzz"}).status_code == 422
def _sine(freq, sec=1.5, sr=22050):
    b = io.BytesIO(); w = wave.open(b, "wb"); w.setnchannels(1); w.setsampwidth(2); w.setframerate(sr)
    w.writeframes(b"".join(struct.pack("<h", int(12000*math.sin(2*math.pi*freq*i/sr))) for i in range(int(sr*sec))))
    w.close(); return b.getvalue()
def test_real_transcription_a4():  # needs basic-pitch model (CI)
    import time
    jid = c.post("/api/jobs", files={"file": ("a.wav", _sine(440))}).json()["id"]
    for _ in range(120):
        s = c.get(f"/api/jobs/{jid}").json()
        if s["status"] in ("done", "error"): break
        time.sleep(1)
    assert s["status"] == "done", s
    assert 69 in {n["pitch"] for n in c.get(f"/api/jobs/{jid}/result").json()["notes"]}
