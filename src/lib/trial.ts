import { useEffect, useState } from 'react'

/*
 * التجربة «الحل الوسط» (قرار صاحب المشروع، 6 ديسمبر 2026):
 * - أول FULL_DAYS أيام: كل شيء مفتوح.
 * - بعدها وحتى نهاية TRIAL_TOTAL يوماً: وضع محدود (علامة «نسخة تجريبية» على الوثائق
 *   المطبوعة وملفات PDF، وقفل بعض الميزات). إدخال البيانات والنسخة الاحتياطية متاحان دائماً.
 * - بعد TRIAL_TOTAL يوماً: القفل المعتاد.
 * من بدأت تجربته قبل HYBRID_FROM يحتفظ بأيامه الكاملة القديمة.
 */
export const FULL_DAYS = 5
export const TRIAL_TOTAL = 30
const HYBRID_FROM = new Date('2026-12-06T00:00:00').getTime()
const DAY = 86400000

export interface TrialPlan { total: number; fullDays: number; used: number; left: number; fullLeft: number; limited: boolean }

/** start و now بالميلي ثانية؛ legacyFullDays: مدة التجربة الكاملة القديمة لهذا التطبيق */
export function trialPlan(start: number, now: number, legacyFullDays: number): TrialPlan {
  const fullDays = start < HYBRID_FROM ? Math.max(legacyFullDays, FULL_DAYS) : FULL_DAYS
  const total = Math.max(TRIAL_TOTAL, fullDays)
  const used = Math.max(0, Math.floor((now - start) / DAY))
  const left = Math.max(0, Math.ceil((start + total * DAY - now) / DAY))
  const fullLeft = Math.max(0, Math.ceil((start + fullDays * DAY - now) / DAY))
  return { total, fullDays, used, left, fullLeft, limited: left > 0 && fullLeft <= 0 }
}

/* ---------- الحالة الحالية (تُحدَّث عند كل حساب لحالة الترخيص) ---------- */
let limitedNow = false
let leftNow = 0
export const isLimited = () => limitedNow
export function setLimited(v: boolean, daysLeft = 0) {
  if (v === limitedNow && daysLeft === leftNow) return
  limitedNow = v
  leftNow = daysLeft
  try { window.dispatchEvent(new Event('trial-mode')) } catch { /* */ }
}
export function useTrialMode() {
  const [v, setV] = useState({ limited: limitedNow, left: leftNow })
  useEffect(() => {
    const h = () => setV({ limited: limitedNow, left: leftNow })
    h()
    window.addEventListener('trial-mode', h)
    return () => window.removeEventListener('trial-mode', h)
  }, [])
  return v
}
export const useLimited = () => useTrialMode().limited

/* ---------- علامة «نسخة تجريبية» ---------- */
export const MARK_TEXT = 'نسخة تجريبية'

/** يرسم العلامة على صورة الصفحة قبل وضعها في PDF (لا يفعل شيئاً إن لم يكن الوضع محدوداً) */
export function stampCanvas<T extends HTMLCanvasElement>(c: T): T {
  if (!limitedNow) return c
  const g = c.getContext('2d')
  if (!g) return c
  const w = c.width, h = c.height
  const fs = Math.max(18, Math.round(Math.min(w, 1800) / 9))
  g.save()
  g.fillStyle = 'rgba(185, 28, 28, 0.14)'
  g.font = `700 ${fs}px Amiri, 'Noto Sans Arabic', Arial, sans-serif`
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  g.direction = 'rtl'
  const step = fs * 4.2
  for (let y = step / 2; y < h + step; y += step) {
    g.save()
    g.translate(w / 2, y)
    g.rotate(-Math.PI / 7)
    g.fillText(MARK_TEXT, 0, 0)
    g.restore()
  }
  g.restore()
  return c
}

/** CSS يضع العلامة على كل صفحة مطبوعة (طباعة HTML مباشرة) */
export function markCss() {
  if (!limitedNow) return ''
  return `@media print{body::after{content:'${MARK_TEXT}';position:fixed;top:50%;left:50%;transform:translate(-50%,-50%) rotate(-28deg);font:700 15vw/1 Amiri,'Noto Sans Arabic',Arial,sans-serif;color:rgba(185,28,28,.15);white-space:nowrap;pointer-events:none;z-index:2147483647;-webkit-print-color-adjust:exact;print-color-adjust:exact}}`
}

/** يضيف CSS العلامة إلى وثيقة HTML كاملة */
export function markHtml(html: string) {
  const css = markCss()
  if (!css) return html
  const tag = `<style>${css}</style>`
  return /<\/head>/i.test(html) ? html.replace(/<\/head>/i, `${tag}</head>`) : tag + html
}

/** يضيف العلامة إلى وثيقة (iframe أو الصفحة نفسها) قبل الطباعة */
export function markDocument(doc: Document | null | undefined) {
  const css = markCss()
  if (!css || !doc) return
  const s = doc.createElement('style')
  s.setAttribute('data-trial-mark', '')
  s.textContent = css
  ;(doc.head || doc.body || doc.documentElement).appendChild(s)
}
export function unmarkDocument(doc: Document | null | undefined) {
  doc?.querySelectorAll('style[data-trial-mark]').forEach((s) => s.remove())
}

/** رسالة قصيرة حين تُطلب ميزة مقفلة في الوضع المحدود */
export const LOCKED_MSG = 'هذه الميزة متاحة في النسخة المفعّلة. فعّل الترخيص لاستعمالها.'
