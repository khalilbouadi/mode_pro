import { useLiveQuery } from 'dexie-react-hooks'
import { ArrowRight, Printer, ArrowLeftRight, Ban, UserRound, Link2, CalendarClock, Store, BadgeCheck } from 'lucide-react'
import { db, money, dateOf, timeOf, getSettings } from '../lib/db'
import { METHODS, voidSale, TIERS } from '../lib/shop'
import { printReceipt } from '../lib/print'
import { go, toast, Empty, ask } from '../components/ui'
import { KIND_BADGE } from './Sales'
import { useIsOwner } from '../lib/lock'

const TITLE = { sale: 'تفاصيل الفاتورة', return: 'وصل إرجاع', exchange: 'وصل استبدال' }

export default function SaleDetail({ id }: { id: string }) {
  const owner = useIsOwner()
  const data = useLiveQuery(async () => {
    const s = await db.sales.get(id)
    if (!s) return null
    const [linked, ref, cust, settings] = await Promise.all([
      db.sales.where('refSaleId').equals(id).toArray(),
      s.refSaleId ? db.sales.get(s.refSaleId) : undefined,
      s.customerId ? db.customers.get(s.customerId) : undefined,
      getSettings(),
    ])
    return { s, linked, ref, cust, settings }
  }, [id])
  if (data === undefined) return null
  if (data === null) return <Empty icon={<Ban />} title="الفاتورة غير موجودة" />
  const { s, linked, ref, cust, settings } = data
  const voided = s.status === 'void'
  const activeLinked = linked.filter(x => x.status === 'done')
  const b = KIND_BADGE[s.kind]
  const tvaPart = settings.tva > 0 ? s.total - s.total / (1 + settings.tva / 100) : 0

  const doVoid = async () => {
    if (activeLinked.length) return toast('ألغِ عمليات الإرجاع/الاستبدال المرتبطة أولاً', 'err')
    if (!(await ask(`إلغاء ${TITLE[s.kind]} #${s.no}؟ تعود القطع إلى حالتها في المخزون ولا يمكن التراجع.`, true))) return
    await voidSale(s)
    toast('أُلغيت العملية')
  }

  return (
    <div className="max-w-3xl mx-auto w-full flex flex-col gap-4">
      <div className="flex items-center justify-between gap-2">
        <button onClick={() => history.length > 1 ? history.back() : go('sales')} className="btn-soft h-9"><ArrowRight size={16} /> العودة</button>
        {voided ? <span className="pill bg-sc text-muted"><Ban size={12} /> ملغاة</span> : <span className={`pill ${b.cls}`}><BadgeCheck size={12} /> {b.label}</span>}
      </div>

      <div className="flex items-end justify-between gap-3">
        <div><h1 className="h-title">{TITLE[s.kind]}</h1><div className="text-[13px] text-umber">سجل العملية ومحتواها</div></div>
        <div className="text-[24px] font-semibold text-gold-deep num">#{s.no}</div>
      </div>

      <div className="card p-4 grid sm:grid-cols-2 gap-3 text-[14px]">
        <div className="flex items-center gap-2"><CalendarClock size={16} className="text-umber" /> {dateOf(s.at)} · {timeOf(s.at)}</div>
        <div className="flex items-center gap-2"><Store size={16} className="text-umber" /> البائع: {s.cashier || '—'}</div>
        <div className="flex items-center gap-3 sm:col-span-2 pt-3 border-t border-stone-line">
          <span className="w-11 h-11 rounded-full bg-sc-low grid place-items-center">{cust ? <b>{cust.name[0]}</b> : <UserRound size={18} />}</span>
          <div className="flex-1"><div className="font-semibold">{s.customerName || 'زبون عابر'}</div>{cust && <div className="text-[12px] text-umber num">{cust.phone}</div>}</div>
          {cust && cust.tier !== 'normal' && <span className={`pill ${TIERS[cust.tier].cls}`}>{TIERS[cust.tier].label}</span>}
        </div>
      </div>

      {(ref || activeLinked.length > 0) && (
        <div className="card p-4 border-s-4 border-s-gold">
          <div className="flex items-center gap-2 font-semibold mb-2"><Link2 size={17} className="text-gold" /> عمليات مرتبطة</div>
          {ref && <button onClick={() => go('sales/' + ref.id)} className="btn-line h-9">الفاتورة الأصلية #{ref.no}</button>}
          <div className="flex flex-wrap gap-2">{activeLinked.map(x => <button key={x.id} onClick={() => go('sales/' + x.id)} className="btn-line h-9">{KIND_BADGE[x.kind].label} #{x.no} · <span className="num">{money(x.total)}</span></button>)}</div>
        </div>
      )}

      <div className="card">
        <div className="px-4 py-3 border-b border-stone-line font-semibold flex justify-between"><span>الأصناف</span><span className="text-[13px] text-umber font-normal">{s.lines.length} سطر</span></div>
        {s.lines.map((l, i) => (
          <div key={i} className={`flex items-center gap-3 px-4 py-3 border-b border-stone-line last:border-0 ${l.qty < 0 ? 'bg-out-bg/50' : ''}`}>
            <div className="flex-1 min-w-0">
              <div className="font-medium text-ink">{l.qty < 0 && <span className="text-out-fg">↩ مرتجع: </span>}{l.name}</div>
              <div className="flex gap-1.5 mt-1"><span className="pill bg-sc text-ink num">مقاس {l.size}</span>{l.color && <span className="text-[12px] text-umber">{l.color}</span>}<span className="text-[12px] text-umber num">{Math.abs(l.qty)} × {money(l.price)}</span></div>
            </div>
            <div className={`font-semibold num ${l.qty < 0 ? 'text-out-fg' : ''}`}>{money(l.qty * l.price)}</div>
          </div>
        ))}
      </div>

      <div className="card p-4 space-y-2 text-[14px]">
        <div className="flex justify-between"><span className="text-muted">المجموع</span><span className="num">{money(s.subtotal)}</span></div>
        {s.discount > 0 && <div className="flex justify-between text-gold-deep"><span>التخفيض</span><span className="num">-{money(s.discount)}</span></div>}
        {tvaPart > 0 && <div className="flex justify-between text-muted"><span>منها TVA {settings.tva}%</span><span className="num">{money(tvaPart)}</span></div>}
        <div className="flex justify-between items-center bg-sc-low rounded-lg p-4 mt-2">
          <div><div className="font-semibold text-[16px]">{s.total < 0 ? 'المبلغ المُعاد للزبون' : s.kind === 'exchange' ? 'الفرق المدفوع' : 'الإجمالي'}</div><div className="text-[12px] text-umber">{METHODS[s.method]}</div></div>
          <div className={`text-[30px] font-semibold num ${s.total < 0 ? 'text-out-fg' : ''}`}>{money(Math.abs(s.total))}</div>
        </div>
        {s.credit > 0 && <div className="flex justify-between text-out-fg"><span>المدفوع {money(s.paid)} — الباقي ديناً</span><span className="num font-semibold">{money(s.credit)}</span></div>}
        {s.credit < 0 && <div className="flex justify-between text-ok-fg"><span>خُصم من دين الزبون</span><span className="num">{money(-s.credit)}</span></div>}
        {s.reason && <div className="text-[13px] text-umber">السبب: {s.reason}</div>}
      </div>

      <div className="grid grid-cols-2 gap-2">
        <button className="btn-dark h-12" onClick={() => printReceipt(s)}><Printer size={17} /> طباعة (80 مم)</button>
        {s.kind === 'sale' && !voided ? <button className="btn-gold h-12" onClick={() => go('exchange/' + s.id)}><ArrowLeftRight size={17} /> إرجاع / استبدال</button> : <span />}
      </div>
      {!voided && owner && <button onClick={doVoid} className="text-[13px] text-out-fg self-center flex items-center gap-1.5 py-2"><Ban size={14} /> إلغاء هذه العملية</button>}
    </div>
  )
}
