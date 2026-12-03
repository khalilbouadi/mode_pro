import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Plus, Receipt, Trash2 } from 'lucide-react'
import { db, money, localDate, dateOf, syncRole } from '../lib/db'
import { EXPENSE_CATS } from '../lib/biz'
import { currentWho, audit } from '../lib/lock'
import { Modal, toast, Empty, Stat, ask } from '../components/ui'

export default function Expenses() {
  const month = localDate().slice(0, 7)
  const [m, setM] = useState(month)
  const [open, setOpen] = useState(false)
  const [f, setF] = useState({ category: EXPENSE_CATS[0], amount: '', note: '', fromDrawer: true, date: localDate() })
  const list = useLiveQuery(() => db.expenses.where('date').startsWith(m).reverse().sortBy('at'), [m]) || []
  const total = list.reduce((a, e) => a + e.amount, 0)
  const byCat = new Map<string, number>()
  list.forEach(e => byCat.set(e.category, (byCat.get(e.category) || 0) + e.amount))

  const save = async () => {
    const amount = Number(f.amount)
    if (!(amount > 0)) return toast('أدخل المبلغ', 'err')
    const [y, mo, d] = f.date.split('-').map(Number)
    const at = f.date === localDate() ? Date.now() : new Date(y, mo - 1, d, 12).getTime()
    await db.expenses.add({ category: f.category, amount, note: f.note, fromDrawer: f.fromDrawer, at, date: f.date, by: currentWho() || undefined, device: syncRole.device })
    toast('سُجّل المصروف'); setOpen(false); setF({ ...f, amount: '', note: '' })
  }
  const months = Array.from({ length: 12 }, (_, i) => { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - i); return d.toISOString().slice(0, 7) })

  return (
    <div className="flex flex-col gap-4 max-w-4xl mx-auto w-full">
      <div className="flex items-center justify-between"><h1 className="h-title">المصاريف</h1><button className="btn-dark" onClick={() => setOpen(true)}><Plus size={16} /> مصروف جديد</button></div>
      <div className="flex gap-2 items-center">
        <select className="field w-44 bg-white border-stone-line" value={m} onChange={e => setM(e.target.value)}>{months.map(x => <option key={x} value={x}>{x}</option>)}</select>
      </div>
      <div className="grid sm:grid-cols-2 gap-3">
        <Stat icon={<Receipt size={18} />} label="مجموع مصاريف الشهر" value={money(total)} foot={`${list.length} عملية`} />
        <div className="card p-4 space-y-1.5">
          {[...byCat].sort((a, b) => b[1] - a[1]).map(([k, v]) => (
            <div key={k} className="text-[13px]"><div className="flex justify-between"><span>{k}</span><span className="num">{money(v)}</span></div>
              <div className="h-1.5 rounded-full bg-sc-low mt-1"><div className="h-full rounded-full bg-gold" style={{ width: `${(v / (total || 1)) * 100}%` }} /></div></div>
          ))}
          {!byCat.size && <div className="text-[13px] text-umber text-center py-4">لا مصاريف هذا الشهر</div>}
        </div>
      </div>
      {list.length === 0 ? <Empty icon={<Receipt size={22} />} title="لا مصاريف" hint="الكراء، الكهرباء، الأجور، النقل…" /> : (
        <div className="card divide-y divide-stone-line">
          {list.map(e => (
            <div key={e.id} className="flex items-center gap-3 p-4 text-[14px]">
              <div className="flex-1"><div className="font-medium">{e.category}{e.note && <span className="text-umber font-normal"> — {e.note}</span>}</div>
                <div className="text-[12px] text-umber">{dateOf(e.at)}{e.fromDrawer ? ' · من الصندوق' : ''}{e.by ? ` · ${e.by}` : ''}</div></div>
              <span className="font-semibold num">{money(e.amount)}</span>
              <button className="text-umber hover:text-out" onClick={async () => { if (await ask(`حذف مصروف ${e.category} (${e.amount} دج)؟`, true)) { await db.expenses.update(e.id!, { amount: 0, note: (e.note || '') + ' (محذوف)' }); await audit('void', `حذف مصروف ${e.category} ${e.amount} دج`) } }}><Trash2 size={15} /></button>
            </div>
          ))}
        </div>
      )}
      <Modal open={open} onClose={() => setOpen(false)} title="مصروف جديد" footer={<><button className="btn-line" onClick={() => setOpen(false)}>إلغاء</button><button className="btn-dark" onClick={save}>حفظ</button></>}>
        <div className="grid grid-cols-2 gap-3">
          <div className="col-span-2"><label className="label">النوع</label><div className="flex flex-wrap gap-1.5">{EXPENSE_CATS.map(c => <button key={c} onClick={() => setF({ ...f, category: c })} className={`${f.category === c ? 'chip-on' : 'chip-off'} py-1 text-[12px]`}>{c}</button>)}</div></div>
          <div><label className="label">المبلغ (دج)</label><input autoFocus className="field num" inputMode="numeric" value={f.amount} onChange={e => setF({ ...f, amount: e.target.value.replace(/[^\d.]/g, '') })} /></div>
          <div><label className="label">التاريخ</label><input type="date" className="field num" value={f.date} onChange={e => setF({ ...f, date: e.target.value })} /></div>
          <div className="col-span-2"><label className="label">ملاحظة</label><input className="field" value={f.note} onChange={e => setF({ ...f, note: e.target.value })} /></div>
          <label className="col-span-2 flex items-center gap-2 text-[14px]"><input type="checkbox" className="accent-[#0284C7] w-4 h-4" checked={f.fromDrawer} onChange={e => setF({ ...f, fromDrawer: e.target.checked })} /> دُفع نقداً من صندوق المحل</label>
        </div>
      </Modal>
    </div>
  )
}
