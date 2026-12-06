import tempfile, os
import pretty_midi

def transcribe(path, threshold=0.5):
    from basic_pitch.inference import predict
    _, midi, events = predict(path)
    notes = []
    for start, end, pitch, amp, _ in events:
        notes.append({"start": round(float(start), 3), "end": round(float(end), 3),
                      "pitch": int(pitch), "confidence": round(float(amp), 3),
                      "uncertain": bool(amp < threshold)})
    return notes

def notes_to_midi(notes, out_path):
    pm = pretty_midi.PrettyMIDI(); inst = pretty_midi.Instrument(program=25)
    for n in notes:
        inst.notes.append(pretty_midi.Note(velocity=80, pitch=n["pitch"], start=n["start"], end=max(n["end"], n["start"]+0.02)))
    pm.instruments.append(inst); pm.write(out_path)
