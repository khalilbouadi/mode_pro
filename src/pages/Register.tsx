import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Landmark, ArrowDownToLine, ArrowUpFromLine, Lock, Printer, History } from 'lucide-react'
import { db, money, dateOf, timeOf, syncRole, type Closing } from '../lib/db'
import { drawerNow, cashMove, closeDrawer } from '../lib/biz'
import { printClosing } from '../lib/print'
import { Modal, toast } from '../components/ui'

export default function Register() {
  const d = useLiveQuery(drawerNow, [])
  const history = useLiveQuery(() => db.closings.orderBy('at').reverse().limit(30).toArray(), []) || []
  const [move, setMove] = useState<1 | -1 | null>(null)
  const [mv, setMv] = useState({ amount: '', reason: '' })
  const [closing, setClosing] = useState(false)
  const [counted, setCounted] = useState('')
  const [note, setNote] = useState('')
  const [done, setDone] = useState<Closing | null>(null)
  const [opening, setOpening] = useState(false)
  const [op, setOp] = useState('')
  if (!d) return null
  const c = Number(counted)
  const rows: [string, number, string?][] = [
    ['رصيد البداية', d.opening],
    ['مبيعات نقداً', d.cashSales, '+'],
    ['دفعات الزبائن (كريدي)', d.custPays, '+'],
    ['إدخال نقود', d.cashIn, '+'],
    ['مبالغ مُعادة للزبائن', d.refunds, '−'],
    ['مصاريف من الصندوق', d.expenses, '−'],
    ['دفعات للمورّدين', d.supPays, '−'],
    ['إخراج نقود', d.cashOut, '−'],
  ]
  const saveMove = async () => {
    const a = Number(mv.amount)
    if (!(a > 0) || !move) return
    await cashMove(move * a, mv.reason || (move > 0 ? 'إدخال' : 'إخراج'))
    setMove(null); setMv({ amount: '', reason: '' }); toast('سُجّلت الحركة')
  }
  const doClose = async () => {
    if (counted === '') return toast('أدخل المبلغ المعدود', 'err')
    const z = await closeDrawer(c, note)
    setClosing(false); setCounted(''); setNote(''); setDone(z); printClosing(z)
  }
  return (
    <div className="flex flex-col gap-4 max-w-4xl mx-auto w-full">
      <div className="flex items-center justify-between"><h1 className="h-title">الصندوق</h1>
        <span className="text-[12px] text-umber">منذ {d.from ? `${dateOf(d.from)} ${timeOf(d.from)}` : 'أول تشغيل'} · هذا الجهاز</span></div>
      <div className="rounded-xl bg-ink text-white p-5 shadow-lift">
        <div className="text-[13px] text-white/60 flex items-center gap-1.5"><Landmark size={14} /> المتوقع في الصندوق الآن</div>
        <div className="text-[38px] font-semibold num tracking-tight">{money(d.expected)}</div>
        <div className="grid grid-cols-3 gap-2 mt-3 text-[12px]">
          <div className="rounded-lg bg-white/[0.07] p-2.5"><div className="text-white/60">صافي المبيعات</div><div className="font-semibold num text-[15px]">{money(d.sales)}</div></div>
          <div className="rounded-lg bg-white/[0.07] p-2.5"><div className="text-white/60">بطاقة + بريدي موب</div><div className="font-semibold num text-[15px]">{money(d.cardSales + d.mobSales)}</div></div>
          <div className="rounded-lg bg-white/[0.07] p-2.5"><div className="text-white/60">تذاكر · قطع</div><div className="font-semibold num text-[15px]">{d.tickets} · {d.pieces}</div></div>
        </div>
      </div>
      <div className="grid grid-cols-3 gap-2">
        <button className="btn-line h-14" onClick={() => setMove(1)}><ArrowDownToLine size={17} /> إدخال نقود</button>
        <button className="btn-line h-14" onClick={() => setMove(-1)}><ArrowUpFromLine size={17} /> إخراج نقود</button>
        <button className="btn-dark h-14" onClick={() => setClosing(true)}><Lock size={17} /> إغلاق الصندوق</button>
      </div>
      <div className="card p-4">
        {rows.map(([l, v, sign]) => (
          <div key={l} className="flex justify-between py-2 border-b border-stone-line last:border-0 text-[14px]">
            <span className="text-muted">{sign && <b className={sign === '+' ? 'text-ok-fg' : 'text-out-fg'}>{sign} </b>}{l}</span><span className="num">{money(v)}</span>
          </div>
        ))}
        {!d.from && <button onClick={() => { setOp(String(d.opening || '')); setOpening(true) }} className="text-[12px] text-gold-deep mt-2">ضبط رصيد البداية</button>}
      </div>
      <div className="card">
        <div className="px-4 py-3 border-b border-stone-line font-semibold flex items-center gap-2"><History size={17} /> الإغلاقات السابقة</div>
        {history.length === 0 ? <div className="p-6 text-center text-[13px] text-umber">لا إغلاقات بعد</div> : history.map(z => (
          <button key={z.id} onClick={() => setDone(z)} className="w-full flex items-center gap-3 px-4 py-3 border-b border-stone-line last:border-0 text-start text-[13px]">
            <div className="flex-1"><div className="font-medium">{z.no} {z.device !== syncRole.device && <span className="text-umber">(جهاز آخر)</span>}</div><div className="text-[11px] text-umber">{dateOf(z.at)} {timeOf(z.at)} · {z.by}</div></div>
            <span className="num">{money(z.sales)}</span>
            <span className={`pill num ${Math.abs(z.diff) < 1 ? 'bg-ok-bg text-ok-fg' : z.diff < 0 ? 'bg-out-bg text-out-fg' : 'bg-low-bg text-low-fg'}`}>{Math.abs(z.diff) < 1 ? 'مطابق' : (z.diff > 0 ? '+' : '') + Math.round(z.diff)}</span>
          </button>
        ))}
      </div>

      <Modal open={!!move} onClose={() => setMove(null)} title={move === 1 ? 'إدخال نقود إلى الصندوق' : 'إخراج نقود من الصندوق'} footer={<><button className="btn-line" onClick={() => setMove(null)}>إلغاء</button><button className="btn-dark" onClick={saveMove}>حفظ</button></>}>
        <div className="space-y-3"><div><label className="label">المبلغ</label><input autoFocus className="field num" inputMode="numeric" value={mv.amount} onChange={e => setMv({ ...mv, amount: e.target.value.replace(/[^\d]/g, '') })} /></div>
          <div><label className="label">السبب</label><input className="field" placeholder={move === 1 ? 'فكّة، إيداع…' : 'سحب صاحب المحل، إيداع في البنك…'} value={mv.reason} onChange={e => setMv({ ...mv, reason: e.target.value })} /></div></div>
      </Modal>
      <Modal open={closing} onClose={() => setClosing(false)} title="إغلاق الصندوق (تقرير Z)" footer={<><button className="btn-line" onClick={() => setClosing(false)}>إلغاء</button><button className="btn-dark" onClick={doClose}>إغلاق وطباعة</button></>}>
        <div className="flex justify-between bg-sc-low rounded-lg p-4 mb-3"><span>المتوقع</span><b className="num text-[20px]">{money(d.expected)}</b></div>
        <label className="label">المبلغ المعدود فعلاً في الصندوق</label>
        <input autoFocus className="field num text-[18px] h-12" inputMode="numeric" value={counted} onChange={e => setCounted(e.target.value.replace(/[^\d.]/g, ''))} />
        {counted !== '' && <div className={`mt-2 text-[14px] font-medium ${Math.abs(c - d.expected) < 1 ? 'text-ok-fg' : c < d.expected ? 'text-out-fg' : 'text-low-fg'}`}>{Math.abs(c - d.expected) < 1 ? 'مطابق ✓' : c < d.expected ? `نقص ${money(d.expected - c)}` : `زيادة ${money(c - d.expected)}`}</div>}
        <label className="label mt-3">ملاحظة</label><input className="field" value={note} onChange={e => setNote(e.target.value)} />
        <div className="text-[12px] text-umber mt-3">المبلغ المعدود يصير رصيد البداية للفترة التالية.</div>
      </Modal>
      <Modal open={opening} onClose={() => setOpening(false)} title="رصيد البداية" footer={<button className="btn-dark" onClick={async () => { await db.kv.put({ key: 'openingFloat', value: Number(op) || 0 }); setOpening(false) }}>حفظ</button>}>
        <label className="label">النقود الموجودة في الصندوق عند بدء استعمال التطبيق</label><input autoFocus className="field num" inputMode="numeric" value={op} onChange={e => setOp(e.target.value.replace(/[^\d]/g, ''))} />
      </Modal>
      <Modal open={!!done} onClose={() => setDone(null)} title={`تقرير ${done?.no || ''}`}>
        {done && <>
          <div className="text-[13px] text-umber mb-3">{done.from ? `${dateOf(done.from)} ${timeOf(done.from)}` : 'البداية'} ← {dateOf(done.at)} {timeOf(done.at)} · {done.by}</div>
          {([['صافي المبيعات', done.sales], ['نقداً', done.cashSales], ['بطاقة', done.cardSales], ['بريدي موب', done.mobSales], ['كريدي جديد', done.creditSales], ['المتوقع', done.expected], ['المعدود', done.counted]] as [string, number][]).map(([l, v]) => <div key={l} className="flex justify-between py-1.5 border-b border-stone-line text-[14px]"><span>{l}</span><span className="num">{money(v)}</span></div>)}
          <div className={`flex justify-between py-2 font-semibold ${Math.abs(done.diff) < 1 ? 'text-ok-fg' : 'text-out-fg'}`}><span>الفرق</span><span className="num">{money(done.diff)}</span></div>
          <button className="btn-dark w-full mt-3" onClick={() => printClosing(done)}><Printer size={16} /> طباعة التقرير</button>
        </>}
      </Modal>
    </div>
  )
}
