import { useEffect, useMemo, useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import {
  ScanBarcode, ShoppingBag, Trash2, Minus, Plus, X, UserRound, UserPlus, Banknote, CreditCard, Smartphone,
  NotebookPen, Printer, PauseCircle, ArrowLeftRight, CheckCircle2, ListRestart, Search, ChevronLeft,
} from 'lucide-react'
import { db, money, type PayMethod, type Product, type Sale } from '../lib/db'
import { useCatalog, productStock, levelOf, checkout, cartTotals, customerBalance, TIERS, type Catalog, findByCode } from '../lib/shop'
import { cart, useCart } from '../lib/cart'
import { printReceipt } from '../lib/print'
import { Modal, ProductImage, StockPill, toast, go, Empty, ask } from '../components/ui'
import { SuggestInput, rank, score } from '../components/Suggest'
import Scanner from '../components/Scanner'
import { useScanner, normCode } from '../lib/scanner'
import { beep } from '../lib/sound'
import { syncSoon } from '../lib/sync'
import { useIsOwner } from '../lib/lock'
import { Camera } from 'lucide-react'

/* ───────── بطاقة منتج ───────── */

function PosCard({ c, p, compact }: { c: Catalog; p: Product; compact?: boolean }) {
  const [color, setColor] = useState(p.colors[0]?.name || '')
  const vs = (c.byProduct.get(p.id!) || []).filter(v => v.color === color)
  const total = productStock(c, p.id!)
  const lines = useCart().lines
  const add = (vid: string) => {
    const have = c.stock.get(vid) || 0
    const inCart = lines.find(l => l.variantId === vid)?.qty || 0
    if (inCart >= have) return toast('لا توجد قطع أخرى من هذا المقاس', 'err')
    cart.add(vid, p.price)
    const v = c.byId.get(vid)!
    toast(`أُضيف: ${p.name} — ${v.size}${v.color ? ' ' + v.color : ''}`)
  }
  const level = levelOf(total, p.minStock * Math.max(1, p.sizes.length) / 2)
  return (
    <div className={`card p-3 flex ${compact ? 'flex-row gap-3' : 'flex-col'} hover:shadow-lift transition-shadow`}>
      <div className={`relative overflow-hidden rounded-lg shrink-0 ${compact ? 'w-28 h-32 order-last' : 'w-full h-44 mb-3'}`}>
        <ProductImage p={p} className="w-full h-full" />
        <span className="absolute top-2 start-2">
          <StockPill level={total ? level : 'out'}>{total ? (level === 'low' ? `متبقي ${total} فقط` : `متوفر (${total})`) : 'نفد'}</StockPill>
        </span>
        {!compact && <span className="absolute bottom-2 start-2 bg-white/90 text-[11px] font-medium text-umber px-2 py-0.5 rounded num">{p.sku}</span>}
      </div>
      <div className="flex-1 min-w-0 flex flex-col">
        {compact && <div className="text-[10px] text-umber num">{p.sku} · {p.category}</div>}
        <div className="text-[16px] font-semibold text-ink leading-snug line-clamp-2">{p.name}</div>
        {p.material && <div className="text-[12px] text-umber mt-0.5 truncate">{p.material}</div>}
        <div className="flex items-center justify-between gap-2 mt-2">
          <span className="text-[21px] font-semibold tracking-tight num text-ink">{money(p.price)}</span>
          {p.colors.length > 1 && (
            <div className="flex gap-1.5">
              {p.colors.map(col => (
                <button key={col.name} title={col.name} onClick={() => setColor(col.name)}
                  className={`w-6 h-6 rounded-full border-2 ${color === col.name ? 'border-gold' : 'border-white ring-1 ring-stone-line'}`} style={{ background: col.hex }} />
              ))}
            </div>
          )}
        </div>
        <div className="text-[11px] text-umber mt-2 mb-1.5">{color ? `${color} — ` : ''}اختر المقاس للإضافة:</div>
        <div className="flex flex-wrap gap-1.5">
          {vs.map(v => {
            const q = c.stock.get(v.id!) || 0
            return (
              <button key={v.id} disabled={q <= 0} onClick={() => add(v.id!)} title={`${q} قطعة`}
                className={`min-w-11 h-11 px-2 rounded text-[13px] font-medium num border transition-colors relative
                  ${q <= 0 ? 'bg-sc-low text-[#A8A29E] border-transparent line-through cursor-not-allowed' : 'bg-white border-stone-line hover:bg-ink hover:text-white hover:border-ink'}`}>
                {v.size}
                {q > 0 && q <= p.minStock && <span className="absolute -top-1 -end-1 w-2.5 h-2.5 rounded-full bg-low border-2 border-white" />}
              </button>
            )
          })}
        </div>
      </div>
    </div>
  )
}

/* ───────── اختيار الزبون ───────── */

function CustomerPicker({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [q, setQ] = useState('')
  const [adding, setAdding] = useState(false)
  const [f, setF] = useState({ name: '', phone: '' })
  const list = useLiveQuery(() => db.customers.toArray(), []) || []
  const shown = list.filter(c => !q || c.name.includes(q) || c.phone.replace(/\s/g, '').includes(q.replace(/\s/g, '')))
  const pick = (id?: string) => { cart.setCustomer(id); onClose() }
  const save = async () => {
    if (!f.name.trim()) return
    const id = await db.customers.add({ name: f.name.trim(), phone: f.phone.trim(), tier: 'normal', discountPct: 0, createdAt: Date.now() })
    setF({ name: '', phone: '' }); setAdding(false); pick(id)
  }
  return (
    <Modal open={open} onClose={onClose} title="زبون الفاتورة">
      {adding ? (
        <div className="space-y-3">
          <div><label className="label">الاسم</label><input autoFocus className="field" value={f.name} onChange={e => setF({ ...f, name: e.target.value })} /></div>
          <div><label className="label">الهاتف</label><input className="field num" inputMode="tel" value={f.phone} onChange={e => setF({ ...f, phone: e.target.value })} /></div>
          <div className="flex gap-2"><button className="btn-dark flex-1" onClick={save}>حفظ واختيار</button><button className="btn-line" onClick={() => setAdding(false)}>رجوع</button></div>
        </div>
      ) : (
        <>
          <div className="flex gap-2 mb-3">
            <input autoFocus className="field" placeholder="ابحث بالاسم أو الهاتف…" value={q} onChange={e => setQ(e.target.value)} />
            <button className="btn-line shrink-0" onClick={() => setAdding(true)}><UserPlus size={17} /> جديد</button>
          </div>
          <button onClick={() => pick(undefined)} className="w-full text-start px-3 py-3 rounded hover:bg-sc-low text-[14px] text-muted">زبون عابر (بدون اسم)</button>
          {shown.map(c => (
            <button key={c.id} onClick={() => pick(c.id)} className="w-full flex items-center gap-3 px-3 py-2.5 rounded hover:bg-sc-low text-start">
              <span className="w-10 h-10 rounded-full bg-sc grid place-items-center font-semibold">{c.name[0]}</span>
              <div className="flex-1 min-w-0"><div className="font-medium text-[14px]">{c.name}</div><div className="text-[12px] text-umber num">{c.phone}</div></div>
              {c.tier !== 'normal' && <span className={`pill ${TIERS[c.tier].cls}`}>{TIERS[c.tier].label}</span>}
            </button>
          ))}
        </>
      )}
    </Modal>
  )
}

/* ───────── السلة ───────── */

const PAY: { key: PayMethod; label: string; icon: typeof Banknote }[] = [
  { key: 'cash', label: 'نقداً', icon: Banknote },
  { key: 'card', label: 'بطاقة', icon: CreditCard },
  { key: 'baridimob', label: 'بريدي موب', icon: Smartphone },
  { key: 'credit', label: 'كريدي', icon: NotebookPen },
]

function CartPanel({ c, onDone }: { c: Catalog; onDone: (s: Sale) => void }) {
  const st = useCart()
  const [method, setMethod] = useState<PayMethod>('cash')
  const [received, setReceived] = useState('')
  const [paidNow, setPaidNow] = useState('')
  const [picker, setPicker] = useState(false)
  const [busy, setBusy] = useState(false)
  const customer = useLiveQuery(() => (st.customerId ? db.customers.get(st.customerId) : undefined), [st.customerId])
  const balance = useLiveQuery(() => (st.customerId ? customerBalance(st.customerId) : 0), [st.customerId]) || 0
  const lines = st.lines.filter(l => c.byId.has(l.variantId))
  const pct = customer && st.usePct ? customer.discountPct : 0
  const t = cartTotals(lines, pct, st.discountAmt)
  const pieces = lines.reduce((a, l) => a + l.qty, 0)
  const rec = Number(received) || 0

  const done = async () => {
    if (!lines.length || busy) return
    if (method === 'credit' && !customer) { setPicker(true); return toast('الكريدي يحتاج اسم الزبون', 'err') }
    setBusy(true)
    try {
      const sale = await checkout({ catalog: c, lines, customer: customer || undefined, discount: t.discount, method, received: method === 'cash' && rec ? rec : undefined, paidNow: Number(paidNow) || 0 })
      cart.clear(); setReceived(''); setPaidNow(''); setMethod('cash')
      syncSoon()
      onDone(sale)
    } finally { setBusy(false) }
  }
  const hold = async () => {
    if (!lines.length) return
    await db.held.add({ at: Date.now(), label: customer?.name || `سلة ${pieces} قطع`, customerId: st.customerId, lines })
    cart.clear(); toast('عُلّقت السلة')
  }
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'F9') { e.preventDefault(); done() } if (e.key === 'F4') { e.preventDefault(); hold() } }
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  })

  return (
    <div className="flex flex-col gap-3">
      {/* الزبون */}
      <button onClick={() => setPicker(true)} className={`card p-3.5 flex items-center gap-3 text-start ${customer && customer.tier !== 'normal' ? 'bg-gradient-to-l from-white to-gold-tint' : ''}`}>
        <span className={`w-12 h-12 rounded-full grid place-items-center text-[17px] font-semibold ${customer ? 'bg-gold-soft text-gold-deep' : 'bg-sc-low text-umber'}`}>
          {customer ? customer.name[0] : <UserRound size={20} />}
        </span>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2"><span className="font-semibold text-[16px] text-ink truncate">{customer?.name || 'زبون عابر'}</span>
            {customer && customer.tier !== 'normal' && <span className={`pill ${TIERS[customer.tier].cls}`}>{TIERS[customer.tier].label}</span>}</div>
          <div className="text-[12px] text-umber">{customer ? <>
            {customer.discountPct ? `تخفيض العضوية ${customer.discountPct}%` : customer.phone}
            {balance > 0 && <span className="text-out-fg"> · دين سابق {money(balance)}</span>}</> : 'اضغط لاختيار زبون أو إضافته'}</div>
        </div>
        {customer ? <X size={18} className="text-umber" onClick={e => { e.stopPropagation(); cart.setCustomer(undefined) }} /> : <ChevronLeft size={18} className="text-umber" />}
      </button>

      <div className="card">
        <div className="flex items-center justify-between px-4 py-3 border-b border-stone-line">
          <div className="flex items-center gap-2 font-semibold text-ink"><ShoppingBag size={18} /> السلة الحالية <span className="pill bg-ink text-white">{pieces} قطع</span></div>
          {lines.length > 0 && <button onClick={() => cart.clear()} className="text-[12px] text-out-fg flex items-center gap-1"><Trash2 size={14} /> تفريغ</button>}
        </div>
        {lines.length === 0 ? (
          <Empty icon={<ScanBarcode size={24} />} title="السلة فارغة" hint="امسح الباركود أو اضغط على مقاس لإضافة قطعة" />
        ) : (
          <div className="divide-y divide-stone-line max-h-[38vh] overflow-y-auto">
            {lines.map(l => {
              const v = c.byId.get(l.variantId)!
              const p = c.prodById.get(v.productId)!
              const have = c.stock.get(v.id!) || 0
              return (
                <div key={l.variantId} className="flex gap-3 px-4 py-3">
                  <ProductImage p={p} className="w-12 h-14 rounded shrink-0" />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-start gap-2">
                      <div className="flex-1 text-[14px] font-medium text-ink leading-snug line-clamp-2">{p.name}</div>
                      <div className="text-[16px] font-semibold num whitespace-nowrap">{money(l.qty * l.price, false)}</div>
                    </div>
                    <div className="flex items-center gap-2 mt-1.5">
                      <span className="pill bg-sc text-ink num whitespace-nowrap">مقاس {v.size}</span>
                      {v.color && <span className="text-[11px] text-umber truncate">{v.color}</span>}
                      {l.price !== p.price && <span className="text-[10px] text-gold-deep">سعر معدّل</span>}
                      <div className="ms-auto flex items-center bg-sc-low rounded h-8">
                        <button className="w-8 h-8 grid place-items-center" onClick={() => cart.setQty(l.variantId, l.qty - 1)}><Minus size={14} /></button>
                        <span className="w-6 text-center num text-[14px] font-medium">{l.qty}</span>
                        <button className="w-8 h-8 grid place-items-center disabled:opacity-30" disabled={l.qty >= have} onClick={() => cart.setQty(l.variantId, l.qty + 1)}><Plus size={14} /></button>
                      </div>
                      <button onClick={() => cart.remove(l.variantId)} className="text-umber hover:text-out"><X size={16} /></button>
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        )}

        {lines.length > 0 && (
          <div className="px-4 py-3 border-t border-stone-line space-y-1.5 text-[14px] bg-sc-low/50">
            <div className="flex justify-between"><span className="text-muted">المجموع ({lines.length} أصناف)</span><span className="num">{money(t.subtotal)}</span></div>
            {customer && customer.discountPct > 0 && (
              <label className="flex justify-between items-center text-gold-deep cursor-pointer">
                <span className="flex items-center gap-2"><input type="checkbox" checked={st.usePct} onChange={e => cart.setUsePct(e.target.checked)} className="accent-[#0284C7]" /> خصم العضوية ({customer.discountPct}%)</span>
                <span className="num">-{money(t.pctOff)}</span>
              </label>
            )}
            <div className="flex justify-between items-center">
              <span className="text-muted">تخفيض إضافي</span>
              <input className="w-28 h-8 rounded bg-white border border-stone-line px-2 text-end num text-[13px] outline-none focus:border-gold" inputMode="numeric" placeholder="0"
                value={st.discountAmt || ''} onChange={e => cart.setDiscount(Number(e.target.value.replace(/[^\d]/g, '')))} />
            </div>
            <div className="flex justify-between items-end bg-white rounded-lg border border-stone-line p-3 mt-2">
              <div><div className="text-[13px] text-muted">الصافي المستحق</div>{t.discount > 0 && <div className="text-[11px] text-gold-deep">وفّر الزبون {money(t.discount)}</div>}</div>
              <div className="text-[30px] font-semibold tracking-tight num text-ink">{money(t.total)}</div>
            </div>
          </div>
        )}
      </div>

      {lines.length > 0 && (
        <div className="card p-4 space-y-3">
          <div className="text-[12px] text-muted">طريقة الدفع</div>
          <div className="grid grid-cols-4 gap-2">
            {PAY.map(m => (
              <button key={m.key} onClick={() => setMethod(m.key)}
                className={`h-16 rounded flex flex-col items-center justify-center gap-1 text-[12px] font-medium border transition-colors ${method === m.key ? 'bg-ink text-white border-ink' : 'bg-sc-low border-transparent hover:bg-sc'}`}>
                <m.icon size={19} strokeWidth={1.6} />{m.label}
              </button>
            ))}
          </div>
          {method === 'cash' && (
            <div className="flex items-center gap-2">
              <input className="field num" inputMode="numeric" placeholder="المبلغ المسلَّم (اختياري)" value={received} onChange={e => setReceived(e.target.value.replace(/[^\d]/g, ''))} />
              <div className={`shrink-0 w-32 text-center rounded py-1.5 ${rec >= t.total && rec ? 'bg-ok-bg text-ok-fg' : 'bg-sc-low text-umber'}`}>
                <div className="text-[10px]">الباقي للزبون</div><div className="font-semibold num">{rec >= t.total ? money(rec - t.total) : '—'}</div>
              </div>
            </div>
          )}
          {method === 'credit' && (
            <div className="flex items-center gap-2">
              <input className="field num" inputMode="numeric" placeholder="المدفوع الآن (0 = كل المبلغ دين)" value={paidNow} onChange={e => setPaidNow(e.target.value.replace(/[^\d]/g, ''))} />
              <div className="shrink-0 w-32 text-center rounded py-1.5 bg-out-bg text-out-fg">
                <div className="text-[10px]">يبقى ديناً</div><div className="font-semibold num">{money(Math.max(0, t.total - (Number(paidNow) || 0)))}</div>
              </div>
            </div>
          )}
          <button onClick={done} disabled={busy} className="btn-dark w-full h-14 text-[16px]">
            <Printer size={19} /> إتمام البيع <kbd className="text-[11px] bg-white/15 px-1.5 rounded">F9</kbd>
          </button>
          <div className="grid grid-cols-2 gap-2">
            <button onClick={hold} className="btn-line"><PauseCircle size={17} /> تعليق السلة</button>
            <button onClick={() => go('exchange')} className="btn-gold"><ArrowLeftRight size={17} /> استبدال مقاس</button>
          </div>
        </div>
      )}
      <CustomerPicker open={picker} onClose={() => setPicker(false)} />
    </div>
  )
}

/* ───────── الصفحة ───────── */

export default function Pos() {
  const c = useCatalog()
  const isOwner = useIsOwner()
  const st = useCart()
  const [q, setQ] = useState('')
  const [cat, setCat] = useState('')
  const [sheet, setSheet] = useState(false)
  const [doneSale, setDoneSale] = useState<Sale | null>(null)
  const [heldOpen, setHeldOpen] = useState(false)
  const [cam, setCam] = useState(false)
  const held = useLiveQuery(() => db.held.orderBy('at').reverse().toArray(), []) || []
  const input = useRef<HTMLInputElement>(null)
  // قارئ الباركود (USB أو لاسلكي): يلتقط في أي مكان من الشاشة، مثل CommercePro
  const onScan = useRef<(code: string) => void>(() => {})
  useScanner(code => onScan.current(code), !cam && !sheet && !doneSale && !heldOpen)

  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'F2') { e.preventDefault(); input.current?.focus() } }
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [])

  const cats = useMemo(() => {
    const m = new Map<string, number>()
    c?.products.forEach(p => m.set(p.category, (m.get(p.category) || 0) + 1))
    return [...m.entries()]
  }, [c])

  if (!c) return null
  const term = q.trim()
  const shown = c.products.filter(p => (!cat || p.category === cat) && (!term || score(term, [{ text: p.name }, { text: p.sku }, { text: p.category }, { text: p.material }]) >= 0))

  /** إضافة قطعة بالباركود (أو 3*باركود): true إن عُرف الرمز */
  const addCode = (raw: string): boolean => {
    let code = normCode(raw)
    let mult = 1
    const mm = code.match(/^(\d{1,3})[*xX×](.+)$/)
    if (mm) { mult = Math.max(1, Number(mm[1])); code = mm[2] }
    const v = findByCode(c, code)
    if (!v) return false
    const p = c.prodById.get(v.productId)
    if (!p) { beep.bad(); toast('هذه القطعة مؤرشفة', 'err'); return true }
    const have = c.stock.get(v.id!) || 0
    const inCart = cart.get().lines.find(l => l.variantId === v.id)?.qty || 0
    if (inCart + mult > have) { beep.bad(); toast(have - inCart > 0 ? `بقي ${have - inCart} فقط من المقاس ${v.size}` : `نفد المقاس ${v.size}`, 'err'); return true }
    cart.add(v.id!, p.price, mult)
    beep.ok()
    toast(`أُضيف: ${p.name} — ${v.size}${v.color ? ' ' + v.color : ''}${mult > 1 ? ' ×' + mult : ''}`)
    return true
  }
  /** رمز غير مسجّل: صاحب المحل يُعرض عليه إضافة القطعة بهذا الباركود */
  const unknownCode = (raw: string) => {
    const code = normCode(raw).replace(/^\d{1,3}[*xX×]/, '')
    beep.bad()
    if (isOwner) {
      ask(`الباركود ${code} غير مسجّل. إضافة قطعة جديدة بهذا الباركود؟`).then(ok => { if (ok) { sessionStorage.setItem('mp_newbc', code); go('stock') } })
    } else toast(`الباركود ${code} غير مسجّل — اطلب من صاحب المحل إضافة القطعة`, 'err')
  }
  onScan.current = code => { if (!addCode(code)) unknownCode(code) }

  const scan = (e?: React.FormEvent) => {
    e?.preventDefault()
    if (!term) return
    if (addCode(term)) { setQ(''); return }
    if (shown.length > 0) return // بحث بالاسم
    const code = normCode(term)
    if (/^(\d{1,3}[*xX×])?[A-Za-z0-9-]{4,}$/.test(code)) { unknownCode(code); setQ('') }
    else toast('لا توجد قطعة بهذا الاسم أو الرمز', 'err')
  }

  const lines = st.lines.filter(l => c.byId.has(l.variantId))
  const pieces = lines.reduce((a, l) => a + l.qty, 0)
  const sum = lines.reduce((a, l) => a + l.qty * l.price, 0)

  const resume = async (h: (typeof held)[number]) => {
    if (st.lines.length && !(await ask('السلة الحالية ستُستبدل بالسلة المعلّقة. متابعة؟'))) return
    cart.load({ lines: h.lines, customerId: h.customerId })
    db.held.delete(h.id!)
    setHeldOpen(false)
  }

  return (
    <div className="grid lg:grid-cols-12 gap-5 items-start">
      <div className="lg:col-span-7 xl:col-span-8 flex flex-col gap-3 min-w-0">
        <div className="flex items-center justify-between gap-3">
          <h1 className="h-title flex items-center gap-2"><span className="w-2.5 h-2.5 rounded-full bg-gold" />نقطة البيع</h1>
          {held.length > 0 && <button onClick={() => setHeldOpen(true)} className="btn-soft h-9"><ListRestart size={16} /> السلال المعلّقة ({held.length})</button>}
        </div>
        <form onSubmit={scan} className="card p-2 flex items-center gap-2">
          <div className="relative flex-1">
            <ScanBarcode size={20} className="absolute start-3 top-1/2 -translate-y-1/2 text-umber" />
            <SuggestInput inputRef={input} value={q} onChange={setQ}
              className="w-full h-11 bg-sc-low rounded ps-11 pe-12 text-[14px] outline-none focus:bg-white focus:shadow-[0_0_0_1.5px_#0284C7]"
              placeholder="ابحث بالاسم أو المرجع — القارئ يعمل في أي وقت"
              options={rank(c.products, q, p => [{ text: p.name }, { text: p.sku, code: true }, { text: p.category }, { text: p.material }], p => p.name)
                .map(p => ({ key: p.id!, title: p.name, sub: `${p.sku} · ${money(p.price)}`, lead: <ProductImage p={p} className="w-9 h-10 rounded shrink-0" /> }))}
              onPick={id => { setCat(''); setQ(c.prodById.get(id)?.sku || '') }} />
            {q ? <button type="button" onClick={() => setQ('')} className="absolute end-3 top-1/2 -translate-y-1/2 text-umber"><X size={16} /></button>
              : <kbd className="hidden md:block absolute end-3 top-1/2 -translate-y-1/2 text-[11px] bg-sc px-1.5 rounded text-umber">F2</kbd>}
          </div>
          <button type="button" onClick={() => setCam(true)} className="btn-soft h-11 px-3" title="المسح بالكاميرا"><Camera size={19} /><span className="hidden md:inline">الكاميرا</span></button>
          <button className="btn-dark h-11 w-11 px-0 md:w-auto md:px-4"><Search size={18} /><span className="hidden md:inline">بحث</span></button>
        </form>
        <div className="flex gap-2 overflow-x-auto no-scrollbar pb-1">
          <button onClick={() => setCat('')} className={!cat ? 'chip-on' : 'chip-off'}>الكل <span className={`pill ${!cat ? 'bg-white/20' : 'bg-sc'}`}>{c.products.length}</span></button>
          {cats.map(([k, n]) => <button key={k} onClick={() => setCat(k)} className={cat === k ? 'chip-on' : 'chip-off'}>{k} <span className="text-[11px] opacity-60">{n}</span></button>)}
        </div>
        {shown.length === 0 ? <Empty icon={<Search size={22} />} title="لا نتائج" hint="جرّب كلمة أخرى أو أضف القطعة من صفحة المخزون" /> : (
          <>
            <div className="hidden sm:grid grid-cols-2 xl:grid-cols-3 gap-3">{shown.map(p => <PosCard key={p.id} c={c} p={p} />)}</div>
            <div className="sm:hidden flex flex-col gap-3">{shown.map(p => <PosCard key={p.id} c={c} p={p} compact />)}</div>
          </>
        )}
      </div>

      <div className="hidden lg:block lg:col-span-5 xl:col-span-4 sticky top-20">
        <CartPanel c={c} onDone={setDoneSale} />
      </div>

      {/* شريط السلة العائم (الهاتف) */}
      {lines.length > 0 && (
        <button onClick={() => setSheet(true)} className="lg:hidden fixed bottom-[76px] inset-x-3 z-20 bg-ink text-white rounded-xl shadow-modal p-3 flex items-center gap-3">
          <span className="relative w-11 h-11 rounded-lg bg-white/10 grid place-items-center"><ShoppingBag size={20} />
            <span className="absolute -top-1.5 -end-1.5 w-5 h-5 rounded-full bg-gold text-ink text-[11px] font-bold grid place-items-center">{pieces}</span></span>
          <div className="text-start"><div className="text-[11px] text-white/60">إجمالي السلة · {pieces} قطع</div><div className="text-[20px] font-semibold num">{money(sum)}</div></div>
          <span className="ms-auto bg-gold-deep text-white rounded-lg px-4 h-11 flex items-center gap-2 text-[14px] font-medium">الدفع <ChevronLeft size={16} /></span>
        </button>
      )}
      <Modal open={sheet} onClose={() => setSheet(false)} title="السلة والدفع">
        <CartPanel c={c} onDone={s => { setSheet(false); setDoneSale(s) }} />
      </Modal>

      <Modal open={!!doneSale} onClose={() => setDoneSale(null)} title="تمّ البيع">
        {doneSale && (
          <div className="text-center">
            <CheckCircle2 size={52} strokeWidth={1.4} className="mx-auto text-ok mb-2" />
            <div className="text-umber text-[13px]">تذكرة رقم <b className="num text-ink">{doneSale.no}</b></div>
            <div className="text-[34px] font-semibold num my-1">{money(doneSale.total)}</div>
            {doneSale.received && doneSale.received > doneSale.total && <div className="text-ok-fg font-medium">الباقي للزبون: <span className="num">{money(doneSale.received - doneSale.total)}</span></div>}
            {doneSale.credit > 0 && <div className="text-out-fg font-medium">سُجّل ديناً على {doneSale.customerName}: <span className="num">{money(doneSale.credit)}</span></div>}
            <div className="grid grid-cols-2 gap-2 mt-5">
              <button className="btn-dark" onClick={() => printReceipt(doneSale)}><Printer size={17} /> طباعة التذكرة</button>
              <button className="btn-line" onClick={() => setDoneSale(null)}>بيع جديد</button>
            </div>
          </div>
        )}
      </Modal>

      <Scanner open={cam} continuous title="مسح الباركود بالكاميرا" hint="كل قطعة تُمسح تُضاف إلى السلة، والنافذة تبقى مفتوحة للقطعة التالية"
        onClose={() => setCam(false)} onResult={t => { if (!addCode(t)) { setCam(false); unknownCode(t) } }} />
      <Modal open={heldOpen} onClose={() => setHeldOpen(false)} title="السلال المعلّقة">
        {held.map(h => (
          <div key={h.id} className="flex items-center gap-3 py-3 border-b border-stone-line last:border-0">
            <PauseCircle size={20} className="text-gold" />
            <div className="flex-1"><div className="font-medium">{h.label}</div><div className="text-[12px] text-umber num">{h.lines.reduce((a, l) => a + l.qty, 0)} قطع · {money(h.lines.reduce((a, l) => a + l.qty * l.price, 0))}</div></div>
            <button className="btn-dark h-9" onClick={() => resume(h)}>استئناف</button>
            <button className="btn-line h-9 w-9 px-0" onClick={() => db.held.delete(h.id!)}><Trash2 size={15} /></button>
          </div>
        ))}
      </Modal>
    </div>
  )
}

