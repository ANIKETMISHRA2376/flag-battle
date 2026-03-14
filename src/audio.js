import { Howl, Howler } from 'howler';

// ── Programmatic WAV generator (no external files needed) ──

function writeString(view, offset, str) {
  for (let i = 0; i < str.length; i++) {
    view.setUint8(offset + i, str.charCodeAt(i));
  }
}

function generateWavUrl(fn, duration, sampleRate = 44100) {
  const length = Math.floor(sampleRate * duration);
  const samples = new Float32Array(length);
  fn(samples, sampleRate);

  const bitsPerSample = 16;
  const byteRate = sampleRate * bitsPerSample / 8;
  const blockAlign = bitsPerSample / 8;
  const dataSize = length * blockAlign;
  const buf = new ArrayBuffer(44 + dataSize);
  const v = new DataView(buf);

  writeString(v, 0, 'RIFF');
  v.setUint32(4, 36 + dataSize, true);
  writeString(v, 8, 'WAVE');
  writeString(v, 12, 'fmt ');
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, sampleRate, true);
  v.setUint32(28, byteRate, true);
  v.setUint16(32, blockAlign, true);
  v.setUint16(34, bitsPerSample, true);
  writeString(v, 36, 'data');
  v.setUint32(40, dataSize, true);

  for (let i = 0; i < length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    v.setInt16(44 + i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }

  const blob = new Blob([buf], { type: 'audio/wav' });
  return URL.createObjectURL(blob);
}

// ── Sound synthesis ──

// Bounce: crisp high-freq click/pop
const bounceUrl = generateWavUrl((buf, sr) => {
  for (let i = 0; i < buf.length; i++) {
    const t = i / sr;
    const env = Math.exp(-t * 90);
    buf[i] =
      Math.sin(t * 3400 * Math.PI * 2) * env * 0.5 +
      Math.sin(t * 1600 * Math.PI * 2) * env * 0.3 +
      (Math.random() * 2 - 1) * env * 0.08;
  }
}, 0.035);

// Eliminate: descending tone swoosh
const eliminateUrl = generateWavUrl((buf, sr) => {
  for (let i = 0; i < buf.length; i++) {
    const t = i / sr;
    const env = Math.exp(-t * 7);
    const freq = 900 - t * 2400;
    buf[i] =
      Math.sin(t * freq * Math.PI * 2) * env * 0.45 +
      (Math.random() * 2 - 1) * env * 0.12;
  }
}, 0.3);

// Win: ascending major arpeggio C5→E5→G5→C6
const winUrl = generateWavUrl((buf, sr) => {
  const notes = [523.25, 659.25, 783.99, 1046.5];
  for (let i = 0; i < buf.length; i++) {
    const t = i / sr;
    let val = 0;
    for (let n = 0; n < notes.length; n++) {
      const noteT = t - n * 0.13;
      if (noteT >= 0) {
        const env = Math.exp(-noteT * 2.8) * Math.min(noteT * 60, 1);
        val += Math.sin(noteT * notes[n] * Math.PI * 2) * env * 0.28;
        val += Math.sin(noteT * notes[n] * 2 * Math.PI * 2) * env * 0.08;
      }
    }
    buf[i] = val;
  }
}, 0.9);

// ── Howl instances ──
// format: ['wav'] is REQUIRED — blob URLs have no file extension so Howler
// cannot auto-detect the codec and silently fails without it.

const bounce = new Howl({ src: [bounceUrl], format: ['wav'], volume: 0.5 });
const eliminate = new Howl({ src: [eliminateUrl], format: ['wav'], volume: 0.7 });
const win = new Howl({ src: [winUrl], format: ['wav'], volume: 1.0 });

// ── Public API ──

let lastBounceTime = 0;
const BOUNCE_THROTTLE = 80; // ms — max ~12 ticks/s for a satisfying clatter

export function playBounce() {
  const now = performance.now();
  if (now - lastBounceTime < BOUNCE_THROTTLE) return;
  lastBounceTime = now;
  bounce.play();
}

export function playEliminate() {
  eliminate.play();
}

export function playWin() {
  win.play();
}

export function toggleMute() {
  const muted = Howler._muted;
  Howler.mute(!muted);
  return !muted;
}

export function isMuted() {
  return Howler._muted;
}
