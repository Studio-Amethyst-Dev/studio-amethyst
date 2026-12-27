import type { SoundId } from "./studioSettings";

export const CUSTOM_SOUND_KEY = "t3code:studio-sound:v1";
/** localStorage holds a few megabytes in all. */
export const MAX_SOUND_BYTES = 1_500_000;

interface Note {
  readonly frequency: number;
  readonly delay: number;
  readonly length: number;
  readonly peak: number;
  readonly type: OscillatorType;
}

const note = (
  frequency: number,
  delay: number,
  length: number,
  peak = 0.12,
  type: OscillatorType = "sine",
): Note => ({ frequency, delay, length, peak, type });

const NOTES: Record<Exclude<SoundId, "custom">, ReadonlyArray<Note>> = {
  beep: [note(880, 0, 0.14, 0.1, "square"), note(1318.51, 0.16, 0.22, 0.08, "square")],
  alert: [note(196, 0, 0.5, 0.14, "triangle"), note(146.83, 0.28, 0.9, 0.14, "triangle")],
  discreet: [note(659.25, 0, 0.3, 0.05)],
  // C5 then G5.
  chime: [note(523.25, 0, 1.1), note(783.99, 0.18, 1.1)],
  crystal: [note(1567.98, 0, 0.35), note(2093, 0.09, 0.45, 0.09)],
  chord: [note(130.81, 0, 1.8), note(196, 0, 1.8, 0.09), note(329.63, 0, 1.8, 0.06)],
  // A struck bowl: a fundamental and two partials that are not its harmonics.
  bell: [note(440, 0, 2.4), note(1188, 0, 1.4, 0.04), note(2376, 0, 0.7, 0.02, "triangle")],
};

const outputs = new WeakMap<AudioContext, AudioNode>();

/** Where every notification sound goes: twice as loud, with peaks held below clipping. */
export function notificationOutput(context: AudioContext): AudioNode {
  let output = outputs.get(context);
  if (!output) {
    const gain = context.createGain();
    gain.gain.value = 2;
    const limiter = context.createDynamicsCompressor();
    limiter.threshold.value = -3;
    limiter.knee.value = 3;
    limiter.ratio.value = 12;
    limiter.attack.value = 0.003;
    limiter.release.value = 0.25;
    gain.connect(limiter).connect(context.destination);
    outputs.set(context, gain);
    output = gain;
  }
  return output;
}

/** The seconds the sound lasts, so two finishing together ring once. */
export function playStudioNotes(
  context: AudioContext,
  sound: Exclude<SoundId, "custom">,
  volume: number,
): number {
  let longest = 0;
  for (const { frequency, delay, length, peak, type } of NOTES[sound]) {
    const start = context.currentTime + delay;
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.type = type;
    oscillator.frequency.value = frequency;
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0001, peak * volume), start + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + length);
    oscillator.connect(gain).connect(notificationOutput(context));
    oscillator.start(start);
    oscillator.stop(start + length + 0.05);
    longest = Math.max(longest, delay + length);
  }
  return longest;
}

/** Plays the file the user picked; false when there is none to play. */
export function playCustomSound(
  volume: number,
  key = CUSTOM_SOUND_KEY,
  context?: AudioContext,
): boolean {
  let source: string | null = null;
  try {
    source = window.localStorage.getItem(key);
  } catch {
    return false;
  }
  if (source === null) return false;
  const audio = new Audio(source);
  audio.volume = volume;
  // Without a running context the file still plays, only not amplified.
  if (context) context.createMediaElementSource(audio).connect(notificationOutput(context));
  void audio.play().catch(() => undefined);
  return true;
}

/** Null when the file could not be kept. */
export async function saveCustomSound(file: File, key = CUSTOM_SOUND_KEY): Promise<string | null> {
  if (file.size > MAX_SOUND_BYTES || !/\.(mp3|wav|ogg)$/i.test(file.name)) return null;
  const data = await new Promise<string | null>((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === "string" ? reader.result : null);
    reader.onerror = () => resolve(null);
    reader.readAsDataURL(file);
  });
  if (data === null) return null;
  try {
    window.localStorage.setItem(key, data);
  } catch {
    return null;
  }
  return file.name;
}
