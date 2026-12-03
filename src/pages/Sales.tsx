import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { ReceiptText, Search, ArrowLeftRight, Undo2, Ban, ScanBarcode, Banknote, CreditCard, NotebookPen } from 'lucide-react'
import { db, money, localDate, addDays, timeOf, dateOf, type Sale } from '../lib/db'
import { METHODS } from '../lib/shop'
import { go, Empty } from '../components/ui'

type Period = 'today' | 'yesterday' | 'week' | 'month'
type KindF = 'all' | 'sale' | 'exchange' | 'return' | 'credit' | 'void'

export const KIND_BADGE: Record<Sale['kind'], { label: string; cls: string; icon: typeof ReceiptText }> = {
  sale: { label: 'مكتملة', cls: 'bg-ok-bg text-ok-fg', icon: ReceiptText },
  exchange: { label: 'استبدال', cls: 'bg-gold-soft/50 text-gold-deep', icon: ArrowLeftRight },
  return: { label: 'إرجاع', cls: 'bg-out-bg text-out-fg', icon: Undo2 },
}

export function SaleCard({ s, onClick }: { s: Sale; onClick: () => void }) {
  const b = KIND_BADGE[s.kind]
  const voided = s.status === 'void'
  return (
    <button onClick={onClick} className={`card p-4 text-start w-full hover:shadow-lift transition-shadow ${s.kind === 'return' && !voided ? 'border-s-4 border-s-out' : ''} ${voided ? 'opacity-60' : ''}`}>
      <div className="flex items-start gap-3">
        <span className="w-10 h-10 rounded bg-sc-low grid place-items-center shrink-0"><b.icon size={18} /></span>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="font-semibold text-ink num">#{s.no}</span>
            {voided ? <span className="pill bg-sc text-muted"><Ban size={11} /> ملغاة</span> : <span className={`pill ${b.cls}`}>{b.label}</span>}
            {s.credit > 0 && !voided && <span className="pill bg-out-bg text-out-fg">دين {money(s.credit)}</span>}
          </div>
          <div className="text-[12px] text-umber mt-0.5">{dateOf(s.at)} · {timeOf(s.at)}{s.refNo && <> · مرجع <span className="num">#{s.refNo}</span></>} · {METHODS[s.method]}</div>
        </div>
        <div className="text-end">
          <div className={`text-[19px] font-semibold num ${s.total < 0 ? 'text-out-fg' : 'text-ink'}`}>{money(s.total)}</div>
          <div className="text-[11px] text-umber">{s.customerName || 'زبون عابر'}</div>
        </div>
      </div>
      <div className="flex flex-wrap gap-1.5 mt-3">
        {s.lines.slice(0, 4).map((l, i) => (
          <span key={i} className={`inline-flex items-center gap-1.5 text-[12px] rounded px-2 py-1 ${l.qty < 0 ? 'bg-out-bg text-out-fg' : 'bg-sc-low text-ink'}`}>
            {l.qty < 0 ? '↩' : ''} {l.name} <b className="num">{l.size}</b>{Math.abs(l.qty) > 1 && <span className="num">×{Math.abs(l.qty)}</span>}
          </span>
        ))}
        {s.lines.length > 4 && <span className="text-[12px] text-umber px-1 py-1">+{s.lines.length - 4}</span>}
      </div>
    </button>
  )
}

export default function Sales() {
  const [period, setPeriod] = useState<Period>('today')
  const [kind, setKind] = useState<KindF>('all')
  const [q, setQ] = useState('')
  const today = localDate()
  const [from, to] = period === 'today' ? [today, today] : period === 'yesterday' ? [addDays(today, -1), addDays(today, -1)] : period === 'week' ? [addDays(today, -6), today] : [today.slice(0, 8) + '01', today]
  const list = useLiveQuery(() => db.sales.where('date').between(from, to, true, true).reverse().sortBy('at'), [from, to]) || []
  const sorted = [...list].sort((a, b) => b.at - a.at)
  const done = sorted.filter(s => s.status === 'done')
  const total = done.reduce((a, s) => a + s.total, 0)
  const cash = done.filter(s => s.method === 'cash').reduce((a, s) => a + s.paid, 0)
  const elec = done.filter(s => s.method === 'card' || s.method === 'baridimob').reduce((a, s) => a + s.paid, 0)
  const credit = done.reduce((a, s) => a + s.credit, 0)
  const salesCount = done.filter(s => s.kind === 'sale').length
  const backCount = done.filter(s => s.kind !== 'sale').length

  const term = q.trim()
  const shown = sorted.filter(s => {
    if (kind === 'void') { if (s.status !== 'void') return false }
    else if (kind === 'credit') { if (!(s.credit > 0) || s.status === 'void') return false }
    else if (kind !== 'all' && s.kind !== kind) return false
    if (!term) return true
    return s.no.includes(term) || (s.customerName || '').includes(term) || s.lines.some(l => l.name.includes(term))
  })

  const open = (e: React.FormEvent) => {
    e.preventDefault()
    db.sales.where('no').equals(term).first().then(s => s && go('sales/' + s.id))
  }

  return (
    <div className="flex flex-col gap-4 max-w-4xl mx-auto w-full">
      <div className="flex items-center justify-between"><h1 className="h-title">الفواتير والمبيعات</h1>
        <button onClick={() => go('exchange')} className="btn-gold h-10"><ArrowLeftRight size={16} /> إرجاع / استبدال</button></div>

      <div className="rounded-xl bg-ink text-white p-5 shadow-lift">
        <div className="flex items-start justify-between">
          <div><div className="text-[13px] text-white/60">صافي المبيعات</div><div className="text-[34px] font-semibold num tracking-tight">{money(total)}</div></div>
          <span className="pill bg-white/10 text-white"><ReceiptText size={12} /> {salesCount} تذكرة</span>
        </div>
        <div className="grid grid-cols-3 gap-2 mt-4">
          {[
            { l: 'نقداً', v: money(cash), i: Banknote },
            { l: 'بطاقة / بريدي موب', v: money(elec), i: CreditCard },
            { l: 'كريدي جديد', v: money(credit), i: NotebookPen },
          ].map(x => <div key={x.l} className="rounded-lg bg-white/[0.07] p-3"><div className="text-[11px] text-white/60 flex items-center gap-1"><x.i size={12} />{x.l}</div><div className="font-semibold num mt-1 text-[15px]">{x.v}</div></div>)}
        </div>
        {backCount > 0 && <div className="text-[12px] text-gold-soft mt-3">{backCount} عملية إرجاع / استبدال في هذه الفترة</div>}
      </div>

      <div className="flex gap-2 overflow-x-auto no-scrollbar">
        {([['today', 'اليوم'], ['yesterday', 'أمس'], ['week', 'آخر 7 أيام'], ['month', 'هذا الشهر']] as [Period, string][]).map(([k, l]) => <button key={k} onClick={() => setPeriod(k)} className={period === k ? 'chip-on' : 'chip-off'}>{l}</button>)}
      </div>
      <form onSubmit={open} className="relative">
        <Search size={17} className="absolute start-3 top-1/2 -translate-y-1/2 text-umber" />
        <input className="field ps-10 pe-10 bg-white border-stone-line" placeholder="رقم الفاتورة، اسم الزبون أو القطعة…" value={q} onChange={e => setQ(e.target.value)} />
        <ScanBarcode size={18} className="absolute end-3 top-1/2 -translate-y-1/2 text-umber" />
      </form>
      <div className="flex gap-2 overflow-x-auto no-scrollbar">
        {([['all', 'الكل'], ['sale', 'مبيعات'], ['exchange', 'استبدال'], ['return', 'إرجاع'], ['credit', 'كريدي'], ['void', 'ملغاة']] as [KindF, string][]).map(([k, l]) => (
          <button key={k} onClick={() => setKind(k)} className={kind === k ? 'chip-on' : 'chip-off'}>{l}</button>
        ))}
      </div>
      {shown.length === 0 ? <Empty icon={<ReceiptText size={22} />} title="لا فواتير" hint="لا توجد عمليات في هذه الفترة" /> :
        <div className="flex flex-col gap-3">{shown.map(s => <SaleCard key={s.id} s={s} onClick={() => go('sales/' + s.id)} />)}</div>}
    </div>
  )
}
