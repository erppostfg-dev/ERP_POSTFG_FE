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

/** One chime (no-op when muted, before the first click, or when the browser has no Web Audio). */
export const playNoticeSound = (important = false): void => {
  if (!unlocked || !noticeSoundOn()) return
  const a = audio()
  if (!a) return
  const notes = important ? [880, 1175, 880] : [660, 990]
  const step = important ? 0.16 : 0.14
  const volume = important ? 0.22 : 0.12
  const start = a.currentTime + 0.02
  notes.forEach((hz, i) => {
    const osc = a.createOscillator()
    const gain = a.createGain()
    osc.type = 'sine'
    osc.frequency.value = hz
    const t = start + i * step
    gain.gain.setValueAtTime(0, t)
    gain.gain.linearRampToValueAtTime(volume, t + 0.015)
    gain.gain.exponentialRampToValueAtTime(0.0001, t + step + 0.18)
    osc.connect(gain).connect(a.destination)
    osc.start(t)
    osc.stop(t + step + 0.2)
  })
}
