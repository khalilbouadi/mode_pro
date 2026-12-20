import { useMemo, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Truck, Plus, Search, PackagePlus, Wallet, Undo2, Ban, Phone, X, Boxes } from 'lucide-react'
import { db, money, dateOf, type ID, type Purchase, type PurchaseLine, type Supplier, type Product } from '../lib/db'
import { useCatalog, type Catalog, findByCode } from '../lib/shop'
import { savePurchase, voidPurchase, supplierBalances, paySupplier } from '../lib/biz'
import { normCode } from '../lib/scanner'
import { Modal, toast, Empty, Stat, ProductImage, ask } from '../components/ui'
import { rank } from '../components/Suggest'
import { Editor } from './Stock'

/* ───────── إدخال الكميات بمصفوفة المقاسات ───────── */

function MatrixEntry({ c, p, onAdd, onClose, mode }: { c: Catalog; p: Product; onAdd: (lines: PurchaseLine[]) => void; onClose: () => void; mode: 'purchase' | 'return' }) {
  const [qty, setQty] = useState<Record<ID, number>>({})
  const [cost, setCost] = useState(String(p.cost || ''))
  const colors = p.colors.length ? p.colors.map(x => x.name) : ['']
  const v = (size: string, color: string) => (c.byProduct.get(p.id!) || []).find(x => x.size === size && x.color === color)
  const total = Object.values(qty).reduce((a, b) => a + b, 0)
  const add = () => {
    const k = Number(cost) || 0
    const lines: PurchaseLine[] = Object.entries(qty).filter(([, q]) => q > 0).map(([vid, q]) => {
      const vv = c.byId.get(vid)!
      return { variantId: vid, productId: p.id!, name: p.name, size: vv.size, color: vv.color, qty: q, cost: k }
    })
    if (!lines.length) return toast('أدخل كمية لمقاس واحد على الأقل', 'err')
    onAdd(lines)
  }
  return (
    <Modal open onClose={onClose} wide title={p.name}
      footer={<><button className="btn-line" onClick={onClose}>إلغاء</button><button className="btn-dark" onClick={add}><Plus size={16} /> إضافة {total} قطعة</button></>}>
      <div className="flex items-center gap-3 mb-4">
        <ProductImage p={p} className="w-14 h-16 rounded" />
        <div className="flex-1"><div className="text-[12px] text-umber">{p.category} · {p.sku}</div><div className="text-[13px]">سعر البيع: <b className="num">{money(p.price)}</b></div></div>
        <div className="w-40"><label className="label">سعر شراء القطعة</label><input className="field num" inputMode="numeric" value={cost} onChange={e => setCost(e.target.value.replace(/[^\d.]/g, ''))} /></div>
      </div>
      <div className="overflow-x-auto rounded-lg border border-stone-line">
        <table className="w-full text-[13px]">
          <thead className="bg-sc-low"><tr><th className="p-2 text-start font-medium text-muted">اللون</th>{p.sizes.map(s => <th key={s} className="p-2 font-medium num">{s}</th>)}</tr></thead>
          <tbody>{colors.map(cn => (
            <tr key={cn} className="border-t border-stone-line"><td className="p-2 whitespace-nowrap">{cn || '—'}</td>
              {p.sizes.map(s => {
                const vv = v(s, cn)
                if (!vv) return <td key={s} />
                const have = c.stock.get(vv.id!) || 0
                return <td key={s} className="p-1 text-center">
                  <input className="w-full min-w-12 h-9 rounded bg-sc-low text-center num outline-none focus:bg-white focus:shadow-[0_0_0_1.5px_#0284C7]" inputMode="numeric" placeholder="0"
                    value={qty[vv.id!] || ''} onChange={e => setQty({ ...qty, [vv.id!]: Math.min(mode === 'return' ? Math.max(0, have) : 99999, Number(e.target.value.replace(/[^\d]/g, ''))) })} />
                  <div className="text-[10px] text-umber num mt-0.5">لديك {have}</div>
                </td>
              })}</tr>))}</tbody>
        </table>
      </div>
      {mode === 'purchase' && <div className="text-[12px] text-umber mt-2">يُحدَّث سعر الشراء بالمتوسط المرجّح بين المخزون الحالي والكمية الجديدة.</div>}
    </Modal>
  )
}

/* ───────── وصل استلام / إرجاع ───────── */

function NewPurchase({ c, supplier, mode, onClose }: { c: Catalog; supplier?: Supplier; mode: 'purchase' | 'return'; onClose: () => void }) {
  const suppliers = useLiveQuery(() => db.suppliers.orderBy('name').toArray(), []) || []
  const [sid, setSid] = useState<ID | undefined>(supplier?.id)
  const [lines, setLines] = useState<PurchaseLine[]>([])
  const [q, setQ] = useState('')
  const [pick, setPick] = useState<Product | null>(null)
  const [paid, setPaid] = useState('')
  const [note, setNote] = useState('')
  const [newProd, setNewProd] = useState(false)
  const [busy, setBusy] = useState(false)
  const total = lines.reduce((a, l) => a + l.qty * l.cost, 0)
  const found = q.trim() ? rank(c.products, q, p => [{ text: p.name }, { text: p.sku, code: true }, { text: p.category }, { text: p.material }], p => p.name, 8) : []
  const add = (ls: PurchaseLine[]) => {
    setLines(cur => {
      const out = [...cur]
      for (const l of ls) {
        const i = out.findIndex(x => x.variantId === l.variantId && x.cost === l.cost)
        if (i >= 0) out[i] = { ...out[i], qty: out[i].qty + l.qty }
        else out.push(l)
      }
      return out
    })
    setPick(null); setQ('')
  }
  const scan = (e: React.FormEvent) => {
    e.preventDefault()
    const v = findByCode(c, normCode(q))
    const p = v && c.prodById.get(v.productId)
    if (p) setPick(p)
  }
  const save = async () => {
    if (!sid) return toast('اختر المورّد', 'err')
    if (!lines.length) return toast('أضف قطعاً', 'err')
    setBusy(true)
    try {
      const r = await savePurchase({ supplierId: sid, lines, paid: paid === '' ? total : Number(paid), note, kind: mode })
      toast(`${mode === 'return' ? 'سُجّل الإرجاع' : 'سُجّل الوصل'} ${r.no}`)
      onClose()
    } finally { setBusy(false) }
  }
  return (
    <Modal open onClose={onClose} wide title={mode === 'return' ? 'إرجاع سلع للمورّد' : 'وصل استلام سلع'}
      footer={<><button className="btn-line" onClick={onClose}>إلغاء</button><button className="btn-dark min-w-40" disabled={busy} onClick={save}>حفظ الوصل</button></>}>
      <div className="grid sm:grid-cols-2 gap-3 mb-4">
        <div><label className="label">المورّد</label>
          <select className="field" value={sid || ''} onChange={e => setSid(e.target.value || undefined)}>
            <option value="">اختر…</option>{suppliers.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select></div>
        <div><label className="label">ملاحظة (رقم فاتورة المورّد…)</label><input className="field" value={note} onChange={e => setNote(e.target.value)} /></div>
      </div>
      <form onSubmit={scan} className="relative">
        <Search size={17} className="absolute start-3 top-3 text-umber" />
        <input className="field ps-10" placeholder="ابحث عن القطعة بالاسم أو المرجع، أو امسح باركودها" value={q} onChange={e => setQ(e.target.value)} />
        {found.length > 0 && (
          <div className="absolute z-10 inset-x-0 top-12 card p-1 max-h-72 overflow-y-auto">
            {found.map(p => <button type="button" key={p.id} onClick={() => setPick(p)} className="w-full flex items-center gap-3 p-2 rounded hover:bg-sc-low text-start">
              <ProductImage p={p} className="w-10 h-11 rounded" /><div className="flex-1"><div className="text-[14px] font-medium">{p.name}</div><div className="text-[11px] text-umber num">{p.sku} · {p.sizes.join(' ')}</div></div></button>)}
          </div>
        )}
      </form>
      {mode === 'purchase' && <button onClick={() => setNewProd(true)} className="text-[13px] text-gold-deep mt-2 flex items-center gap-1"><PackagePlus size={14} /> قطعة جديدة غير موجودة؟ أضفها أولاً</button>}

      <div className="mt-4 rounded-lg border border-stone-line">
        {lines.length === 0 ? <div className="p-6 text-center text-[13px] text-umber">لا قطع بعد</div> : lines.map((l, i) => (
          <div key={i} className="flex items-center gap-3 px-3 py-2 border-b border-stone-line last:border-0 text-[13px]">
            <div className="flex-1 min-w-0"><div className="font-medium truncate">{l.name}</div><div className="text-umber"><span className="pill bg-sc text-ink num">{l.size}</span> {l.color}</div></div>
            <span className="num">{l.qty} × {money(l.cost)}</span>
            <b className="num w-24 text-end">{money(l.qty * l.cost)}</b>
            <button onClick={() => setLines(lines.filter((_, j) => j !== i))} className="text-umber"><X size={15} /></button>
          </div>
        ))}
      </div>
      <div className="flex flex-wrap items-end justify-between gap-3 mt-4">
        <div className="w-48"><label className="label">{mode === 'return' ? 'المسترد نقداً الآن' : 'المدفوع الآن من الصندوق'}</label>
          <input className="field num" inputMode="numeric" placeholder={String(total)} value={paid} onChange={e => setPaid(e.target.value.replace(/[^\d.]/g, ''))} /></div>
        <div className="text-end">
          <div className="text-[13px] text-muted">المجموع ({lines.reduce((a, l) => a + l.qty, 0)} قطعة)</div>
          <div className="text-[26px] font-semibold num">{money(total)}</div>
          {paid !== '' && Number(paid) < total && <div className="text-[12px] text-out-fg">{mode === 'return' ? 'يُخصم من دين المورّد' : 'يبقى ديناً للمورّد'}: {money(total - Number(paid))}</div>}
        </div>
      </div>
      {pick && <MatrixEntry c={c} p={pick} mode={mode} onAdd={add} onClose={() => setPick(null)} />}
      {newProd && <Editor c={c} product="new" onClose={() => setNewProd(false)} />}
    </Modal>
  )
}

/* ───────── ملف المورّد ───────── */

function SupplierForm({ s, onClose }: { s: Supplier | 'new'; onClose: () => void }) {
  const s0 = s === 'new' ? null : s
  const [f, setF] = useState({ name: s0?.name || '', phone: s0?.phone || '', address: s0?.address || '' })
  const save = async () => {
    if (!f.name.trim()) return toast('الاسم مطلوب', 'err')
    if (s0) await db.suppliers.update(s0.id!, f)
    else await db.suppliers.add({ ...f, createdAt: Date.now() })
    onClose()
  }
  return (
    <Modal open onClose={onClose} title={s0 ? 'تعديل المورّد' : 'مورّد جديد'} footer={<><button className="btn-line" onClick={onClose}>إلغاء</button><button className="btn-dark" onClick={save}>حفظ</button></>}>
      <div className="space-y-3">
        <div><label className="label">الاسم</label><input autoFocus className="field" value={f.name} onChange={e => setF({ ...f, name: e.target.value })} /></div>
        <div><label className="label">الهاتف</label><input className="field num" value={f.phone} onChange={e => setF({ ...f, phone: e.target.value })} /></div>
        <div><label className="label">العنوان</label><input className="field" value={f.address} onChange={e => setF({ ...f, address: e.target.value })} /></div>
      </div>
    </Modal>
  )
}

function PurchaseView({ p, onClose }: { p: Purchase; onClose: () => void }) {
  const doVoid = async () => {
    if (!(await ask(`إلغاء ${p.no}؟ تُعكس الكميات في المخزون.`, true))) return
    await voidPurchase(p); toast('أُلغي الوصل'); onClose()
  }
  return (
    <Modal open onClose={onClose} title={`${p.kind === 'return' ? 'إرجاع' : 'وصل'} ${p.no}`}>
      <div className="text-[13px] text-umber mb-3">{p.supplierName} · {dateOf(p.at)} {p.by && `· ${p.by}`} {p.status === 'void' && <span className="pill bg-sc text-muted">ملغى</span>}</div>
      {p.lines.map((l, i) => <div key={i} className="flex justify-between py-1.5 border-b border-stone-line text-[13px]"><span>{l.name} <b className="num">{l.size}</b> {l.color}</span><span className="num">{l.qty} × {money(l.cost)}</span></div>)}
      <div className="flex justify-between mt-3 font-semibold"><span>المجموع</span><span className="num">{money(Math.abs(p.total))}</span></div>
      <div className="flex justify-between text-[13px] text-muted"><span>{p.kind === 'return' ? 'المسترد نقداً' : 'المدفوع'}</span><span className="num">{money(Math.abs(p.paid))}</span></div>
      {p.note && <div className="text-[13px] mt-2">{p.note}</div>}
      {p.status === 'done' && <button onClick={doVoid} className="text-[13px] text-out-fg mt-4 flex items-center gap-1"><Ban size={14} /> إلغاء الوصل</button>}
    </Modal>
  )
}

function SupplierFile({ c, s, onClose }: { c: Catalog; s: Supplier; onClose: () => void }) {
  const [amount, setAmount] = useState('')
  const [mode, setMode] = useState<'purchase' | 'return' | null>(null)
  const [view, setView] = useState<Purchase | null>(null)
  const [edit, setEdit] = useState(false)
  const data = useLiveQuery(async () => {
    const [ps, pays, bal] = await Promise.all([db.purchases.where('supplierId').equals(s.id!).toArray(), db.supPays.where('supplierId').equals(s.id!).toArray(), supplierBalances()])
    const rows = [
      ...ps.map(p => ({ at: p.at, p, label: `${p.kind === 'return' ? 'إرجاع' : 'وصل'} ${p.no}`, amount: p.total, paid: p.paid })),
      ...pays.map(x => ({ at: x.at, p: undefined as Purchase | undefined, label: 'دفعة' + (x.note ? ` — ${x.note}` : ''), amount: 0, paid: x.amount })),
    ].sort((a, b) => b.at - a.at)
    return { rows, bal: bal.get(s.id!) || 0 }
  }, [s.id])
  if (!data) return null
  const pay = async () => {
    const a = Number(amount)
    if (!(a > 0)) return
    await paySupplier(s.id!, a); setAmount(''); toast('سُجّلت الدفعة')
  }
  return (
    <Modal open onClose={onClose} wide title={s.name}>
      <div className="flex flex-wrap items-center gap-2 mb-4">
        {s.phone && <span className="pill bg-sc text-ink num"><Phone size={11} /> {s.phone}</span>}
        {s.address && <span className="text-[12px] text-umber">{s.address}</span>}
        <button className="ms-auto text-[13px] text-gold-deep" onClick={() => setEdit(true)}>تعديل</button>
      </div>
      <div className="grid sm:grid-cols-3 gap-2 mb-4">
        <div className={`rounded-lg p-3 ${data.bal > 0 ? 'bg-out-bg' : 'bg-ok-bg'}`}><div className="text-[12px] text-muted">المستحق للمورّد</div><div className={`font-semibold num text-[20px] ${data.bal > 0 ? 'text-out-fg' : 'text-ok-fg'}`}>{money(data.bal)}</div></div>
        <button className="btn-dark h-auto" onClick={() => setMode('purchase')}><PackagePlus size={17} /> وصل استلام</button>
        <button className="btn-line h-auto" onClick={() => setMode('return')}><Undo2 size={17} /> إرجاع سلع</button>
      </div>
      {data.bal > 0 && <div className="flex gap-2 mb-4"><input className="field num" inputMode="numeric" placeholder="مبلغ الدفعة للمورّد" value={amount} onChange={e => setAmount(e.target.value.replace(/[^\d]/g, ''))} /><button className="btn-dark shrink-0" onClick={pay}><Wallet size={16} /> تسجيل دفعة</button></div>}
      {data.rows.length === 0 && <div className="text-center text-[13px] text-umber py-6">لا عمليات بعد</div>}
      {data.rows.map((r, i) => (
        <button key={i} disabled={!r.p} onClick={() => r.p && setView(r.p)} className={`w-full flex items-center gap-3 py-2.5 border-b border-stone-line last:border-0 text-[13px] text-start ${r.p?.status === 'void' ? 'opacity-50 line-through' : ''}`}>
          <div className="flex-1"><div>{r.label}</div><div className="text-[11px] text-umber num">{dateOf(r.at)}</div></div>
          {r.amount !== 0 && <span className={`num ${r.amount < 0 ? 'text-ok-fg' : ''}`}>{money(r.amount)}</span>}
          <span className="num text-[12px] text-umber w-28 text-end">{r.paid ? `دُفع ${money(r.paid)}` : ''}</span>
        </button>
      ))}
      {mode && <NewPurchase c={c} supplier={s} mode={mode} onClose={() => setMode(null)} />}
      {view && <PurchaseView p={view} onClose={() => setView(null)} />}
      {edit && <SupplierForm s={s} onClose={() => setEdit(false)} />}
    </Modal>
  )
}

/* ───────── الصفحة ───────── */

export default function Suppliers() {
  const c = useCatalog()
  const [q, setQ] = useState('')
  const [form, setForm] = useState<Supplier | 'new' | null>(null)
  const [file, setFile] = useState<Supplier | null>(null)
  const [newP, setNewP] = useState(false)
  const [view, setView] = useState<Purchase | null>(null)
  const list = useLiveQuery(() => db.suppliers.toArray(), []) || []
  const bal = useLiveQuery(supplierBalances, []) || new Map()
  const recent = useLiveQuery(() => db.purchases.orderBy('at').reverse().limit(15).toArray(), []) || []
  const month = useMemo(() => {
    const m = new Date().toISOString().slice(0, 7)
    return recent.filter(p => p.status === 'done' && p.date.startsWith(m) && p.kind === 'purchase').reduce((a, p) => a + p.total, 0)
  }, [recent])
  if (!c) return null
  const debt = [...bal.values()].filter((v: number) => v > 0).reduce((a: number, b: number) => a + b, 0)
  const shown = list.filter(s => !q || s.name.includes(q) || s.phone.includes(q)).sort((a, b) => (bal.get(b.id!) || 0) - (bal.get(a.id!) || 0))

  return (
    <div className="flex flex-col gap-4 max-w-5xl mx-auto w-full">
      <div className="flex flex-wrap items-center justify-between gap-2"><h1 className="h-title">المورّدون والمشتريات</h1>
        <div className="flex gap-2"><button className="btn-line" onClick={() => setForm('new')}><Plus size={16} /> مورّد</button><button className="btn-dark" disabled={!list.length} onClick={() => setNewP(true)}><PackagePlus size={16} /> وصل استلام</button></div></div>
      <div className="grid grid-cols-2 gap-3">
        <Stat icon={<Wallet size={18} />} label="المستحق للمورّدين" value={<span className={debt ? 'text-out-fg' : ''}>{money(debt)}</span>} foot={`${list.length} مورّد`} />
        <Stat icon={<Boxes size={18} />} label="مشتريات (آخر الوصولات هذا الشهر)" value={money(month)} />
      </div>
      <div className="grid lg:grid-cols-2 gap-4 items-start">
        <div className="card">
          <div className="p-3 border-b border-stone-line relative"><Search size={16} className="absolute start-6 top-1/2 -translate-y-1/2 text-umber" /><input className="field ps-10" placeholder="ابحث عن مورّد" value={q} onChange={e => setQ(e.target.value)} /></div>
          {shown.length === 0 ? <Empty icon={<Truck size={22} />} title="لا مورّدين" hint="أضف أول مورّد لتسجيل وصولات الاستلام" /> : shown.map(s => {
            const b = bal.get(s.id!) || 0
            return <button key={s.id} onClick={() => setFile(s)} className="w-full flex items-center gap-3 p-4 border-b border-stone-line last:border-0 hover:bg-sc-low/50 text-start">
              <span className="w-10 h-10 rounded-full bg-sc grid place-items-center"><Truck size={17} /></span>
              <div className="flex-1"><div className="font-medium">{s.name}</div><div className="text-[12px] text-umber num">{s.phone}</div></div>
              {b > 0 && <span className="pill bg-out-bg text-out-fg num">{money(b)}</span>}
            </button>
          })}
        </div>
        <div className="card">
          <div className="px-4 py-3 border-b border-stone-line font-semibold">آخر الوصولات</div>
          {recent.length === 0 ? <div className="p-6 text-center text-[13px] text-umber">لا وصولات بعد</div> : recent.map(p => (
            <button key={p.id} onClick={() => setView(p)} className={`w-full flex items-center gap-3 px-4 py-3 border-b border-stone-line last:border-0 text-start text-[13px] ${p.status === 'void' ? 'opacity-50' : ''}`}>
              {p.kind === 'return' ? <Undo2 size={16} className="text-ok" /> : <PackagePlus size={16} />}
              <div className="flex-1"><div className="font-medium">{p.no} · {p.supplierName}</div><div className="text-[11px] text-umber">{dateOf(p.at)} · {p.lines.reduce((a, l) => a + l.qty, 0)} قطعة</div></div>
              <span className="num font-semibold">{money(p.total)}</span>
            </button>
          ))}
        </div>
      </div>
      {form && <SupplierForm s={form} onClose={() => setForm(null)} />}
      {file && <SupplierFile c={c} s={list.find(x => x.id === file.id) || file} onClose={() => setFile(null)} />}
      {newP && <NewPurchase c={c} mode="purchase" onClose={() => setNewP(false)} />}
      {view && <PurchaseView p={view} onClose={() => setView(null)} />}
    </div>
  )
}

