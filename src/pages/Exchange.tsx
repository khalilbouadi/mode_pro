import { useEffect, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { ArrowRight, ArrowLeftRight, Search, Minus, Plus, X, Undo2, RefreshCw, Printer, CheckCircle2, ScanBarcode } from 'lucide-react'
import { db, money, localDate, addDays, type PayMethod, type Sale, type SaleLine } from '../lib/db'
import { useCatalog, returnedFrom, returnOrExchange, type CartLine, type Catalog, findByCode } from '../lib/shop'
import { printReceipt } from '../lib/print'
import { normCode } from '../lib/scanner'
import { go, toast, Modal, ProductImage, Empty } from '../components/ui'
import { rank } from '../components/Suggest'
import { SaleCard } from './Sales'
import { syncSoon } from '../lib/sync'

const REASONS = ['مقاس غير مناسب', 'لون آخر', 'عيب في القطعة', 'لم تعجب الزبون', 'سبب آخر']

/* ───────── اختيار الفاتورة ───────── */

function PickSale() {
  const [q, setQ] = useState('')
  const recent = useLiveQuery(() => db.sales.where('date').aboveOrEqual(addDays(localDate(), -14)).filter(s => s.kind === 'sale' && s.status === 'done').toArray(), []) || []
  const term = q.trim()
  const shown = recent.sort((a, b) => b.at - a.at).filter(s => !term || s.no.includes(term) || (s.customerName || '').includes(term) || s.lines.some(l => l.name.includes(term)))
  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    const s = await db.sales.where('no').equals(normCode(term)).first()
    if (!s) return toast('لا توجد فاتورة بهذا الرقم', 'err')
    if (s.kind !== 'sale' || s.status !== 'done') return toast('اختر فاتورة بيع غير ملغاة', 'err')
    go('exchange/' + s.id)
  }
  return (
    <div className="max-w-3xl mx-auto w-full flex flex-col gap-4">
      <button onClick={() => go('sales')} className="btn-soft h-9 self-start"><ArrowRight size={16} /> الفواتير</button>
      <div><h1 className="h-title">إرجاع أو استبدال مقاس</h1><p className="text-[13px] text-umber mt-1">امسح باركود التذكرة أو اكتب رقمها، أو اختر من فواتير آخر 14 يوماً</p></div>
      <form onSubmit={submit} className="card p-2 flex gap-2">
        <div className="relative flex-1"><ScanBarcode size={19} className="absolute start-3 top-1/2 -translate-y-1/2 text-umber" />
          <input autoFocus className="field ps-11" placeholder="رقم التذكرة، الزبون أو القطعة" value={q} onChange={e => setQ(e.target.value)} /></div>
        <button className="btn-dark"><Search size={17} /> فتح</button>
      </form>
      {shown.length === 0 ? <Empty icon={<Search size={22} />} title="لا فواتير مطابقة" /> : <div className="flex flex-col gap-3">{shown.map(s => <SaleCard key={s.id} s={s} onClick={() => go('exchange/' + s.id)} />)}</div>}
    </div>
  )
}

/* ───────── اختيار قطعة بديلة ───────── */

function ItemPicker({ c, open, onClose, onPick, preferProduct, preferColor }: { c: Catalog; open: boolean; onClose: () => void; onPick: (vid: string) => void; preferProduct?: string; preferColor?: string }) {
  const [q, setQ] = useState('')
  const [pid, setPid] = useState<string | undefined>(preferProduct)
  const [color, setColor] = useState('')
  useEffect(() => { if (open) { setPid(preferProduct); setQ(''); setColor(preferColor ?? c.prodById.get(preferProduct!)?.colors[0]?.name ?? '') } }, [open, preferProduct, preferColor, c])
  const p = pid ? c.prodById.get(pid) : undefined
  const list = q.trim() ? rank(c.products, q, p => [{ text: p.name }, { text: p.sku, code: true }, { text: p.category }, { text: p.material }], p => p.name, 40) : c.products
  const scan = (e: React.FormEvent) => {
    e.preventDefault()
    const v = findByCode(c, normCode(q))
    if (v && c.prodById.has(v.productId)) { if ((c.stock.get(v.id!) || 0) > 0) onPick(v.id!); else toast('هذا المقاس نفد', 'err') }
  }
  return (
    <Modal open={open} onClose={onClose} title={p ? p.name : 'اختر القطعة البديلة'}>
      {!p ? (
        <>
          <form onSubmit={scan}><input autoFocus className="field mb-3" placeholder="ابحث أو امسح الباركود" value={q} onChange={e => setQ(e.target.value)} /></form>
          {list.map(x => (
            <button key={x.id} onClick={() => { setPid(x.id); setColor(x.colors[0]?.name || '') }} className="w-full flex items-center gap-3 py-2 px-2 rounded hover:bg-sc-low text-start">
              <ProductImage p={x} className="w-11 h-12 rounded" /><div className="flex-1"><div className="font-medium text-[14px]">{x.name}</div><div className="text-[12px] text-umber num">{money(x.price)}</div></div>
            </button>
          ))}
        </>
      ) : (
        <>
          <div className="flex items-center gap-3 mb-4"><ProductImage p={p} className="w-16 h-20 rounded" /><div><div className="text-[20px] font-semibold num">{money(p.price)}</div><button className="text-[13px] text-gold-deep" onClick={() => setPid(undefined)}>قطعة أخرى</button></div></div>
          {p.colors.length > 1 && <div className="flex gap-2 mb-3 flex-wrap">{p.colors.map(col => <button key={col.name} onClick={() => setColor(col.name)} className={color === col.name ? 'chip-on' : 'chip-off'}><span className="w-3 h-3 rounded-full" style={{ background: col.hex }} />{col.name}</button>)}</div>}
          <div className="text-[13px] text-muted mb-2">المقاسات المتوفرة:</div>
          <div className="flex flex-wrap gap-2">
            {(c.byProduct.get(p.id!) || []).filter(v => v.color === color && p.sizes.includes(v.size)).map(v => {
              const qn = c.stock.get(v.id!) || 0
              return <button key={v.id} disabled={qn <= 0} onClick={() => onPick(v.id!)} className={`min-w-14 h-14 rounded border text-center ${qn <= 0 ? 'bg-sc-low text-[#A8A29E] line-through border-transparent' : 'border-stone-line hover:bg-ink hover:text-white'}`}>
                <div className="font-semibold num">{v.size}</div><div className="text-[10px] num">{qn > 0 ? `${qn} ق` : 'نفد'}</div></button>
            })}
          </div>
        </>
      )}
    </Modal>
  )
}

/* ───────── الصفحة ───────── */

export default function Exchange({ saleId }: { saleId?: string }) {
  const c = useCatalog()
  const data = useLiveQuery(async () => {
    if (!saleId) return null
    const s = await db.sales.get(saleId)
    return s ? { s, back: await returnedFrom(saleId) } : null
  }, [saleId])
  const [backQty, setBackQty] = useState<Record<string, number>>({})
  const [out, setOut] = useState<CartLine[]>([])
  const [reason, setReason] = useState(REASONS[0])
  const [method, setMethod] = useState<PayMethod>('cash')
  const [picker, setPicker] = useState<{ prefer?: string; color?: string } | null>(null)
  const [done, setDone] = useState<Sale | null>(null)
  const [busy, setBusy] = useState(false)

  if (!saleId) return <PickSale />
  if (!c || data === undefined) return null
  if (!data) return <Empty icon={<X />} title="الفاتورة غير موجودة" />
  const { s, back } = data
  if (s.kind !== 'sale' || s.status !== 'done') return <Empty icon={<X />} title="لا يمكن الإرجاع من هذه العملية" hint="اختر فاتورة بيع غير ملغاة" />

  const ratio = s.subtotal > 0 ? s.total / s.subtotal : 1
  const rows = s.lines.map(l => ({ l, can: l.qty - (back.get(l.variantId) || 0) }))
  const backSum = rows.reduce((a, r) => a + (backQty[r.l.variantId] || 0) * Math.round(r.l.price * ratio * 100) / 100, 0)
  const outSum = out.reduce((a, o) => a + o.qty * o.price, 0)
  const diff = outSum - backSum
  const nBack = Object.values(backQty).reduce((a, b) => a + b, 0)

  const addOut = (vid: string) => {
    const v = c.byId.get(vid)!, p = c.prodById.get(v.productId)!
    const have = c.stock.get(vid) || 0
    const cur = out.find(o => o.variantId === vid)?.qty || 0
    if (cur >= have) return toast('لا توجد قطع أخرى من هذا المقاس', 'err')
    setOut(o => (cur ? o.map(x => (x.variantId === vid ? { ...x, qty: x.qty + 1 } : x)) : [...o, { variantId: vid, qty: 1, price: p.price }]))
    setPicker(null)
  }
  const swapSize = (l: SaleLine) => {
    setBackQty(b => ({ ...b, [l.variantId]: Math.max(1, b[l.variantId] || 0) }))
    setPicker({ prefer: l.productId, color: l.color })
  }
  const confirm = async () => {
    if (!nBack || busy) return toast('اختر قطعة مرتجعة واحدة على الأقل', 'err')
    if (diff > 0 && method === 'credit' && !s.customerId) return toast('الكريدي يحتاج فاتورة باسم زبون', 'err')
    setBusy(true)
    try {
      const r = await returnOrExchange({
        catalog: c, original: s, out, method, reason,
        back: rows.filter(r => backQty[r.l.variantId]).map(r => ({ line: r.l, qty: backQty[r.l.variantId] })),
      })
      setDone(r)
      syncSoon()
    } finally { setBusy(false) }
  }

  return (
    <div className="max-w-5xl mx-auto w-full flex flex-col gap-4">
      <button onClick={() => go('sales/' + s.id)} className="btn-soft h-9 self-start"><ArrowRight size={16} /> الفاتورة #{s.no}</button>
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div><h1 className="h-title">إرجاع / استبدال</h1><p className="text-[13px] text-umber mt-1">الفاتورة الأصلية <b className="num text-ink">#{s.no}</b> · {s.customerName || 'زبون عابر'} · {money(s.total)}</p></div>
        {s.discount > 0 && <span className="pill bg-gold-soft/50 text-gold-deep">القطعة المرتجعة تُحسب بعد تخفيض الفاتورة</span>}
      </div>

      <div className="grid lg:grid-cols-2 gap-4 items-start">
        <div className="card">
          <div className="px-4 py-3 border-b border-stone-line font-semibold flex items-center gap-2"><Undo2 size={17} className="text-out" /> القطع المرتجعة</div>
          {rows.map(({ l, can }) => {
            const p = c.prodById.get(l.productId)
            const q = backQty[l.variantId] || 0
            return (
              <div key={l.variantId} className={`px-4 py-3 border-b border-stone-line last:border-0 ${q ? 'bg-out-bg/40' : ''}`}>
                <div className="flex items-center gap-3">
                  {p ? <ProductImage p={p} className="w-12 h-14 rounded" /> : <div className="w-12 h-14 rounded bg-sc-low" />}
                  <div className="flex-1 min-w-0"><div className="font-medium text-[14px] truncate">{l.name}</div>
                    <div className="text-[12px] text-umber"><span className="pill bg-sc text-ink num">مقاس {l.size}</span> {l.color} · <span className="num">{money(Math.round(l.price * ratio * 100) / 100)}</span></div>
                    {can < l.qty && <div className="text-[11px] text-low-fg">أُرجع منها سابقاً {l.qty - can}</div>}</div>
                  {can > 0 ? (
                    <div className="flex items-center bg-white border border-stone-line rounded h-9">
                      <button className="w-8 h-9 grid place-items-center" onClick={() => setBackQty({ ...backQty, [l.variantId]: Math.max(0, q - 1) })}><Minus size={14} /></button>
                      <span className="w-6 text-center num">{q}</span>
                      <button className="w-8 h-9 grid place-items-center disabled:opacity-30" disabled={q >= can} onClick={() => setBackQty({ ...backQty, [l.variantId]: q + 1 })}><Plus size={14} /></button>
                    </div>
                  ) : <span className="text-[12px] text-umber">أُرجعت</span>}
                </div>
                {can > 0 && p && <button onClick={() => swapSize(l)} className="mt-2 text-[12px] text-gold-deep flex items-center gap-1"><RefreshCw size={13} /> استبدال بمقاس آخر من نفس الموديل</button>}
              </div>
            )
          })}
          <div className="px-4 py-3 bg-sc-low/60">
            <div className="text-[12px] text-muted mb-2">سبب الإرجاع</div>
            <div className="flex flex-wrap gap-1.5">{REASONS.map(r => <button key={r} onClick={() => setReason(r)} className={`${reason === r ? 'chip-on' : 'chip-off'} py-1 text-[12px]`}>{r}</button>)}</div>
          </div>
        </div>

        <div className="flex flex-col gap-4">
          <div className="card">
            <div className="px-4 py-3 border-b border-stone-line font-semibold flex items-center justify-between">
              <span className="flex items-center gap-2"><ArrowLeftRight size={17} className="text-gold" /> القطع البديلة <span className="text-[12px] font-normal text-umber">(اتركها فارغة للإرجاع فقط)</span></span>
              <button onClick={() => setPicker({})} className="btn-line h-9"><Plus size={15} /> إضافة</button>
            </div>
            {out.length === 0 ? <div className="p-5 text-center text-[13px] text-umber">لا قطع بديلة — العملية إرجاع واسترداد</div> : out.map(o => {
              const v = c.byId.get(o.variantId)!, p = c.prodById.get(v.productId)!
              return (
                <div key={o.variantId} className="flex items-center gap-3 px-4 py-3 border-b border-stone-line last:border-0">
                  <ProductImage p={p} className="w-12 h-14 rounded" />
                  <div className="flex-1 min-w-0"><div className="font-medium text-[14px] truncate">{p.name}</div><div className="text-[12px] text-umber"><span className="pill bg-gold-soft/50 text-gold-deep num">مقاس {v.size}</span> {v.color} {o.qty > 1 && <span className="num">×{o.qty}</span>}</div></div>
                  <span className="font-semibold num">{money(o.qty * o.price)}</span>
                  <button onClick={() => setOut(out.filter(x => x.variantId !== o.variantId))} className="text-umber"><X size={16} /></button>
                </div>
              )
            })}
          </div>

          <div className="card p-4 space-y-2 text-[14px]">
            <div className="flex justify-between"><span className="text-muted">قيمة المرتجع ({nBack} قطع)</span><span className="num text-out-fg">-{money(backSum)}</span></div>
            <div className="flex justify-between"><span className="text-muted">قيمة البديل</span><span className="num">+{money(outSum)}</span></div>
            <div className={`flex justify-between items-center rounded-lg p-4 ${diff > 0 ? 'bg-gold-tint border border-gold/40' : diff < 0 ? 'bg-out-bg' : 'bg-sc-low'}`}>
              <div className="font-semibold">{diff > 0 ? 'يدفع الزبون الفرق' : diff < 0 ? 'يُعاد للزبون' : 'لا فرق في السعر'}</div>
              <div className={`text-[28px] font-semibold num ${diff < 0 ? 'text-out-fg' : 'text-ink'}`}>{money(Math.abs(diff))}</div>
            </div>
            {diff > 0 && (
              <div className="grid grid-cols-4 gap-1.5 pt-1">
                {([['cash', 'نقداً'], ['card', 'بطاقة'], ['baridimob', 'بريدي موب'], ['credit', 'كريدي']] as [PayMethod, string][]).map(([k, l]) => (
                  <button key={k} onClick={() => setMethod(k)} className={`h-10 rounded text-[12px] border ${method === k ? 'bg-ink text-white border-ink' : 'border-stone-line'}`}>{l}</button>
                ))}
              </div>
            )}
            {diff < 0 && s.customerId && <div className="text-[12px] text-umber">إن كان على الزبون دين، يُخصم المبلغ منه أولاً والباقي يُعاد نقداً.</div>}
            <button onClick={confirm} disabled={!nBack || busy} className="btn-dark w-full h-13 py-3.5 text-[15px] mt-2 bg-gold-deep hover:bg-[#5a4300]">
              <CheckCircle2 size={18} /> تأكيد {out.length ? 'الاستبدال' : 'الإرجاع'}
            </button>
          </div>
        </div>
      </div>

      <ItemPicker c={c} open={!!picker} preferProduct={picker?.prefer} preferColor={picker?.color} onClose={() => setPicker(null)} onPick={addOut} />
      <Modal open={!!done} onClose={() => go('sales/' + done!.id)} title={done?.kind === 'exchange' ? 'تمّ الاستبدال' : 'تمّ الإرجاع'}>
        {done && <div className="text-center">
          <CheckCircle2 size={50} strokeWidth={1.4} className="mx-auto text-ok mb-2" />
          <div className="text-umber text-[13px]">رقم الوصل <b className="num text-ink">{done.no}</b></div>
          <div className="text-[15px] mt-2">{done.total > 0 ? 'قبض الفرق' : done.total < 0 ? 'أُعيد للزبون' : 'بدون فرق'}</div>
          <div className={`text-[32px] font-semibold num ${done.total < 0 ? 'text-out-fg' : ''}`}>{money(Math.abs(done.paid || done.total))}</div>
          {done.credit < 0 && <div className="text-ok-fg text-[13px]">خُصم من الدين: {money(-done.credit)}</div>}
          <div className="grid grid-cols-2 gap-2 mt-5">
            <button className="btn-dark" onClick={() => printReceipt(done)}><Printer size={17} /> طباعة الوصل</button>
            <button className="btn-line" onClick={() => go('sales/' + done.id)}>عرض الوصل</button>
          </div>
        </div>}
      </Modal>
    </div>
  )
}
