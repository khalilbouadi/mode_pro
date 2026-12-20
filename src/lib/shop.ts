import { useLiveQuery } from 'dexie-react-hooks'
import { audit, currentWho } from './lock'
import {
  db, localDate, syncRole, nextNo, nextBarcode, nextSku, getSettings, addDays,
  type Product, type Variant, type Sale, type SaleLine, type PayMethod, type Customer, type Color,
} from './db'

/* ───────── المخزون = مجموع الحركات ───────── */

export async function stockMap(): Promise<Map<string, number>> {
  const m = new Map<string, number>()
  await db.moves.each(mv => m.set(mv.variantId, (m.get(mv.variantId) || 0) + mv.qty))
  return m
}

export interface Catalog {
  products: Product[]
  variants: Variant[]
  stock: Map<string, number>
  byProduct: Map<string, Variant[]>
  byId: Map<string, Variant>
  prodById: Map<string, Product>
}

export function useCatalog(): Catalog | undefined {
  return useLiveQuery(async () => {
    const [products, variants, stock] = await Promise.all([
      db.products.filter(p => !p.archived).toArray(),
      db.variants.toArray(),
      stockMap(),
    ])
    const byProduct = new Map<string, Variant[]>()
    const byId = new Map<string, Variant>()
    for (const v of variants) {
      byId.set(v.id!, v)
      const a = byProduct.get(v.productId) || []
      a.push(v)
      byProduct.set(v.productId, a)
    }
    const prodById = new Map(products.map(p => [p.id!, p]))
    products.sort((a, b) => b.createdAt - a.createdAt)
    return { products, variants, stock, byProduct, byId, prodById }
  })
}

export const productStock = (c: Catalog, pid: string) =>
  (c.byProduct.get(pid) || []).reduce((s, v) => s + Math.max(0, c.stock.get(v.id!) || 0), 0)

/** البحث بالباركود (الرئيسي أو الإضافي) */
export function findByCode(c: Catalog, code: string) {
  const k = code.trim()
  if (!k) return undefined
  return c.variants.find(v => v.barcode === k) || c.variants.find(v => v.alt?.includes(k))
}

export function findVariant(c: Catalog, pid: string, size: string, color: string) {
  return (c.byProduct.get(pid) || []).find(v => v.size === size && v.color === color)
}

export type Level = 'ok' | 'low' | 'out'
export const levelOf = (q: number, min: number): Level => (q <= 0 ? 'out' : q <= min ? 'low' : 'ok')

/* ───────── المنتجات ───────── */

export interface ProductInput {
  id?: string
  name: string
  category: string
  material?: string
  price: number
  cost: number
  image?: string
  sizes: string[]
  colors: Color[]
  minStock: number
  sku?: string
  alts?: Record<string, string[]> // باركودات إضافية لكل مقاس
  barcodes?: Record<string, string> // `${size}|${color}` → باركود المصنع (فارغ = باركود داخلي تلقائي)
  qty?: Record<string, number> // `${size}|${color}` → الكمية المطلوبة: أولية للمقاس الجديد، وجرد (الفرق) للمقاس الموجود
}

export async function saveProduct(inp: ProductInput): Promise<string> {
  return db.transaction('rw', [db.products, db.variants, db.moves, db.kv], async () => {
    const colors = inp.colors.length ? inp.colors.map(c => c.name) : ['']
    let pid = inp.id
    if (pid) {
      await db.products.update(pid, {
        name: inp.name, category: inp.category, material: inp.material, price: inp.price, cost: inp.cost,
        image: inp.image, sizes: inp.sizes, colors: inp.colors, minStock: inp.minStock,
        ...(inp.sku ? { sku: inp.sku } : {}),
      })
    } else {
      pid = await db.products.add({
        name: inp.name, category: inp.category, material: inp.material, price: inp.price, cost: inp.cost,
        image: inp.image, sizes: inp.sizes, colors: inp.colors, minStock: inp.minStock,
        sku: inp.sku || await nextSku(), createdAt: Date.now(),
      })
    }
    const existing = await db.variants.where('productId').equals(pid).toArray()
    const now = Date.now()
    for (const size of inp.sizes) {
      for (const color of colors) {
        let v = existing.find(x => x.size === size && x.color === color)
        const bc = inp.barcodes?.[`${size}|${color}`]?.trim()
        const alt = inp.alts?.[`${size}|${color}`]
        if (v && ((bc && bc !== v.barcode) || (alt && alt.join() !== (v.alt || []).join()))) await db.variants.update(v.id!, { ...(bc ? { barcode: bc } : {}), ...(alt ? { alt } : {}) })
        const target = inp.qty?.[`${size}|${color}`]
        if (v && target !== undefined) {
          const cur = (await db.moves.where('variantId').equals(v.id!).toArray()).reduce((a, m) => a + m.qty, 0)
          if (target !== cur) await db.moves.add({ variantId: v.id!, productId: pid, qty: target - cur, kind: 'adjust', note: 'تعديل القطعة', by: currentWho() || undefined, at: now, date: localDate(now) })
          continue
        }
        if (!v) {
          const id = await db.variants.add({ productId: pid, size, color, barcode: bc || await nextBarcode(), ...(alt?.length ? { alt } : {}) })
          v = { id, productId: pid, size, color, barcode: '' }
        }
        const q = inp.qty?.[`${size}|${color}`] || 0
        if (q) await db.moves.add({ variantId: v.id!, productId: pid, qty: q, kind: 'init', at: now, date: localDate(now) })
      }
    }
    return pid
  })
}

/** ضبط كمية مقاس: يسجّل الفرق حركة جرد */
export async function setVariantQty(variantId: string, productId: string, target: number, note = 'جرد') {
  const cur = (await db.moves.where('variantId').equals(variantId).toArray()).reduce((s, m) => s + m.qty, 0)
  const diff = target - cur
  if (!diff) return
  const now = Date.now()
  await db.moves.add({ variantId, productId, qty: diff, kind: 'adjust', note, by: currentWho() || undefined, at: now, date: localDate(now) })
  await audit('adjust', `جرد: ${(await db.products.get(productId))?.name} — ${cur} ← ${target}`)
}

export async function addStock(variantId: string, productId: string, qty: number, kind: 'purchase' | 'adjust' | 'damage', note?: string) {
  const now = Date.now()
  await db.moves.add({ variantId, productId, qty, kind, note, by: currentWho() || undefined, at: now, date: localDate(now) })
  if (kind !== 'purchase') await audit('adjust', `${kind === 'damage' ? 'تلف' : 'تعديل'}: ${(await db.products.get(productId))?.name} (${qty > 0 ? '+' : ''}${qty})`)
}

/* ───────── البيع ───────── */

export interface CartLine { variantId: string; qty: number; price: number }

export function cartTotals(lines: { qty: number; price: number }[], discountPct: number, discountAmt: number) {
  const subtotal = lines.reduce((s, l) => s + l.qty * l.price, 0)
  const pctOff = Math.round((subtotal * discountPct) / 100)
  const discount = Math.min(subtotal, pctOff + discountAmt)
  return { subtotal, pctOff, discount, total: subtotal - discount }
}

function lineFrom(c: Catalog, l: CartLine): SaleLine {
  const v = c.byId.get(l.variantId)!
  const p = c.prodById.get(v.productId)!
  return { variantId: v.id!, productId: p.id!, name: p.name, size: v.size, color: v.color, qty: l.qty, price: l.price, cost: p.cost }
}

export async function checkout(opts: {
  catalog: Catalog
  lines: CartLine[]
  customer?: Customer
  discount: number
  method: PayMethod
  received?: number
  paidNow?: number // للكريدي: ما دُفع الآن
}): Promise<Sale> {
  const { catalog, lines, customer, discount, method } = opts
  const s = await getSettings()
  const saleLines = lines.filter(l => l.qty > 0).map(l => lineFrom(catalog, l))
  const subtotal = saleLines.reduce((a, l) => a + l.qty * l.price, 0)
  const total = subtotal - discount
  const paid = method === 'credit' ? Math.min(total, Math.max(0, opts.paidNow || 0)) : total
  const now = Date.now()
  return db.transaction('rw', [db.sales, db.moves, db.kv, db.audit], async () => {
    const no = await nextNo('sale')
    const sale: Sale = {
      no, kind: 'sale', at: now, date: localDate(now),
      customerId: customer?.id, customerName: customer?.name,
      lines: saleLines, subtotal, discount, total, method, paid, credit: total - paid,
      received: opts.received, cashier: currentWho() || s.cashier, device: syncRole.device, status: 'done',
    }
    sale.id = await db.sales.add(sale)
    if (discount > subtotal * 0.2) await audit('discount', `تخفيض ${discount} دج على التذكرة ${no}`)
    for (const l of saleLines)
      await db.moves.add({ variantId: l.variantId, productId: l.productId, qty: -l.qty, kind: 'sale', ref: no, at: now, date: sale.date })
    return sale
  })
}

/** الكميات المرتجعة سابقاً من فاتورة (لكل variant) */
export async function returnedFrom(saleId: string): Promise<Map<string, number>> {
  const m = new Map<string, number>()
  const linked = await db.sales.where('refSaleId').equals(saleId).filter(s => s.status === 'done').toArray()
  for (const s of linked) for (const l of s.lines) if (l.qty < 0) m.set(l.variantId, (m.get(l.variantId) || 0) - l.qty)
  return m
}

/**
 * إرجاع أو استبدال: أسطر مرتجعة (كمية موجبة هنا، تُخزَّن سالبة) + أسطر جديدة.
 * الفرق موجب = يدفعه الزبون، سالب = يُعاد له.
 */
export async function returnOrExchange(opts: {
  catalog: Catalog
  original: Sale
  back: { line: SaleLine; qty: number }[]
  out: CartLine[]
  method: PayMethod
  reason: string
}): Promise<Sale> {
  const { catalog, original, back, out, method, reason } = opts
  const s = await getSettings()
  // سعر القطعة المرتجعة = سعرها الفعلي بعد توزيع تخفيض الفاتورة نسبياً
  const ratio = original.subtotal > 0 ? original.total / original.subtotal : 1
  const backLines: SaleLine[] = back.filter(b => b.qty > 0).map(b => ({
    ...b.line, qty: -b.qty, price: Math.round(b.line.price * ratio * 100) / 100,
  }))
  const outLines = out.filter(l => l.qty > 0).map(l => lineFrom(catalog, l))
  const all = [...backLines, ...outLines]
  const total = all.reduce((a, l) => a + l.qty * l.price, 0)
  const kind = outLines.length ? 'exchange' : 'return'
  const now = Date.now()
  // إن كانت الفاتورة الأصلية بالكريدي وبقي دين: الاسترداد يُخصم من الدين أولاً
  let credit = 0
  let paid = total
  if (total < 0 && original.customerId) {
    const bal = await customerBalance(original.customerId)
    const fromDebt = Math.min(bal, -total)
    credit = -fromDebt
    paid = total + fromDebt
  } else if (total > 0 && method === 'credit') {
    credit = total
    paid = 0
  }
  return db.transaction('rw', [db.sales, db.moves, db.kv, db.custPays], async () => {
    const no = await nextNo(kind)
    const sale: Sale = {
      no, kind, refSaleId: original.id, refNo: original.no, at: now, date: localDate(now),
      customerId: original.customerId, customerName: original.customerName,
      lines: all, subtotal: total, discount: 0, total, method: total < 0 && method === 'credit' ? 'cash' : method,
      paid, credit, reason, cashier: currentWho() || s.cashier, device: syncRole.device, status: 'done',
    }
    sale.id = await db.sales.add(sale)
    for (const l of all)
      await db.moves.add({ variantId: l.variantId, productId: l.productId, qty: -l.qty, kind: l.qty < 0 ? 'return' : 'sale', ref: no, at: now, date: sale.date })
    return sale
  })
}

/** إلغاء مستند: علامة «ملغى» + حركات عكسية (لا حذف) */
export async function voidSale(sale: Sale) {
  const now = Date.now()
  await db.transaction('rw', [db.sales, db.moves, db.audit], async () => {
    await db.sales.update(sale.id!, { status: 'void' })
    await audit('void', `إلغاء ${sale.no} (${sale.total} دج)`)
    for (const l of sale.lines)
      await db.moves.add({ variantId: l.variantId, productId: l.productId, qty: l.qty, kind: 'void', ref: sale.no, at: now, date: localDate(now) })
  })
}

/* ───────── الزبائن والكريدي ───────── */

export async function customerBalance(customerId: string) {
  const sales = await db.sales.where('customerId').equals(customerId).filter(s => s.status === 'done').toArray()
  const pays = await db.custPays.where('customerId').equals(customerId).toArray()
  return sales.reduce((a, s) => a + (s.credit || 0), 0) - pays.reduce((a, p) => a + p.amount, 0)
}

export async function allBalances(): Promise<Map<string, number>> {
  const m = new Map<string, number>()
  await db.sales.filter(s => s.status === 'done' && !!s.customerId && !!s.credit).each(s => m.set(s.customerId!, (m.get(s.customerId!) || 0) + s.credit))
  await db.custPays.each(p => m.set(p.customerId, (m.get(p.customerId) || 0) - p.amount))
  return m
}

export const TIERS: Record<Customer['tier'], { label: string; cls: string }> = {
  normal: { label: 'عادي', cls: 'bg-sc text-muted' },
  vip: { label: 'VIP', cls: 'bg-gold-soft/60 text-gold-deep' },
  gold: { label: 'VIP ذهبي', cls: 'bg-ink text-gold-soft' },
}

export const METHODS: Record<PayMethod, string> = {
  cash: 'نقداً',
  card: 'بطاقة CIB / الذهبية',
  baridimob: 'بريدي موب',
  credit: 'كريدي (دين)',
}

/* ───────── التقارير ───────── */

export interface DayStats {
  sales: number; count: number; pieces: number; returns: number; profit: number; cash: number; credit: number
  hourly: number[]; byCat: Map<string, number>
}

export async function statsFor(from: string, to: string, catalog?: Catalog): Promise<DayStats> {
  const list = await db.sales.where('date').between(from, to, true, true).filter(s => s.status === 'done').toArray()
  const st: DayStats = { sales: 0, count: 0, pieces: 0, returns: 0, profit: 0, cash: 0, credit: 0, hourly: Array(24).fill(0), byCat: new Map() }
  for (const s of list) {
    st.sales += s.total
    if (s.kind === 'sale') st.count++
    if (s.method === 'cash') st.cash += s.paid
    st.credit += s.credit
    const ratio = s.subtotal ? s.total / s.subtotal : 1
    st.hourly[new Date(s.at).getHours()] += s.total
    for (const l of s.lines) {
      if (l.qty > 0) st.pieces += l.qty
      else st.returns += -l.qty * l.price
      st.profit += l.qty * (l.price * (s.kind === 'sale' ? ratio : 1) - l.cost)
      const cat = catalog?.prodById.get(l.productId)?.category || 'أخرى'
      st.byCat.set(cat, (st.byCat.get(cat) || 0) + l.qty * l.price * (s.kind === 'sale' ? ratio : 1))
    }
  }
  return st
}

export async function bestSellers(days: number) {
  const from = addDays(localDate(), -days + 1)
  const list = await db.sales.where('date').aboveOrEqual(from).filter(s => s.status === 'done').toArray()
  const m = new Map<string, { qty: number; amount: number }>()
  for (const s of list) for (const l of s.lines) {
    const r = m.get(l.productId) || { qty: 0, amount: 0 }
    r.qty += l.qty
    r.amount += l.qty * l.price
    m.set(l.productId, r)
  }
  return [...m.entries()].filter(([, r]) => r.qty > 0).sort((a, b) => b[1].qty - a[1].qty)
}

/* ───────── بيانات تجريبية ───────── */

let seeding: Promise<void> | null = null
export function seedDemo(_force = true) {
  return (seeding ||= doSeed())
}
async function doSeed() {
  await db.kv.put({ key: 'seeded', value: true })
  if ((await db.products.count()) > 0) return
  const items: (Omit<ProductInput, 'qty' | 'minStock'> & { q: number[][] })[] = [
    { name: 'حذاء كعب ستيليتو كلاسيك', category: 'أحذية نسائية', material: 'جلد طبيعي مطفي', price: 8500, cost: 4800,
      sizes: ['36', '37', '38', '39', '40'], colors: [{ name: 'أسود', hex: '#111111' }, { name: 'بيج', hex: '#D8C3A5' }], q: [[2, 4, 3, 1, 0], [1, 2, 2, 0, 1]] },
    { name: 'حذاء لوفر جلد إيطالي', category: 'أحذية رجالية', material: 'جلد عجل طبيعي', price: 9800, cost: 5600,
      sizes: ['40', '41', '42', '43', '44'], colors: [{ name: 'بني', hex: '#6B4226' }, { name: 'أسود', hex: '#111111' }], q: [[3, 5, 2, 4, 1], [2, 2, 3, 1, 0]] },
    { name: 'فستان سهرة كريب مطرّز', category: 'أزياء نسائية', material: 'كريب ومطرّز يدوي', price: 16500, cost: 9200,
      sizes: ['S', 'M', 'L', 'XL'], colors: [{ name: 'أخضر', hex: '#1F5F4A' }], q: [[2, 1, 3, 0]] },
    { name: 'بليزر رسمي بقصّة عصرية', category: 'ملابس رجالية', material: 'صوف ممزوج', price: 14500, cost: 8100,
      sizes: ['48', '50', '52', '54'], colors: [{ name: 'رمادي', hex: '#8A8D91' }, { name: 'كحلي', hex: '#1E2A44' }], q: [[2, 3, 2, 1], [1, 2, 0, 1]] },
    { name: 'قميص كتان فاخر', category: 'ملابس رجالية', material: 'كتان طبيعي', price: 4200, cost: 2100,
      sizes: ['S', 'M', 'L', 'XL'], colors: [{ name: 'بيج', hex: '#D8C3A5' }, { name: 'أبيض', hex: '#F5F5F0' }], q: [[3, 6, 5, 2], [4, 5, 3, 2]] },
    { name: 'بدلة نسائية حريرية', category: 'أزياء نسائية', material: 'حرير بلون عاجي', price: 18900, cost: 10500,
      sizes: ['36', '38', '40', '42'], colors: [], q: [[1, 2, 1, 0]] },
    { name: 'حقيبة يد جلد كلاسيكية', category: 'حقائب وإكسسوارات', material: 'جلد مُعالج', price: 7200, cost: 3900,
      sizes: ['موحّد'], colors: [{ name: 'جملي', hex: '#B8865B' }, { name: 'أسود', hex: '#111111' }], q: [[4], [2]] },
    { name: 'حذاء رياضي أطفال', category: 'أطفال', material: 'قماش وجلد', price: 3900, cost: 2000,
      sizes: ['28', '29', '30', '31', '32'], colors: [{ name: 'أبيض', hex: '#F5F5F0' }], q: [[3, 4, 2, 5, 1]] },
  ]
  const ids: string[] = []
  for (const it of items) {
    const qty: Record<string, number> = {}
    const cols = it.colors.length ? it.colors.map(c => c.name) : ['']
    cols.forEach((c, ci) => it.sizes.forEach((sz, si) => { qty[`${sz}|${c}`] = it.q[ci]?.[si] || 0 }))
    ids.push(await saveProduct({ ...it, minStock: 1, qty }))
  }
  const c1 = await db.customers.add({ name: 'سارة بن علي', phone: '0550 12 34 56', tier: 'gold', discountPct: 5, createdAt: Date.now() })
  await db.customers.add({ name: 'كريم مراد', phone: '0661 22 33 44', tier: 'vip', discountPct: 3, createdAt: Date.now() })
  await db.customers.add({ name: 'نوال حداد', phone: '0770 98 76 54', tier: 'normal', discountPct: 0, createdAt: Date.now() })

  // مبيعات اليوم والأيام السابقة لتعبئة الرئيسية
  const variants = await db.variants.toArray()
  const prods = new Map((await db.products.toArray()).map(p => [p.id!, p]))
  const hours = [10, 11, 13, 16, 17, 18, 18, 19, 20]
  let seq = 0
  for (let d = 6; d >= 0; d--) {
    const day = addDays(localDate(), -d)
    const n = d === 0 ? 6 : 3 + (d % 3)
    for (let k = 0; k < n; k++) {
      const v = variants[(seq * 7 + k * 3) % variants.length]
      const p = prods.get(v.productId)!
      const [y, m, dd] = day.split('-').map(Number)
      const h = hours[(seq + k) % hours.length]
      const at = new Date(y, m - 1, dd, d === 0 ? Math.min(h, new Date().getHours()) : h, (k * 13) % 60).getTime()
      seq++
      const no = await nextNo('sale')
      const cust = k === 1 ? await db.customers.get(c1) : undefined
      const sub = p.price
      const disc = cust ? Math.round(sub * cust.discountPct / 100) : 0
      await db.sales.add({
        no, kind: 'sale', at, date: day, customerId: cust?.id, customerName: cust?.name,
        lines: [{ variantId: v.id!, productId: p.id!, name: p.name, size: v.size, color: v.color, qty: 1, price: p.price, cost: p.cost }],
        subtotal: sub, discount: disc, total: sub - disc, method: k % 3 === 2 ? 'card' : 'cash', paid: sub - disc, credit: 0,
        cashier: 'صاحب المحل', status: 'done',
      })
      await db.moves.add({ variantId: v.id!, productId: p.id!, qty: -1, kind: 'sale', ref: no, at, date: day })
    }
  }
  void ids
}

/** هل الباركود مستعمل لقطعة أخرى؟ يعيد اسمها ومقاسها */
export async function barcodeTaken(code: string, exceptVariantId?: string): Promise<string | null> {
  const all = [...await db.variants.where('barcode').equals(code).toArray(), ...await db.variants.where('alt').equals(code).toArray()]
  const v = all.find(x => x.id !== exceptVariantId)
  if (!v) return null
  const p = await db.products.get(v.productId)
  return p ? `${p.name} — ${v.size}${v.color ? ' ' + v.color : ''}` : null
}
