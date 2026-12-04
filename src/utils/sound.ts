/**
 * Procedural sound effects.
 *
 * Every effect is synthesised in JavaScript at startup into 16-bit mono PCM,
 * wrapped in a WAV header, base64-encoded in memory and handed to expo-audio
 * as a `data:audio/wav;base64,...` URI. The app ships no audio files at all.
 *
 * expo-audio is the official successor of expo-av (which was removed from
 * Expo after SDK 54); it accepts data URIs on iOS and Android.
 */
import { AudioPlayer, createAudioPlayer, setAudioModeAsync } from 'expo-audio';

export type SoundName =
  | 'step'
  | 'bump'
  | 'undo'
  | 'tap'
  | 'plate'
  | 'door'
  | 'laser'
  | 'explosion'
  | 'rewind'
  | 'death'
  | 'win';

type Wave = 'sine' | 'square' | 'saw' | 'triangle' | 'noise';

/** One oscillator voice of a sound effect. */
export interface Voice {
  wave: Wave;
  /** Start frequency in Hz (ignored for noise). */
  from: number;
  /** End frequency in Hz; the pitch glides exponentially from `from`. */
  to?: number;
  /** Start offset in seconds. */
  at?: number;
  /** Duration in seconds. */
  length: number;
  /** Peak amplitude (0..1). */
  volume: number;
  /** Attack time in seconds. */
  attack?: number;
  /** 'exp' gives a punchy cubic release, 'linear' a plain fade out. */
  curve?: 'linear' | 'exp';
  /** Amplitude tremolo rate in Hz. */
  tremolo?: number;
  /** One-pole low-pass coefficient (0..1, smaller = darker). */
  lowpass?: number;
}

export const SAMPLE_RATE = 22050;

const SOUND_DEFS: Record<SoundName, Voice[]> = {
  step: [{ wave: 'triangle', from: 430, to: 650, length: 0.06, volume: 0.38, curve: 'exp' }],
  bump: [{ wave: 'triangle', from: 160, to: 80, length: 0.09, volume: 0.45, curve: 'exp' }],
  undo: [{ wave: 'sine', from: 780, to: 390, length: 0.09, volume: 0.32, curve: 'exp' }],
  tap: [{ wave: 'sine', from: 1150, length: 0.035, volume: 0.22, curve: 'exp' }],
  plate: [
    { wave: 'square', from: 1500, length: 0.018, volume: 0.14 },
    { wave: 'sine', from: 880, to: 1320, at: 0.012, length: 0.08, volume: 0.32, curve: 'exp' },
  ],
  door: [
    { wave: 'square', from: 220, length: 0.07, volume: 0.11 },
    { wave: 'square', from: 330, at: 0.07, length: 0.1, volume: 0.11, curve: 'exp' },
    { wave: 'sine', from: 660, at: 0.07, length: 0.14, volume: 0.2, curve: 'exp' },
  ],
  laser: [
    { wave: 'saw', from: 2400, to: 320, length: 0.22, volume: 0.24, curve: 'exp' },
    { wave: 'square', from: 1200, to: 160, length: 0.22, volume: 0.1, curve: 'exp' },
  ],
  explosion: [
    { wave: 'noise', from: 1, length: 0.8, volume: 0.95, curve: 'exp', lowpass: 0.16 },
    { wave: 'sine', from: 120, to: 36, length: 0.65, volume: 0.8, curve: 'exp' },
    { wave: 'noise', from: 1, length: 0.12, volume: 0.4, curve: 'exp', lowpass: 0.85 },
  ],
  rewind: [
    { wave: 'saw', from: 1500, to: 140, length: 0.5, volume: 0.17, tremolo: 28 },
    { wave: 'sine', from: 1200, to: 120, length: 0.5, volume: 0.12, tremolo: 14 },
    { wave: 'sine', from: 220, to: 880, at: 0.44, length: 0.2, volume: 0.26, curve: 'exp' },
  ],
  death: [
    { wave: 'saw', from: 540, to: 70, length: 0.6, volume: 0.24, tremolo: 9, curve: 'exp' },
    { wave: 'noise', from: 1, length: 0.25, volume: 0.25, curve: 'exp', lowpass: 0.3 },
  ],
  win: [
    { wave: 'triangle', from: 523.25, length: 0.14, volume: 0.32 },
    { wave: 'triangle', from: 659.25, at: 0.1, length: 0.14, volume: 0.32 },
    { wave: 'triangle', from: 783.99, at: 0.2, length: 0.14, volume: 0.32 },
    { wave: 'triangle', from: 1046.5, at: 0.3, length: 0.5, volume: 0.34, curve: 'exp' },
    { wave: 'sine', from: 2093, at: 0.3, length: 0.5, volume: 0.1, curve: 'exp' },
  ],
};

/** Number of players per sound, so rapid repeats can overlap. */
const POOL_SIZE: Partial<Record<SoundName, number>> = {
  step: 3,
  bump: 2,
  plate: 2,
  laser: 2,
  tap: 2,
};

// ---------------------------------------------------------------------------
// Synthesis and WAV encoding (pure functions, no native dependencies)
// ---------------------------------------------------------------------------

/** Mixes the voices into a mono float buffer in the range [-1, 1]. */
export function synthesize(voices: readonly Voice[]): Float32Array {
  const end = Math.max(...voices.map((voice) => (voice.at ?? 0) + voice.length));
  const total = Math.ceil(end * SAMPLE_RATE) + 32;
  const out = new Float32Array(total);
  let seed = 22222;
  const noise = () => {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    return seed / 0x3fffffff - 1;
  };

  for (const voice of voices) {
    const start = Math.floor((voice.at ?? 0) * SAMPLE_RATE);
    const length = Math.max(1, Math.floor(voice.length * SAMPLE_RATE));
    const attack = Math.max(1, Math.floor((voice.attack ?? 0.004) * SAMPLE_RATE));
    const to = voice.to ?? voice.from;
    let phase = 0;
    let filtered = 0;
    for (let i = 0; i < length; i++) {
      const progress = i / length;
      const freq = voice.from * Math.pow(to / voice.from, progress);
      phase += freq / SAMPLE_RATE;
      phase -= Math.floor(phase);
      let sample: number;
      switch (voice.wave) {
        case 'sine':
          sample = Math.sin(phase * 2 * Math.PI);
          break;
        case 'square':
          sample = phase < 0.5 ? 1 : -1;
          break;
        case 'saw':
          sample = 2 * phase - 1;
          break;
        case 'triangle':
          sample = 1 - 4 * Math.abs(phase - 0.5);
          break;
        default:
          sample = noise();
      }
      if (voice.lowpass !== undefined) {
        filtered += (sample - filtered) * voice.lowpass;
        sample = filtered;
      }
      const release = voice.curve === 'exp' ? Math.pow(1 - progress, 3) : 1 - progress;
      const envelope = (i < attack ? i / attack : 1) * release;
      const tremolo = voice.tremolo
        ? 0.6 + 0.4 * Math.sin((2 * Math.PI * voice.tremolo * i) / SAMPLE_RATE)
        : 1;
      out[start + i] += sample * envelope * tremolo * voice.volume;
    }
  }

  // Gentle soft clipping keeps loud mixes (explosion) from distorting harshly.
  for (let i = 0; i < out.length; i++) out[i] = Math.tanh(out[i] * 1.1);
  return out;
}

function writeAscii(view: DataView, offset: number, text: string): void {
  for (let i = 0; i < text.length; i++) view.setUint8(offset + i, text.charCodeAt(i));
}

/** Encodes float samples as a 16-bit PCM mono WAV file. */
export function encodeWav(samples: Float32Array, sampleRate = SAMPLE_RATE): Uint8Array {
  const dataBytes = samples.length * 2;
  const bytes = new Uint8Array(44 + dataBytes);
  const view = new DataView(bytes.buffer);
  writeAscii(view, 0, 'RIFF');
  view.setUint32(4, 36 + dataBytes, true);
  writeAscii(view, 8, 'WAVE');
  writeAscii(view, 12, 'fmt ');
  view.setUint32(16, 16, true); // fmt chunk size
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true); // byte rate
  view.setUint16(32, 2, true); // block align
  view.setUint16(34, 16, true); // bits per sample
  writeAscii(view, 36, 'data');
  view.setUint32(40, dataBytes, true);
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(44 + i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  return bytes;
}

const BASE64_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

/** Dependency-free base64 encoder (works on Hermes without Buffer/btoa). */
export function bytesToBase64(bytes: Uint8Array): string {
  const chunks: string[] = [];
  let i = 0;
  for (; i + 2 < bytes.length; i += 3) {
    const n = (bytes[i] << 16) | (bytes[i + 1] << 8) | bytes[i + 2];
    chunks.push(
      BASE64_ALPHABET[(n >> 18) & 63] +
        BASE64_ALPHABET[(n >> 12) & 63] +
        BASE64_ALPHABET[(n >> 6) & 63] +
        BASE64_ALPHABET[n & 63],
    );
  }
  const rest = bytes.length - i;
  if (rest === 1) {
    const n = bytes[i] << 16;
    chunks.push(BASE64_ALPHABET[(n >> 18) & 63] + BASE64_ALPHABET[(n >> 12) & 63] + '==');
  } else if (rest === 2) {
    const n = (bytes[i] << 16) | (bytes[i + 1] << 8);
    chunks.push(
      BASE64_ALPHABET[(n >> 18) & 63] + BASE64_ALPHABET[(n >> 12) & 63] + BASE64_ALPHABET[(n >> 6) & 63] + '=',
    );
  }
  return chunks.join('');
}

/** The helper the whole audio system is built on: voices in, WAV data URI out. */
export function createWavDataUri(voices: readonly Voice[]): string {
  return `data:audio/wav;base64,${bytesToBase64(encodeWav(synthesize(voices)))}`;
}

// ---------------------------------------------------------------------------
// Playback
// ---------------------------------------------------------------------------

interface Pool {
  players: AudioPlayer[];
  next: number;
}

const pools: Partial<Record<SoundName, Pool>> = {};
let enabled = true;
let initialised = false;

/** Generates every effect and creates the players. Safe to call repeatedly. */
export async function initSounds(): Promise<void> {
  if (initialised) return;
  initialised = true;
  try {
    // Game effects behave like the system "ambient" category: they respect the
    // silent switch and mix with music from other apps.
    await setAudioModeAsync({ playsInSilentMode: false, interruptionMode: 'mixWithOthers' });
  } catch {
    // Audio mode is best effort; playback still works with the defaults.
  }
  (Object.keys(SOUND_DEFS) as SoundName[]).forEach((name) => {
    try {
      const uri = createWavDataUri(SOUND_DEFS[name]);
      const players: AudioPlayer[] = [];
      for (let i = 0; i < (POOL_SIZE[name] ?? 1); i++) {
        players.push(createAudioPlayer({ uri }));
      }
      pools[name] = { players, next: 0 };
    } catch {
      // A missing sound must never break the game.
    }
  });
}

export function setSoundEnabled(value: boolean): void {
  enabled = value;
}

export function playSound(name: SoundName): void {
  if (!enabled) return;
  const pool = pools[name];
  if (!pool || pool.players.length === 0) return;
  const player = pool.players[pool.next];
  pool.next = (pool.next + 1) % pool.players.length;
  try {
    if (player.playing || player.currentTime > 0) {
      player
        .seekTo(0)
        .then(() => player.play())
        .catch(() => undefined);
    } else {
      player.play();
    }
  } catch {
    // Ignore playback errors (e.g. audio session interrupted).
  }
}
