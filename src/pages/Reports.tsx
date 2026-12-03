import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { TrendingUp, Banknote, Receipt, PiggyBank, Tags, Trophy, UserRound, CreditCard } from 'lucide-react'
import { money, num, localDate, addDays } from '../lib/db'
import { report } from '../lib/biz'
import { METHODS } from '../lib/shop'
import { Stat } from '../components/ui'

type P = 'today' | 'week' | 'month' | 'lastmonth' | 'year' | 'custom'

function Bars({ rows }: { rows: [string, number, string?][] }) {
  const max = Math.max(1, ...rows.map(r => Math.abs(r[1])))
  return <div className="flex flex-col gap-2">{rows.map(([l, v, sub]) => (
    <div key={l} className="text-[13px]">
      <div className="flex justify-between gap-2"><span className="truncate">{l}</span><span className="num font-medium whitespace-nowrap">{money(v)}{sub && <span className="text-umber font-normal"> · {sub}</span>}</span></div>
      <div className="h-2 rounded-full bg-sc-low mt-1"><div className={`h-full rounded-full ${v < 0 ? 'bg-out' : 'bg-ink'}`} style={{ width: `${(Math.abs(v) / max) * 100}%` }} /></div>
    </div>))}
    {!rows.length && <div className="text-[13px] text-umber text-center py-4">لا بيانات</div>}
  </div>
}

export default function Reports() {
  const t = localDate()
  const [p, setP] = useState<P>('month')
  const [cf, setCf] = useState(addDays(t, -30))
  const [ct, setCt] = useState(t)
  const first = t.slice(0, 8) + '01'
  const lmEnd = addDays(first, -1)
  const [from, to] = p === 'today' ? [t, t] : p === 'week' ? [addDays(t, -6), t] : p === 'month' ? [first, t] : p === 'lastmonth' ? [lmEnd.slice(0, 8) + '01', lmEnd] : p === 'year' ? [t.slice(0, 5) + '01-01', t] : [cf, ct]
  const r = useLiveQuery(() => report(from, to), [from, to])
  const margin = r && r.net ? Math.round((r.gross / r.net) * 100) : 0
  return (
    <div className="flex flex-col gap-4">
      <h1 className="h-title">تقارير الأرباح</h1>
      <div className="flex flex-wrap gap-2 items-center">
        {([['today', 'اليوم'], ['week', '7 أيام'], ['month', 'هذا الشهر'], ['lastmonth', 'الشهر الماضي'], ['year', 'هذه السنة'], ['custom', 'فترة…']] as [P, string][]).map(([k, l]) => <button key={k} onClick={() => setP(k)} className={p === k ? 'chip-on' : 'chip-off'}>{l}</button>)}
        {p === 'custom' && <><input type="date" className="field w-40 h-9 num" value={cf} onChange={e => setCf(e.target.value)} /><span>←</span><input type="date" className="field w-40 h-9 num" value={ct} onChange={e => setCt(e.target.value)} /></>}
      </div>
      {r && <>
        <div className="grid grid-cols-2 xl:grid-cols-4 gap-3">
          <Stat icon={<Banknote size={18} />} label="صافي المبيعات" value={money(r.net)} foot={`${r.tickets} تذكرة · ${num(r.pieces)} قطعة${r.returns ? ` · مرتجعات ${money(r.returns)}` : ''}`} />
          <Stat icon={<TrendingUp size={18} />} label="الربح الإجمالي" value={money(r.gross)} foot={`تكلفة البضاعة ${money(r.cogs)} · هامش ${margin}%`} />
          <Stat icon={<Receipt size={18} />} label="المصاريف" value={money(r.expenses)} foot={r.discounts ? `التخفيضات الممنوحة: ${money(r.discounts)}` : undefined} />
          <Stat accent icon={<PiggyBank size={18} />} label="الربح الصافي" value={<span className={r.profit < 0 ? 'text-out-fg' : ''}>{money(r.profit)}</span>} foot="الربح الإجمالي − المصاريف" />
        </div>
        {r.daily.length > 1 && (
          <div className="card p-5">
            <div className="font-semibold mb-4">المبيعات اليومية</div>
            <div className="flex items-end gap-1 h-40 border-b border-stone-line">
              {r.daily.map(([d, v]) => { const max = Math.max(1, ...r.daily.map(x => x[1])); return <div key={d} title={`${d}: ${money(v)}`} className="flex-1 bg-ink rounded-t hover:bg-gold min-w-[3px]" style={{ height: `${(Math.max(0, v) / max) * 100}%` }} /> })}
            </div>
            <div className="flex justify-between text-[11px] text-umber num mt-1"><span>{r.daily[0][0]}</span><span>{r.daily[r.daily.length - 1][0]}</span></div>
          </div>
        )}
        <div className="grid lg:grid-cols-2 gap-4">
          <div className="card p-5"><div className="font-semibold mb-3 flex items-center gap-2"><Tags size={17} /> حسب الصنف (المبيعات · الربح)</div>
            <Bars rows={r.byCat.map(([k, v]) => [k, v.amount, `ربح ${money(v.profit)}`])} /></div>
          <div className="card p-5"><div className="font-semibold mb-3 flex items-center gap-2"><Trophy size={17} className="text-gold" /> القطع الأكثر ربحاً</div>
            <Bars rows={r.byProduct.slice(0, 8).map(([, v]) => [v.name, v.profit, `${v.qty} قطعة`])} /></div>
          <div className="card p-5"><div className="font-semibold mb-3 flex items-center gap-2"><UserRound size={17} /> حسب البائع</div>
            <Bars rows={r.bySeller.map(([k, v]) => [k, v.amount, `${v.tickets} تذكرة`])} /></div>
          <div className="card p-5"><div className="font-semibold mb-3 flex items-center gap-2"><CreditCard size={17} /> حسب طريقة الدفع</div>
            <Bars rows={r.byMethod.map(([k, v]) => [METHODS[k as keyof typeof METHODS] || k, v])} />
            {r.byExpense.length > 0 && <><div className="font-semibold mt-5 mb-3">المصاريف</div><Bars rows={r.byExpense.map(([k, v]) => [k, v])} /></>}
          </div>
        </div>
      </>}
    </div>
  )
}
