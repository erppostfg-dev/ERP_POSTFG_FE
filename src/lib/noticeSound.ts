import { NOTICE_SOUND_KEY } from '../constants/notices'

/*
 * The notice chime (2026-12-09, user: "when someone gets a notice they get the sound"). Made in the browser (Web Audio,
 * no sound file to download). Browsers allow sound only after the person has clicked / typed on the page once since it
 * opened: until then play() does nothing (the bell still turns red). Normal = two soft notes; important = three
 * higher, louder notes. ON unless the person muted it in the bell (per browser).
 */

let ctx: AudioContext | null = null
let unlocked = false

const audio = (): AudioContext | null => {
  if (ctx) return ctx
  const C = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
  if (!C) return null
  try { ctx = new C() } catch { ctx = null }
  return ctx
}

/** Called once at start-up: the first click / key on the page wakes the sound up (browser rule). */
export const armNoticeSound = (): void => {
  const wake = () => {
    unlocked = true
    void audio()?.resume().catch(() => undefined)
    window.removeEventListener('pointerdown', wake)
    window.removeEventListener('keydown', wake)
  }
  window.addEventListener('pointerdown', wake)
  window.addEventListener('keydown', wake)
}

export const noticeSoundOn = (): boolean => {
  try { return localStorage.getItem(NOTICE_SOUND_KEY) !== 'off' } catch { return true }
}

export const setNoticeSoundOn = (on: boolean): void => {
  try { localStorage.setItem(NOTICE_SOUND_KEY, on ? 'on' : 'off') } catch { /* kept for this visit only */ }
}

/**
 * The common notification "ding" (user 2026-12-09: "use the universal one"): one bright bell strike (a struck bar:
 * quick attack, metallic overtones, ~2 s ring-out). Important = the classic two-tone "ding-dong", a little louder.
 * No-op when muted (unless forced by the Test button), before the first click, or without Web Audio.
 */
export const playNoticeSound = (important = false, force = false): void => {
  if (!unlocked || (!force && !noticeSoundOn())) return
  const a = audio()
  if (!a) return
  void a.resume().catch(() => undefined)
  const strikes: [number, number][] = important ? [[1319, 0], [1047, 0.45]] : [[1319, 0]]
  const volume = important ? 0.34 : 0.28
  const start = a.currentTime + 0.03
  for (const [hz, at] of strikes) {
    const t = start + at
    // a struck bell: the note + its (inharmonic) partials, the high ones fade first
    for (const [mult, share, ring] of [[1, 1, 2.0], [2.76, 0.32, 0.9], [5.4, 0.12, 0.45], [8.93, 0.05, 0.25]] as const) {
      const osc = a.createOscillator()
      const gain = a.createGain()
      osc.type = 'sine'
      osc.frequency.value = hz * mult
      gain.gain.setValueAtTime(0, t)
      gain.gain.linearRampToValueAtTime(volume * share, t + 0.004)
      gain.gain.exponentialRampToValueAtTime(0.0001, t + ring)
      osc.connect(gain).connect(a.destination)
      osc.start(t)
      osc.stop(t + ring + 0.05)
    }
  }
}
