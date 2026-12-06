# Music2Tabs
Backend: `cd backend && pip install -r requirements.txt && uvicorn app.main:app` (Python 3.10, Basic Pitch).
Nasazení: libovolný HTTPS hosting kontejneru (např. Render/Fly), nastavte `CORS_ORIGINS`.
APK: v GitHub repo nastavte Variable `API_URL` (HTTPS adresa backendu), spusťte workflow "Android APK", stáhněte artefakt.
## Stav
Hotovo: upload+validace, async úlohy, Basic Pitch přepis, Viterbi mapování tabů (ladění, capo, max. pražec), MIDI export, základní UI.
Chybí: editor, MusicXML/PDF/GP export, přehrávání, projekty, Demucs, rytmus, notová osnova, fixtury s polyfonií.
Nic zde nebylo zkompilováno ani proměřeno na reálném audiu.
