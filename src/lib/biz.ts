import {
  db, localDate, nextNo, syncRole, type ID, type Purchase, type PurchaseLine, type Closing, type Sale,
} from './db'
import { audit, currentWho } from './lock'
import { getSettings } from './db'

const by = async () => currentWho() || (await getSettings()).cashier

/* ───────── المورّدون والمشتريات ───────── */

/**
 * وصل استلام: يضيف الكميات، ويحدّث سعر الشراء بالمتوسط المرجّح لكل قطعة.
 * paid = المدفوع الآن نقداً من الصندوق (الباقي دين للمورّد).
 */
export async function savePurchase(opts: { supplierId: ID; lines: PurchaseLine[]; paid: number; note?: string; kind?: 'purchase' | 'return' }) {
  const sup = await db.suppliers.get(opts.supplierId)
  if (!sup) throw new Error('المورّد غير موجود')
  const kind = opts.kind || 'purchase'
  const sign = kind === 'return' ? -1 : 1
  const lines = opts.lines.filter(l => l.qty > 0)
  const total = sign * lines.reduce((a, l) => a + l.qty * l.cost, 0)
  const now = Date.now()
  const who = await by()
  return db.transaction('rw', [db.purchases, db.moves, db.products, db.kv, db.audit], async () => {
    // المتوسط المرجّح (للاستلام فقط)
    if (kind === 'purchase') {
      const byProd = new Map<ID, { qty: number; value: number }>()
      for (const l of lines) {
        const r = byProd.get(l.productId) || { qty: 0, value: 0 }
        r.qty += l.qty; r.value += l.qty * l.cost
        byProd.set(l.productId, r)
      }
      for (const [pid, r] of byProd) {
        const p = await db.products.get(pid)
        if (!p) continue
        const have = Math.max(0, (await db.moves.where('productId').equals(pid).toArray()).reduce((a, m) => a + m.qty, 0))
        const cost = have + r.qty > 0 ? Math.round(((have * p.cost + r.value) / (have + r.qty)) * 100) / 100 : p.cost
        if (cost !== p.cost) await db.products.update(pid, { cost })
      }
    }
    const no = await nextNo(kind === 'return' ? 'supreturn' : 'purchase')
    const rec: Purchase = {
      no, kind, supplierId: sup.id!, supplierName: sup.name, at: now, date: localDate(now), lines, total,
      paid: sign * Math.max(0, opts.paid), note: opts.note, by: who, device: syncRole.device, status: 'done',
    }
    rec.id = await db.purchases.add(rec)
    for (const l of lines)
      await db.moves.add({ variantId: l.variantId, productId: l.productId, qty: sign * l.qty, kind: kind === 'return' ? 'supreturn' : 'purchase', ref: no, by: who, at: now, date: rec.date })
    await audit('purchase', `${kind === 'return' ? 'إرجاع للمورّد' : 'وصل استلام'} ${no} — ${sup.name}`)
    return rec
  })
}

export async function voidPurchase(p: Purchase) {
  const now = Date.now()
  await db.transaction('rw', [db.purchases, db.moves, db.audit], async () => {
    await db.purchases.update(p.id!, { status: 'void' })
    const sign = p.kind === 'return' ? 1 : -1
    for (const l of p.lines) await db.moves.add({ variantId: l.variantId, productId: l.productId, qty: sign * l.qty, kind: 'void', ref: p.no, at: now, date: localDate(now) })
    await audit('void', `إلغاء ${p.no} (${p.supplierName})`)
  })
}

export async function supplierBalances(): Promise<Map<ID, number>> {
  const m = new Map<ID, number>()
  await db.purchases.filter(p => p.status === 'done').each(p => m.set(p.supplierId, (m.get(p.supplierId) || 0) + p.total - p.paid))
  await db.supPays.each(p => m.set(p.supplierId, (m.get(p.supplierId) || 0) - p.amount))
  return m
}

export async function paySupplier(supplierId: ID, amount: number, note?: string) {
  const now = Date.now()
  await db.supPays.add({ supplierId, amount, note, at: now, date: localDate(now), by: await by(), device: syncRole.device })
}

/* ───────── الصندوق والإغلاق (تقرير Z) ───────── */

export interface Drawer {
  from: number
  opening: number
  sales: number; cashSales: number; cardSales: number; mobSales: number; creditSales: number
  refunds: number; custPays: number; expenses: number; supPays: number; cashIn: number; cashOut: number
  expected: number; tickets: number; pieces: number
  list: Sale[]
}

/** حالة صندوق هذا الجهاز منذ آخر إغلاق */
export async function drawerNow(): Promise<Drawer> {
  const dev = syncRole.device
  const last = (await db.closings.where('device').equals(dev).toArray()).sort((a, b) => b.at - a.at)[0]
  const from = last?.at || 0
  const opening = last ? last.counted : Number((await db.kv.get('openingFloat'))?.value || 0)
  const mine = <T extends { at: number; device?: string }>(x: T) => x.at > from && (x.device || '') === dev
  const sales = (await db.sales.where('at').above(from).toArray()).filter(s => s.status === 'done' && mine(s))
  const d: Drawer = {
    from, opening, sales: 0, cashSales: 0, cardSales: 0, mobSales: 0, creditSales: 0, refunds: 0, custPays: 0,
    expenses: 0, supPays: 0, cashIn: 0, cashOut: 0, expected: 0, tickets: 0, pieces: 0, list: sales,
  }
  for (const s of sales) {
    d.sales += s.total
    if (s.kind === 'sale') d.tickets++
    for (const l of s.lines) if (l.qty > 0) d.pieces += l.qty
    if (s.paid < 0) d.refunds += -s.paid
    else if (s.method === 'cash') d.cashSales += s.paid
    else if (s.method === 'card') d.cardSales += s.paid
    else if (s.method === 'baridimob') d.mobSales += s.paid
    d.creditSales += Math.max(0, s.credit)
  }
  for (const p of (await db.custPays.where('at').above(from).toArray()).filter(mine)) if (!p.method || p.method === 'cash') d.custPays += p.amount
  for (const e of (await db.expenses.where('at').above(from).toArray()).filter(mine)) if (e.fromDrawer) d.expenses += e.amount
  for (const p of (await db.supPays.where('at').above(from).toArray()).filter(mine)) d.supPays += p.amount
  for (const p of (await db.purchases.where('at').above(from).toArray()).filter(mine)) if (p.status === 'done') d.supPays += p.paid
  for (const c of (await db.cashMoves.where('at').above(from).toArray()).filter(mine)) { if (c.amount > 0) d.cashIn += c.amount; else d.cashOut += -c.amount }
  d.expected = d.opening + d.cashSales - d.refunds + d.custPays - d.expenses - d.supPays + d.cashIn - d.cashOut
  return d
}

export async function cashMove(amount: number, reason: string) {
  const now = Date.now()
  await db.cashMoves.add({ amount, reason, at: now, date: localDate(now), by: await by(), device: syncRole.device })
  await audit('cash', `${amount > 0 ? 'إدخال' : 'إخراج'} ${Math.abs(amount)} دج — ${reason}`)
}

export async function closeDrawer(counted: number, note?: string): Promise<Closing> {
  const d = await drawerNow()
  const now = Date.now()
  const { list: _l, ...rest } = d
  void _l
  const rec: Closing = {
    ...rest, no: await nextNo('closing'), at: now, date: localDate(now), device: syncRole.device, by: await by(),
    counted, diff: counted - d.expected, note,
  }
  rec.id = await db.closings.add(rec)
  await audit('closing', `إغلاق ${rec.no}: المتوقع ${Math.round(d.expected)} — المعدود ${counted}`)
  return rec
}

/* ───────── التقارير ───────── */

export interface Report {
  sales: number; returns: number; net: number; cogs: number; gross: number; expenses: number; profit: number
  tickets: number; pieces: number; discounts: number
  byCat: [string, { amount: number; profit: number; qty: number }][]
  byProduct: [ID, { name: string; qty: number; amount: number; profit: number }][]
  bySeller: [string, { amount: number; tickets: number }][]
  byMethod: [string, number][]
  byExpense: [string, number][]
  daily: [string, number][]
}

export async function report(from: string, to: string): Promise<Report> {
  const [sales, expenses, products] = await Promise.all([
    db.sales.where('date').between(from, to, true, true).filter(s => s.status === 'done').toArray(),
    db.expenses.where('date').between(from, to, true, true).toArray(),
    db.products.toArray(),
  ])
  const cat = new Map(products.map(p => [p.id!, p.category]))
  const r: Report = { sales: 0, returns: 0, net: 0, cogs: 0, gross: 0, expenses: 0, profit: 0, tickets: 0, pieces: 0, discounts: 0, byCat: [], byProduct: [], bySeller: [], byMethod: [], byExpense: [], daily: [] }
  const bc = new Map<string, { amount: number; profit: number; qty: number }>()
  const bp = new Map<ID, { name: string; qty: number; amount: number; profit: number }>()
  const bs = new Map<string, { amount: number; tickets: number }>()
  const bm = new Map<string, number>()
  const bd = new Map<string, number>()
  for (const s of sales) {
    r.net += s.total
    r.discounts += s.discount
    if (s.kind === 'sale') r.tickets++
    const ratio = s.subtotal ? s.total / s.subtotal : 1
    const seller = s.cashier || '—'
    const sv = bs.get(seller) || { amount: 0, tickets: 0 }
    sv.amount += s.total; if (s.kind === 'sale') sv.tickets++
    bs.set(seller, sv)
    bm.set(s.method, (bm.get(s.method) || 0) + s.total)
    bd.set(s.date, (bd.get(s.date) || 0) + s.total)
    for (const l of s.lines) {
      const amount = l.qty * l.price * (s.kind === 'sale' ? ratio : 1)
      const cost = l.qty * l.cost
      if (l.qty > 0) { r.sales += amount; r.pieces += l.qty } else r.returns += -amount
      r.cogs += cost
      const c = cat.get(l.productId) || 'أخرى'
      const cv = bc.get(c) || { amount: 0, profit: 0, qty: 0 }
      cv.amount += amount; cv.profit += amount - cost; cv.qty += l.qty
      bc.set(c, cv)
      const pv = bp.get(l.productId) || { name: l.name, qty: 0, amount: 0, profit: 0 }
      pv.qty += l.qty; pv.amount += amount; pv.profit += amount - cost
      bp.set(l.productId, pv)
    }
  }
  r.gross = r.net - r.cogs
  const be = new Map<string, number>()
  for (const e of expenses) { r.expenses += e.amount; be.set(e.category, (be.get(e.category) || 0) + e.amount) }
  r.profit = r.gross - r.expenses
  r.byCat = [...bc].sort((a, b) => b[1].amount - a[1].amount)
  r.byProduct = [...bp].sort((a, b) => b[1].profit - a[1].profit)
  r.bySeller = [...bs].sort((a, b) => b[1].amount - a[1].amount)
  r.byMethod = [...bm].sort((a, b) => b[1] - a[1])
  r.byExpense = [...be].sort((a, b) => b[1] - a[1])
  r.daily = [...bd].sort((a, b) => a[0].localeCompare(b[0]))
  return r
}

export const EXPENSE_CATS = ['الكراء', 'الكهرباء والماء', 'الأجور', 'النقل', 'الأكياس والتغليف', 'الإشهار', 'الضرائب', 'الإنترنت والهاتف', 'أخرى']
