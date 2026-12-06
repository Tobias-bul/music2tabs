import type { Note } from "./tabs";
const vlq = (n: number) => { const b = [n & 127]; while ((n >>= 7) > 0) b.unshift((n & 127) | 128); return b; };
export function toMidi(notes: Note[]): Uint8Array {
  const ev: { t: number; o: number; b: number[] }[] = [];
  for (const n of notes) {
    ev.push({ t: Math.round(n.start * 960), o: 1, b: [0x90, n.pitch, 80] });
    ev.push({ t: Math.round(Math.max(n.end, n.start + 0.02) * 960), o: 0, b: [0x80, n.pitch, 0] });
  }
  ev.sort((a, b) => a.t - b.t || a.o - b.o);
  const tr: number[] = [0, 0xff, 0x51, 3, 0x07, 0xa1, 0x20, 0, 0xc0, 25];
  let last = 0;
  for (const e of ev) { tr.push(...vlq(e.t - last), ...e.b); last = e.t; }
  tr.push(0, 0xff, 0x2f, 0);
  const L = tr.length;
  return new Uint8Array([0x4d, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, 0, 0, 1, 0x01, 0xe0, 0x4d, 0x54, 0x72, 0x6b, (L >>> 24) & 255, (L >>> 16) & 255, (L >>> 8) & 255, L & 255, ...tr]);
}
