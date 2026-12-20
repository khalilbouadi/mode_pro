import { useState, type ReactNode, type RefObject } from 'react'

/** توحيد النص العربي للبحث: دون تشكيل، أ/إ/آ ← ا، ة ← ه، ى ← ي، حروف صغيرة */
export function norm(t: string): string {
  return (t || '')
    .toLowerCase()
    .replace(/[\u064B-\u0652\u0640]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .trim()
}

/** درجة التطابق: 0 بداية المرجع، 1 بداية الاسم، 2 بداية كلمة، 3 داخل النص، -1 لا تطابق */
export function score(term: string, fields: { text?: string; code?: boolean }[]): number {
  const t = norm(term)
  if (!t) return -1
  let best = -1
  const take = (s: number) => { if (best < 0 || s < best) best = s }
  fields.forEach(({ text, code }, i) => {
    const f = norm(text || '')
    if (!f) return
    if (f.startsWith(t)) take(code ? 0 : i === 0 ? 1 : 2)
    else if (f.split(/[\s\-_/.]+/).some(w => w.startsWith(t))) take(2)
    else if (f.includes(t)) take(3)
  })
  return best
}

/** ترتيب العناصر حسب التطابق، ثم أبجدياً */
export function rank<T>(items: T[], term: string, fields: (x: T) => { text?: string; code?: boolean }[], label: (x: T) => string, max = 7): T[] {
  return items
    .map(x => ({ x, s: score(term, fields(x)) }))
    .filter(r => r.s >= 0)
    .sort((a, b) => a.s - b.s || label(a.x).localeCompare(label(b.x), 'ar'))
    .slice(0, max)
    .map(r => r.x)
}

export type Option = { key: string; title: string; sub?: string; lead?: ReactNode }

/**
 * خانة بحث مع اقتراحات: تظهر القائمة من أول حرف، الأسهم للتنقل، Enter للاختيار، Esc للإغلاق.
 * إن لم يُختر اقتراح فإن Enter يبقى كما هو (مسح الباركود مثلاً).
 */
export function SuggestInput({ value, onChange, options, onPick, inputRef, className, placeholder, autoFocus, dir }: {
  value: string
  onChange: (v: string) => void
  options: Option[]
  onPick: (key: string) => void
  inputRef?: RefObject<HTMLInputElement | null>
  className?: string
  placeholder?: string
  autoFocus?: boolean
  dir?: 'rtl' | 'ltr' | 'auto'
}) {
  const [open, setOpen] = useState(false)
  const [hi, setHi] = useState(-1)
  const show = open && value.trim().length > 0 && options.length > 0
  const pick = (k: string) => { setOpen(false); setHi(-1); onPick(k) }
  return (
    <>
      <input
        ref={inputRef} value={value} className={className} placeholder={placeholder} autoFocus={autoFocus} dir={dir}
        autoComplete="off" role="combobox" aria-expanded={show} aria-autocomplete="list"
        onChange={e => { onChange(e.target.value); setOpen(true); setHi(-1) }}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        onKeyDown={e => {
          if (!show) return
          if (e.key === 'ArrowDown') { e.preventDefault(); setHi(h => (h + 1) % options.length) }
          else if (e.key === 'ArrowUp') { e.preventDefault(); setHi(h => (h <= 0 ? options.length - 1 : h - 1)) }
          else if (e.key === 'Escape') { setOpen(false); setHi(-1) }
          else if (e.key === 'Enter' && hi >= 0) { e.preventDefault(); pick(options[hi].key) }
        }}
      />
      {show && (
        <div role="listbox" className="absolute z-30 top-full mt-1 inset-x-0 bg-white rounded-lg shadow-modal border border-stone-line overflow-hidden max-h-80 overflow-y-auto">
          {options.map((o, i) => (
            <button
              key={o.key} type="button" role="option" aria-selected={i === hi}
              onMouseDown={e => e.preventDefault()} onClick={() => pick(o.key)} onMouseEnter={() => setHi(i)}
              className={`w-full flex items-center gap-3 px-3 py-2 text-start ${i === hi ? 'bg-sc-low' : 'hover:bg-sc-low/60'}`}
            >
              {o.lead}
              <div className="flex-1 min-w-0">
                <div className="text-[14px] font-medium truncate">{o.title}</div>
                {o.sub && <div className="text-[11px] text-umber num truncate">{o.sub}</div>}
              </div>
            </button>
          ))}
        </div>
      )}
    </>
  )
}
