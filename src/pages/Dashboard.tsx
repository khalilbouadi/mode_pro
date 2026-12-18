import { useLiveQuery } from 'dexie-react-hooks'
import { ScanLine, PackagePlus, ClipboardCheck, ArrowLeftRight, TrendingUp, TrendingDown, ReceiptText, ShoppingBasket, Shirt, Banknote, TriangleAlert, Trophy, Clock3 } from 'lucide-react'
import { money, num, localDate, addDays, longDate, getSettings, DEFAULT_SETTINGS } from '../lib/db'
import { useCatalog, statsFor, bestSellers, levelOf } from '../lib/shop'
import { go, Stat, ProductImage, StockPill } from '../components/ui'

const CAT_COLORS = ['#0F2942', '#0284C7', '#047857', '#7DD3FC', '#64748B', '#CBD5E1']

/** التاريخ الهجري (تقويم أم القرى) */
const hijri = () => { try { return new Intl.DateTimeFormat('ar-DZ-u-ca-islamic-umalqura-nu-latn', { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date()) } catch { return '' } }

export default function Dashboard() {
  const c = useCatalog()
  const settings = useLiveQuery(getSettings) || DEFAULT_SETTINGS
  const data = useLiveQuery(async () => {
    if (!c) return null
    const t = localDate()
    const [today, yest, week, best] = await Promise.all([statsFor(t, t, c), statsFor(addDays(t, -1), addDays(t, -1)), statsFor(addDays(t, -6), t, c), bestSellers(7)])
    return { today, yest, week, best }
  }, [c])
  if (!c || !data) return null
  const { today, yest, week, best } = data
  const delta = yest.sales ? Math.round(((today.sales - yest.sales) / yest.sales) * 1000) / 10 : null
  const avg = today.count ? Math.round(today.sales / today.count) : 0

  const hours = Array.from({ length: 12 }, (_, i) => i + 10) // 10 → 21
  const hv = hours.map(h => today.hourly[h])
  const wh = hours.map(h => week.hourly[h] / 7)
  const max = Math.max(1, ...hv, ...wh)
  const peak = hv.indexOf(Math.max(...hv))

  const cats = [...week.byCat.entries()].filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1])
  const catTotal = cats.reduce((a, [, v]) => a + v, 0) || 1

  const alerts: { p: (typeof c.products)[number]; size: string; color: string; q: number }[] = []
  for (const p of c.products) for (const v of c.byProduct.get(p.id!) || []) {
    if (!p.sizes.includes(v.size)) continue
    const q = c.stock.get(v.id!) || 0
    if (levelOf(q, p.minStock) !== 'ok') alerts.push({ p, size: v.size, color: v.color, q })
  }
  alerts.sort((a, b) => a.q - b.q)

  const h = new Date().getHours()
  const hello = h < 12 ? 'صباح الخير' : h < 18 ? 'مساء الخير' : 'مساء النور'

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="text-[12px] text-gold-deep font-medium flex items-center gap-1.5"><span className="w-1.5 h-1.5 rounded-full bg-gold" />{longDate()}{hijri() && <span className="text-umber font-normal">• {hijri()}</span>}</div>
          <h1 className="text-[26px] md:text-[30px] font-semibold tracking-tight text-ink mt-1">{hello}، {settings.cashier}</h1>
          <p className="text-[14px] text-umber">ملخص أداء {settings.shopName} اليوم</p>
        </div>
        <div className="hidden md:flex gap-2">
          <button className="btn-dark" onClick={() => go('pos')}><ScanLine size={17} /> فاتورة سريعة</button>
          <button className="btn-line" onClick={() => go('exchange')}><ArrowLeftRight size={17} /> استبدال / إرجاع</button>
          <button className="btn-line" onClick={() => go('stock')}><ClipboardCheck size={17} /> جرد المقاسات</button>
        </div>
      </div>

      <div className="grid grid-cols-4 gap-2 md:hidden">
        {[
          { l: 'فاتورة سريعة', i: ScanLine, to: 'pos', dark: true },
          { l: 'استبدال', i: ArrowLeftRight, to: 'exchange' },
          { l: 'إضافة قطعة', i: PackagePlus, to: 'stock' },
          { l: 'جرد', i: ClipboardCheck, to: 'stock' },
        ].map(a => (
          <button key={a.l} onClick={() => go(a.to)} className={`rounded-xl p-3 flex flex-col items-center gap-2 text-[12px] font-medium ${a.dark ? 'bg-ink text-white' : 'card'}`}>
            <span className={`w-10 h-10 rounded-lg grid place-items-center ${a.dark ? 'bg-white/10' : 'bg-sc-low'}`}><a.i size={19} strokeWidth={1.6} /></span>{a.l}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-2 xl:grid-cols-4 gap-3">
        <div className="col-span-2 xl:col-span-1">
          <Stat accent icon={<Banknote size={18} />} label="صافي مبيعات اليوم" value={money(today.sales)}
            foot={delta === null ? `أمس: ${money(yest.sales)}` : <span className={`inline-flex items-center gap-1 ${delta >= 0 ? 'text-ok-fg' : 'text-out-fg'}`}>{delta >= 0 ? <TrendingUp size={13} /> : <TrendingDown size={13} />}<span className="num">{delta > 0 ? '+' : ''}{delta}%</span> مقارنة بأمس ({money(yest.sales)})</span>} />
        </div>
        <Stat icon={<ReceiptText size={18} />} label="التذاكر" value={<>{today.count} <span className="text-[14px] font-normal">تذكرة</span></>} foot={`نقداً: ${money(today.cash)}`} />
        <Stat icon={<ShoppingBasket size={18} />} label="متوسط السلة" value={money(avg)} foot={`الربح التقديري: ${money(today.profit)}`} />
        <div className="col-span-2 xl:col-span-1">
          <Stat icon={<Shirt size={18} />} label="القطع المباعة" value={<>{num(today.pieces)} <span className="text-[14px] font-normal">قطعة</span></>} foot={today.returns ? `مرتجعات: ${money(today.returns)}` : 'لا مرتجعات اليوم'} />
        </div>
      </div>

      <div className="grid lg:grid-cols-3 gap-4">
        <div className="card p-5 lg:col-span-2">
          <div className="flex items-start justify-between gap-2 mb-1">
            <div><div className="font-semibold text-[17px] text-ink flex items-center gap-2"><Clock3 size={18} /> المبيعات حسب الساعة</div>
              <div className="text-[12px] text-umber">اليوم مقارنة بمتوسط آخر 7 أيام</div></div>
            {hv[peak] > 0 && <span className="pill bg-gold-soft/50 text-gold-deep">الذروة: {hours[peak]}:00</span>}
          </div>
          <div className="flex items-end gap-1.5 sm:gap-3 h-48 mt-5 border-b border-stone-line">
            {hours.map((hr, i) => (
              <div key={hr} className="flex-1 h-full flex flex-col justify-end items-center gap-1 relative group">
                {hv[i] > 0 && <span className="text-[10px] text-ink font-medium num opacity-0 group-hover:opacity-100 absolute -top-1">{Math.round(hv[i] / 100) / 10}k</span>}
                <div className="w-full flex items-end gap-0.5 h-full">
                  <div className="flex-1 rounded-t bg-sc-high" style={{ height: `${(wh[i] / max) * 100}%` }} title={`متوسط: ${money(wh[i])}`} />
                  <div className={`flex-1 rounded-t ${i === peak && hv[i] > 0 ? 'bg-gold' : 'bg-ink'}`} style={{ height: `${(hv[i] / max) * 100}%` }} title={money(hv[i])} />
                </div>
              </div>
            ))}
          </div>
          <div className="flex gap-1.5 sm:gap-3 mt-1.5">{hours.map(hr => <div key={hr} className="flex-1 text-center text-[10px] text-umber num">{hr}</div>)}</div>
          <div className="flex gap-4 mt-3 text-[12px] text-muted"><span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-ink" />اليوم</span><span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-sc-high" />متوسط الأسبوع</span></div>
        </div>

        <div className="card p-5">
          <div className="font-semibold text-[17px] text-ink mb-1">المبيعات حسب الصنف</div>
          <div className="text-[12px] text-umber mb-4">آخر 7 أيام</div>
          <div className="flex h-3 rounded-full overflow-hidden mb-4">{cats.map(([k, v], i) => <div key={k} style={{ width: `${(v / catTotal) * 100}%`, background: CAT_COLORS[i % CAT_COLORS.length] }} />)}</div>
          <div className="flex flex-col gap-1.5">
            {cats.map(([k, v], i) => (
              <div key={k} className="flex items-center gap-2 bg-sc-low/60 rounded px-3 py-2 text-[13px]">
                <span className="w-2.5 h-2.5 rounded-full" style={{ background: CAT_COLORS[i % CAT_COLORS.length] }} />
                <span className="flex-1 truncate">{k}</span>
                <span className="font-semibold num">{Math.round((v / catTotal) * 100)}%</span>
                <span className="text-[11px] text-umber num w-20 text-end">{money(v)}</span>
              </div>
            ))}
            {!cats.length && <div className="text-[13px] text-umber text-center py-6">لا مبيعات بعد</div>}
          </div>
        </div>
      </div>

      <div className="grid lg:grid-cols-2 gap-4">
        <div className="card p-5">
          <div className="flex items-center justify-between mb-3">
            <div className="font-semibold text-[17px] text-ink flex items-center gap-2"><TriangleAlert size={18} className="text-out" /> تنبيهات المقاسات</div>
            {alerts.length > 0 && <span className="pill bg-out-bg text-out-fg">{alerts.length} تنبيه</span>}
          </div>
          {alerts.length === 0 ? <div className="text-[13px] text-umber text-center py-8">كل المقاسات متوفرة</div> : (
            <div className="flex flex-col divide-y divide-stone-line">
              {alerts.slice(0, 6).map((a, i) => (
                <div key={i} className="flex items-center gap-3 py-2.5">
                  <ProductImage p={a.p} className="w-11 h-12 rounded" />
                  <div className="flex-1 min-w-0"><div className="text-[14px] font-medium truncate">{a.p.name}</div><div className="text-[11px] text-umber num">{a.p.sku}{a.color && ` · ${a.color}`}</div></div>
                  <span className="pill bg-sc text-ink num">مقاس {a.size}</span>
                  <StockPill level={a.q <= 0 ? 'out' : 'low'}>{a.q <= 0 ? 'نفد' : `${a.q} فقط`}</StockPill>
                </div>
              ))}
              {alerts.length > 6 && <button onClick={() => go('stock')} className="text-[13px] text-gold-deep pt-3 text-start">عرض كل التنبيهات ({alerts.length}) ←</button>}
            </div>
          )}
        </div>

        <div className="card p-5">
          <div className="font-semibold text-[17px] text-ink flex items-center gap-2 mb-3"><Trophy size={18} className="text-gold" /> الأكثر مبيعاً هذا الأسبوع</div>
          {best.length === 0 ? <div className="text-[13px] text-umber text-center py-8">لا مبيعات بعد</div> : (
            <div className="flex flex-col gap-2">
              {best.slice(0, 4).map(([pid, r], i) => {
                const p = c.prodById.get(pid)
                if (!p) return null
                return (
                  <div key={pid} className="flex items-center gap-3 bg-sc-low/50 rounded-lg p-2.5">
                    <div className="relative"><ProductImage p={p} className="w-14 h-16 rounded" /><span className="absolute -top-1.5 -start-1.5 w-6 h-6 rounded-full bg-ink text-gold-soft text-[11px] font-bold grid place-items-center">#{i + 1}</span></div>
                    <div className="flex-1 min-w-0"><div className="text-[14px] font-medium truncate">{p.name}</div><div className="text-[12px] text-umber">{p.category}</div><div className="text-[11px] text-ok-fg num">{r.qty} مبيعة · {money(r.amount)}</div></div>
                    <div className="font-semibold num">{money(p.price)}</div>
                  </div>
                )
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
