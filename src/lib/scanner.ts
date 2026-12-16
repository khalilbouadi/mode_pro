import { useEffect, useRef } from 'react'

/**
 * قارئ الباركود عبر USB أو لاسلكي (مثل Deli S226W) يعمل كلوحة مفاتيح: يكتب الرمز بسرعة ثم يضغط Enter.
 * نقرأ e.code (الزر الفعلي) بدل e.key حتى يعمل القارئ مهما كانت لغة لوحة المفاتيح
 * (العربية أو الفرنسية AZERTY التي تحوّل الأرقام إلى &é"'(...). منقول من CommercePro.
 */
function charOf(e: KeyboardEvent): string {
  const c = e.code
  if (/^Digit\d$/.test(c)) return c.slice(5)
  if (/^Numpad\d$/.test(c)) return c.slice(6)
  if (/^Key[A-Z]$/.test(c)) return c.slice(3)
  if (c === 'Minus' || c === 'NumpadSubtract') return '-'
  if (c === 'Period' || c === 'NumpadDecimal') return '.'
  if (c === 'Slash' || c === 'NumpadDivide') return '/'
  if (c === 'NumpadMultiply') return '*'
  if (e.key && e.key.length === 1) return e.key
  return ''
}

/** يلتقط ما يكتبه القارئ في أي مكان من الشاشة (ما دام المؤشر ليس في خانة كتابة) */
export function useScanner(onCode: (code: string) => void, enabled = true) {
  const buf = useRef('')
  const last = useRef(0)
  const cb = useRef(onCode)
  cb.current = onCode
  useEffect(() => {
    if (!enabled) return
    const h = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT') && !t.dataset.scan) return
      const now = Date.now()
      if (now - last.current > 600) buf.current = ''
      last.current = now
      if (e.key === 'Enter' || e.code === 'Enter' || e.code === 'NumpadEnter' || e.key === 'Tab') {
        const code = buf.current.trim()
        buf.current = ''
        if (code.length >= 3) { e.preventDefault(); cb.current(code) }
        return
      }
      if (e.ctrlKey || e.altKey || e.metaKey) return
      const ch = charOf(e)
      if (ch) { buf.current += ch; if (t?.dataset.scan) e.preventDefault() }
    }
    window.addEventListener('keydown', h, true)
    return () => window.removeEventListener('keydown', h, true)
  }, [enabled])
}

const AZERTY: Record<string, string> = { '&': '1', 'é': '2', '"': '3', "'": '4', '(': '5', '-': '6', 'è': '7', '_': '8', 'ç': '9', 'à': '0' }
const INDIC = '٠١٢٣٤٥٦٧٨٩'
const PERSIAN = '۰۱۲۳۴۵۶۷۸۹'

/**
 * رمز كتبه القارئ داخل خانة كتابة: لوحة AZERTY تحوّل أرقامه إلى &é"'(… واللوحة العربية إلى ٠١٢…
 * نعيده أرقاماً إن كان كله من هذه الحروف (لا نمسّ النصوص العادية).
 */
export function normCode(raw: string): string {
  const s = raw.trim().replace(/\s+/g, '')
  if (!s) return s
  const mapped = Array.from(s, ch => AZERTY[ch] ?? (INDIC.includes(ch) ? String(INDIC.indexOf(ch)) : PERSIAN.includes(ch) ? String(PERSIAN.indexOf(ch)) : ch)).join('')
  const m = mapped.match(/^(\d{1,3}[*xX×])?(\d+)$/)
  return m && mapped !== s ? mapped : s
}
