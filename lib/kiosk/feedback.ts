"use client";

let ctx: AudioContext | null = null;

function audio(): AudioContext | null {
  if (typeof window === "undefined") return null;
  try {
    ctx ??= new AudioContext();
    if (ctx.state === "suspended") void ctx.resume();
    return ctx;
  } catch {
    return null;
  }
}

function tone(freq: number, start: number, duration: number, gain = 0.18) {
  const a = audio();
  if (!a) return;
  const osc = a.createOscillator();
  const g = a.createGain();
  osc.type = "sine";
  osc.frequency.value = freq;
  g.gain.setValueAtTime(0, a.currentTime + start);
  g.gain.linearRampToValueAtTime(gain, a.currentTime + start + 0.02);
  g.gain.exponentialRampToValueAtTime(0.0001, a.currentTime + start + duration);
  osc.connect(g).connect(a.destination);
  osc.start(a.currentTime + start);
  osc.stop(a.currentTime + start + duration + 0.05);
}

/** Sonido + vibración de confirmación. Los navegadores exigen un toque previo para el audio. */
export function playSuccess() {
  tone(880, 0, 0.14);
  tone(1320, 0.12, 0.22);
  navigator.vibrate?.(80);
}

export function playWarning() {
  tone(520, 0, 0.18);
  tone(520, 0.24, 0.18);
}

export function playError() {
  tone(220, 0, 0.35, 0.22);
  navigator.vibrate?.([60, 60, 60]);
}

/** Desbloquea el audio en el primer toque (política de autoplay). */
export function unlockAudio() {
  audio();
}
