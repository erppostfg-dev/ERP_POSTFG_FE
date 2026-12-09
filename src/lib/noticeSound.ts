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
 * One chime of about 2 seconds (user 2026-12-09: "it says tick, too fast; make it stay ~2 seconds"): a soft bell
 * arpeggio, each note with an overtone and a long fade. Important = louder, higher, played twice (~2.6 s).
 * No-op when muted (unless forced by the Test button), before the first click, or without Web Audio.
 */
export const playNoticeSound = (important = false, force = false): void => {
  if (!unlocked || (!force && !noticeSoundOn())) return
  const a = audio()
  if (!a) return
  void a.resume().catch(() => undefined)
  const notes = important ? [988, 1319, 1568, 988, 1319, 1568] : [784, 988, 1175]
  const gap = important ? 0.22 : 0.26
  const ring = important ? 1.4 : 1.6
  const volume = important ? 0.32 : 0.24
  const start = a.currentTime + 0.03
  notes.forEach((hz, i) => {
    const t = start + i * gap + (important && i >= 3 ? 0.35 : 0)
    for (const [mult, share] of [[1, 1], [2, 0.25], [3, 0.08]] as const) {
      const osc = a.createOscillator()
      const gain = a.createGain()
      osc.type = 'sine'
      osc.frequency.value = hz * mult
      gain.gain.setValueAtTime(0, t)
      gain.gain.linearRampToValueAtTime(volume * share, t + 0.02)
      gain.gain.exponentialRampToValueAtTime(0.0001, t + ring)
      osc.connect(gain).connect(a.destination)
      osc.start(t)
      osc.stop(t + ring + 0.05)
    }
  })
}
