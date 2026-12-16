// أصوات قصيرة عبر WebAudio (دون ملفات)
let ctx: AudioContext | null = null
let on = true
/** تفعيل أو إيقاف الأصوات (من الإعدادات) */
export const setSound = (v: boolean) => { on = v }
function tone(freqs: number[], dur = 0.12, type: OscillatorType = 'sine', gap = 0.02) {
  if (!on) return
  try {
    ctx = ctx ?? new AudioContext()
    let t = ctx.currentTime
    for (const f of freqs) {
      const o = ctx.createOscillator(), g = ctx.createGain()
      o.type = type; o.frequency.value = f
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.25, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
      o.connect(g).connect(ctx.destination); o.start(t); o.stop(t + dur + 0.02)
      t += dur + gap
    }
  } catch { /* لا صوت */ }
}
export const beep = {
  ok: () => tone([880, 1320], 0.09),
  late: () => tone([660, 520], 0.13, 'triangle'),
  already: () => tone([740], 0.08),
  bad: () => tone([220, 180], 0.18, 'square'),
}
