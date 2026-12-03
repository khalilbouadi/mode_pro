import { useEffect, useState, useSyncExternalStore, type ReactNode } from 'react'
import { X, Shirt, Footprints, ShoppingBag, Baby, Gem } from 'lucide-react'
import type { Product } from '../lib/db'
import type { Level } from '../lib/shop'

/* ───────── التوجيه بالـ hash ───────── */

const sub = (cb: () => void) => { window.addEventListener('hashchange', cb); return () => window.removeEventListener('hashchange', cb) }
export function useRoute(): string[] {
  const h = useSyncExternalStore(sub, () => location.hash)
  return (h.replace(/^#\/?/, '') || '').split('/').filter(Boolean)
}
export const go = (path: string) => { location.hash = '#/' + path.replace(/^\//, '') }

/* ───────── نافذة ───────── */

export function Modal({ open, onClose, title, children, wide, footer }: {
  open: boolean; onClose: () => void; title: ReactNode; children: ReactNode; wide?: boolean; footer?: ReactNode
}) {
  useEffect(() => {
    if (!open) return
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [open, onClose])
  if (!open) return null
  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#11182740] backdrop-blur-[12px]" onMouseDown={e => e.target === e.currentTarget && onClose()}>
      <div className={`bg-white w-full ${wide ? 'sm:max-w-3xl' : 'sm:max-w-lg'} max-h-[92vh] flex flex-col rounded-t-xl sm:rounded-xl shadow-modal`}>
        <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-stone-line bg-sc-low rounded-t-xl">
          <h3 className="text-[17px] font-semibold text-ink">{title}</h3>
          <button onClick={onClose} className="w-9 h-9 grid place-items-center rounded-full hover:bg-sc" aria-label="إغلاق"><X size={18} /></button>
        </div>
        <div className="overflow-y-auto p-5 flex-1">{children}</div>
        {footer && <div className="px-5 py-3 border-t border-stone-line flex gap-2 justify-end">{footer}</div>}
      </div>
    </div>
  )
}

/* ───────── إشعار ───────── */

let toastFn: (m: string, kind?: 'ok' | 'err') => void = () => {}
export const toast = (m: string, kind: 'ok' | 'err' = 'ok') => toastFn(m, kind)
export function Toaster() {
  const [t, setT] = useState<{ m: string; kind: string; id: number } | null>(null)
  useEffect(() => {
    toastFn = (m, kind = 'ok') => {
      const id = Date.now()
      setT({ m, kind, id })
      setTimeout(() => setT(c => (c?.id === id ? null : c)), 2600)
    }
  }, [])
  if (!t) return null
  return (
    <div className="fixed z-[60] bottom-24 lg:bottom-6 inset-x-0 flex justify-center pointer-events-none">
      <div className={`px-5 py-3 rounded-lg shadow-lift text-[14px] font-medium ${t.kind === 'err' ? 'bg-out text-white' : 'bg-ink text-white'}`}>{t.m}</div>
    </div>
  )
}

/* ───────── صورة المنتج ───────── */

const CAT_ICON: [RegExp, typeof Shirt][] = [[/حذاء|أحذية/, Footprints], [/حقيب|إكسسوار/, ShoppingBag], [/أطفال/, Baby], [/مجوهر|ساع/, Gem]]
export function ProductImage({ p, className = '' }: { p: Product; className?: string }) {
  if (p.image) return <img src={p.image} alt="" className={`object-cover ${className}`} />
  const Icon = CAT_ICON.find(([r]) => r.test(p.category) || r.test(p.name))?.[1] || Shirt
  return (
    <div className={`bg-stone-photo grid place-items-center text-umber/50 ${className}`}>
      <Icon strokeWidth={1.2} className="w-1/3 h-1/3 max-w-16 max-h-16" />
    </div>
  )
}

/* ───────── شارة المخزون ───────── */

export function StockPill({ level, children }: { level: Level; children: ReactNode }) {
  const cls = level === 'ok' ? 'bg-ok-bg text-ok-fg' : level === 'low' ? 'bg-low-bg text-low-fg' : 'bg-out-bg text-out-fg'
  const dot = level === 'ok' ? 'bg-ok' : level === 'low' ? 'bg-low' : 'bg-out'
  return <span className={`pill ${cls}`}><span className={`w-1.5 h-1.5 rounded-full ${dot}`} />{children}</span>
}

export function Empty({ icon, title, hint }: { icon: ReactNode; title: string; hint?: string }) {
  return (
    <div className="text-center py-14 px-6 text-umber">
      <div className="mx-auto w-14 h-14 rounded-full bg-sc-low grid place-items-center mb-3">{icon}</div>
      <div className="text-ink font-medium">{title}</div>
      {hint && <div className="text-[13px] mt-1">{hint}</div>}
    </div>
  )
}

export function Stat({ icon, label, value, foot, accent }: { icon: ReactNode; label: string; value: ReactNode; foot?: ReactNode; accent?: boolean }) {
  return (
    <div className={`card p-4 md:p-5 flex flex-col gap-2 ${accent ? 'bg-gradient-to-l from-white to-gold-tint' : ''}`}>
      <div className="flex items-start justify-between gap-2">
        <span className="text-[13px] text-muted font-medium">{label}</span>
        <span className="w-9 h-9 rounded bg-sc-low grid place-items-center text-ink shrink-0">{icon}</span>
      </div>
      <div className="text-[24px] md:text-[28px] font-semibold tracking-tight text-ink num leading-tight">{value}</div>
      {foot && <div className="text-[12px] text-umber">{foot}</div>}
    </div>
  )
}

/** تصغير صورة إلى JPEG مربع ~ 480px */
export function resizeImage(file: File, size = 480): Promise<string> {
  return new Promise((res, rej) => {
    const img = new Image()
    img.onload = () => {
      const c = document.createElement('canvas')
      const s = Math.min(img.width, img.height)
      c.width = c.height = size
      c.getContext('2d')!.drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, size, size)
      res(c.toDataURL('image/jpeg', 0.82))
      URL.revokeObjectURL(img.src)
    }
    img.onerror = rej
    img.src = URL.createObjectURL(file)
  })
}

/* ───────── تأكيد داخل التطبيق (بدل confirm) ───────── */

let askFn: (m: string, danger?: boolean) => Promise<boolean> = async () => false
export const ask = (m: string, danger = false) => askFn(m, danger)
export function Asker() {
  const [q, setQ] = useState<{ m: string; danger: boolean; res: (v: boolean) => void } | null>(null)
  useEffect(() => { askFn = (m, danger = false) => new Promise(res => setQ({ m, danger, res })) }, [])
  const close = (v: boolean) => { q?.res(v); setQ(null) }
  return (
    <Modal open={!!q} onClose={() => close(false)} title="تأكيد"
      footer={<><button className="btn-line" onClick={() => close(false)}>تراجع</button>
        <button className={q?.danger ? 'btn bg-out text-white hover:bg-out-fg' : 'btn-dark'} onClick={() => close(true)}>نعم، متابعة</button></>}>
      <p className="text-[15px] leading-relaxed text-ink">{q?.m}</p>
    </Modal>
  )
}
