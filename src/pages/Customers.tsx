import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { UserPlus, Search, Phone, Pencil, Wallet, MessageCircle, Users } from 'lucide-react'
import { db, money, localDate, dateOf, syncRole, type Customer } from '../lib/db'
import { currentWho } from '../lib/lock'
import { allBalances, customerBalance, TIERS } from '../lib/shop'
import { Modal, toast, go, Empty, Stat } from '../components/ui'
import { SuggestInput, rank, score } from '../components/Suggest'

function waCust(phone: string, text: string) {
  let d = phone.replace(/\D/g, '')
  if (d.startsWith('0')) d = '213' + d.slice(1)
  return `https://wa.me/${d}?text=${encodeURIComponent(text)}`
}

function EditCustomer({ c, onClose }: { c: Customer | 'new'; onClose: () => void }) {
  const c0 = c === 'new' ? null : c
  const [f, setF] = useState({ name: c0?.name || '', phone: c0?.phone || '', tier: c0?.tier || 'normal', discountPct: String(c0?.discountPct ?? 0), notes: c0?.notes || '' })
  const save = async () => {
    if (!f.name.trim()) return toast('الاسم مطلوب', 'err')
    const rec = { name: f.name.trim(), phone: f.phone.trim(), tier: f.tier as Customer['tier'], discountPct: Math.min(50, Number(f.discountPct) || 0), notes: f.notes }
    if (c0) await db.customers.update(c0.id!, rec)
    else await db.customers.add({ ...rec, createdAt: Date.now() })
    toast('حُفظ الزبون'); onClose()
  }
  return (
    <Modal open onClose={onClose} title={c0 ? 'تعديل الزبون' : 'زبون جديد'} footer={<><button className="btn-line" onClick={onClose}>إلغاء</button><button className="btn-dark" onClick={save}>حفظ</button></>}>
      <div className="grid grid-cols-2 gap-3">
        <div className="col-span-2"><label className="label">الاسم</label><input autoFocus className="field" value={f.name} onChange={e => setF({ ...f, name: e.target.value })} /></div>
        <div className="col-span-2"><label className="label">الهاتف</label><input className="field num" inputMode="tel" value={f.phone} onChange={e => setF({ ...f, phone: e.target.value })} /></div>
        <div><label className="label">الفئة</label><select className="field" value={f.tier} onChange={e => setF({ ...f, tier: e.target.value as Customer['tier'] })}>{Object.entries(TIERS).map(([k, t]) => <option key={k} value={k}>{t.label}</option>)}</select></div>
        <div><label className="label">تخفيض دائم %</label><input className="field num" inputMode="numeric" value={f.discountPct} onChange={e => setF({ ...f, discountPct: e.target.value.replace(/[^\d.]/g, '') })} /></div>
        <div className="col-span-2"><label className="label">ملاحظات (المقاسات المفضلة…)</label><input className="field" value={f.notes} onChange={e => setF({ ...f, notes: e.target.value })} /></div>
      </div>
    </Modal>
  )
}

function CustomerFile({ c, onClose, onEdit }: { c: Customer; onClose: () => void; onEdit: () => void }) {
  const [amount, setAmount] = useState('')
  const data = useLiveQuery(async () => {
    const [sales, pays, balance] = await Promise.all([
      db.sales.where('customerId').equals(c.id!).filter(s => s.status === 'done').toArray(),
      db.custPays.where('customerId').equals(c.id!).toArray(),
      customerBalance(c.id!),
    ])
    const rows = [
      ...sales.map(s => ({ at: s.at, label: `${s.kind === 'sale' ? 'شراء' : s.kind === 'exchange' ? 'استبدال' : 'إرجاع'} #${s.no}`, amount: s.total, credit: s.credit, id: s.id })),
      ...pays.map(p => ({ at: p.at, label: 'دفعة', amount: 0, credit: -p.amount, id: undefined as number | undefined })),
    ].sort((a, b) => b.at - a.at)
    return { rows, balance, spent: sales.reduce((a, s) => a + s.total, 0) }
  }, [c.id])
  if (!data) return null
  const pay = async () => {
    const a = Number(amount)
    if (!(a > 0)) return
    const now = Date.now()
    await db.custPays.add({ customerId: c.id!, amount: Math.min(a, data.balance), method: 'cash', at: now, date: localDate(now), by: currentWho() || undefined, device: syncRole.device })
    setAmount(''); toast('سُجّلت الدفعة')
  }
  return (
    <Modal open onClose={onClose} title={c.name}>
      <div className="flex items-center gap-2 mb-4 flex-wrap">
        {c.tier !== 'normal' && <span className={`pill ${TIERS[c.tier].cls}`}>{TIERS[c.tier].label}</span>}
        {c.discountPct > 0 && <span className="pill bg-gold-tint text-gold-text">تخفيض {c.discountPct}%</span>}
        {c.phone && <a href={`tel:${c.phone}`} className="pill bg-sc text-ink num"><Phone size={11} /> {c.phone}</a>}
        <button onClick={onEdit} className="ms-auto text-[13px] text-gold-deep flex items-center gap-1"><Pencil size={13} /> تعديل</button>
      </div>
      {c.notes && <div className="text-[13px] bg-sc-low rounded p-3 mb-4">{c.notes}</div>}
      <div className="grid grid-cols-2 gap-2 mb-4">
        <div className="rounded-lg bg-sc-low p-3"><div className="text-[12px] text-muted">مجموع المشتريات</div><div className="font-semibold num text-[18px]">{money(data.spent)}</div></div>
        <div className={`rounded-lg p-3 ${data.balance > 0 ? 'bg-out-bg' : 'bg-ok-bg'}`}><div className="text-[12px] text-muted">الدين الحالي</div><div className={`font-semibold num text-[18px] ${data.balance > 0 ? 'text-out-fg' : 'text-ok-fg'}`}>{money(data.balance)}</div></div>
      </div>
      {data.balance > 0 && (
        <div className="flex gap-2 mb-4">
          <input className="field num" inputMode="numeric" placeholder="مبلغ الدفعة" value={amount} onChange={e => setAmount(e.target.value.replace(/[^\d]/g, ''))} />
          <button className="btn-dark shrink-0" onClick={pay}><Wallet size={16} /> تسجيل دفعة</button>
          {c.phone && <a className="btn-line shrink-0 w-11 px-0" title="تذكير بواتساب" target="_blank" rel="noreferrer" href={waCust(c.phone, `السلام عليكم ${c.name}، نذكّركم بأن المبلغ المتبقي في حسابكم هو ${data.balance} دج. شكراً لكم.`)}><MessageCircle size={17} /></a>}
        </div>
      )}
      <div className="text-[13px] font-semibold mb-2">السجل</div>
      {data.rows.length === 0 && <div className="text-[13px] text-umber py-4 text-center">لا عمليات بعد</div>}
      {data.rows.map((r, i) => (
        <button key={i} disabled={!r.id} onClick={() => r.id && go('sales/' + r.id)} className="w-full flex items-center gap-3 py-2 border-b border-stone-line last:border-0 text-[13px] text-start">
          <div className="flex-1"><div>{r.label}</div><div className="text-[11px] text-umber num">{dateOf(r.at)}</div></div>
          {r.amount !== 0 && <span className="num">{money(r.amount)}</span>}
          {r.credit !== 0 && <span className={`num text-[12px] w-24 text-end ${r.credit > 0 ? 'text-out-fg' : 'text-ok-fg'}`}>{r.credit > 0 ? '+دين ' : 'تسديد '}{money(Math.abs(r.credit))}</span>}
        </button>
      ))}
    </Modal>
  )
}

export default function Customers() {
  const [q, setQ] = useState('')
  const [edit, setEdit] = useState<Customer | 'new' | null>(null)
  const [file, setFile] = useState<Customer | null>(null)
  const [debtOnly, setDebtOnly] = useState(false)
  const list = useLiveQuery(() => db.customers.toArray(), []) || []
  const bal = useLiveQuery(allBalances, []) || new Map<string, number>()
  const totalDebt = [...bal.values()].filter(v => v > 0).reduce((a, b) => a + b, 0)
  const shown = list
    .filter(c => (!q.trim() || score(q, [{ text: c.name }]) >= 0 || c.phone.replace(/\s/g, '').includes(q.replace(/\s/g, ''))) && (!debtOnly || (bal.get(c.id!) || 0) > 0))
    .sort((a, b) => (bal.get(b.id!) || 0) - (bal.get(a.id!) || 0) || a.name.localeCompare(b.name, 'ar'))

  return (
    <div className="flex flex-col gap-4 max-w-4xl mx-auto w-full">
      <div className="flex items-center justify-between"><h1 className="h-title">الزبائن والكريدي</h1><button className="btn-dark" onClick={() => setEdit('new')}><UserPlus size={17} /> زبون جديد</button></div>
      <div className="grid grid-cols-2 gap-3">
        <Stat icon={<Users size={18} />} label="عدد الزبائن" value={list.length} foot={`${list.filter(c => c.tier !== 'normal').length} من فئة VIP`} />
        <Stat icon={<Wallet size={18} />} label="مجموع الديون" value={<span className={totalDebt ? 'text-out-fg' : ''}>{money(totalDebt)}</span>} foot={`${[...bal.values()].filter(v => v > 0).length} زبون عليه دين`} />
      </div>
      <div className="flex gap-2">
        <div className="relative flex-1"><Search size={17} className="absolute start-3 top-1/2 -translate-y-1/2 text-umber" /><SuggestInput className="field ps-10 bg-white border-stone-line" placeholder="ابحث بالاسم أو الهاتف" value={q} onChange={setQ}
          options={rank(list, q, x => [{ text: x.name }, { text: x.phone.replace(/\s/g, ''), code: true }], x => x.name).map(x => ({ key: x.id!, title: x.name, sub: x.phone + ((bal.get(x.id!) || 0) > 0 ? ` · دين ${money(bal.get(x.id!) || 0)}` : ''), lead: <span className="w-8 h-8 rounded-full grid place-items-center bg-sc text-[13px] font-semibold shrink-0">{x.name[0]}</span> }))}
          onPick={id => { const x = list.find(y => y.id === id); if (x) setFile(x) }} /></div>
        <button onClick={() => setDebtOnly(!debtOnly)} className={debtOnly ? 'chip-on' : 'chip-off'}>عليهم دين</button>
      </div>
      {shown.length === 0 ? <Empty icon={<Users size={22} />} title="لا زبائن" /> : (
        <div className="card divide-y divide-stone-line">
          {shown.map(c => { const b = bal.get(c.id!) || 0; return (
            <button key={c.id} onClick={() => setFile(c)} className="w-full flex items-center gap-3 p-4 text-start hover:bg-sc-low/50">
              <span className={`w-11 h-11 rounded-full grid place-items-center font-semibold ${c.tier === 'normal' ? 'bg-sc' : 'bg-gold-soft text-gold-deep'}`}>{c.name[0]}</span>
              <div className="flex-1 min-w-0"><div className="font-medium flex items-center gap-2">{c.name}{c.tier !== 'normal' && <span className={`pill ${TIERS[c.tier].cls}`}>{TIERS[c.tier].label}</span>}</div><div className="text-[12px] text-umber num">{c.phone}{c.discountPct ? ` · تخفيض ${c.discountPct}%` : ''}</div></div>
              {b > 0 && <span className="pill bg-out-bg text-out-fg num">دين {money(b)}</span>}
            </button>) })}
        </div>
      )}
      {edit && <EditCustomer c={edit} onClose={() => setEdit(null)} />}
      {file && <CustomerFile c={list.find(x => x.id === file.id) || file} onClose={() => setFile(null)} onEdit={() => { setEdit(file); setFile(null) }} />}
    </div>
  )
}
