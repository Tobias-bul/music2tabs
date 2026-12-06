import { BasicPitch, noteFramesToTime, addPitchBendsToNoteEvents, outputToNotesPoly } from "@spotify/basic-pitch";
import type { Note } from "./tabs";
export async function transcribe(file: File, onProgress: (p: number) => void, threshold = 0.5): Promise<Note[]> {
  const ctx = new AudioContext({ sampleRate: 22050 });
  const buf = await ctx.decodeAudioData(await file.arrayBuffer());
  const mono = new Float32Array(buf.length);
  for (let c = 0; c < buf.numberOfChannels; c++) { const d = buf.getChannelData(c); for (let i = 0; i < d.length; i++) mono[i] += d[i] / buf.numberOfChannels; }
  await ctx.close();
  const frames: number[][] = [], onsets: number[][] = [], contours: number[][] = [];
  const bp = new BasicPitch("model/model.json");
  await bp.evaluateModel(mono, (f: number[][], o: number[][], c: number[][]) => { frames.push(...f); onsets.push(...o); contours.push(...c); }, onProgress);
  const ev = noteFramesToTime(addPitchBendsToNoteEvents(contours, outputToNotesPoly(frames, onsets, 0.5, 0.3, 11)));
  return ev.map((e: any) => ({ start: e.startTimeSeconds, end: e.startTimeSeconds + e.durationSeconds, pitch: e.pitchMidi, confidence: e.amplitude, uncertain: e.amplitude < threshold }));
}
