import Dexie, { type Table } from 'dexie'
import { getLang } from './i18n'

export type Color = { name: string; hex: string }
export type ID = string

/** حقول المزامنة على كل سجل يتزامن */
export interface SyncFields { id?: ID; upd?: number; dirty?: 0 | 1; sv?: number; dev?: string }

export interface Product extends SyncFields {
  name: string
  category: string
  material?: string
  price: number
  cost: number
  image?: string // dataURL (مصغّرة)
  sizes: string[]
  colors: Color[] // فارغة = لون واحد بدون اسم
  minStock: number // تنبيه عند الوصول إليه أو أقل
  sku: string
  archived?: boolean
  createdAt: number
}

export interface Variant extends SyncFields {
  productId: ID
  size: string
  color: string // اسم اللون أو ''
  barcode: string
  alt?: string[] // باركودات إضافية للمقاس نفسه (غلاف آخر، مورّد آخر…)
}

export type MoveKind = 'init' | 'purchase' | 'adjust' | 'sale' | 'return' | 'void' | 'damage' | 'supreturn'

export interface Move extends SyncFields {
  variantId: ID
  productId: ID
  qty: number // موجبة دخول، سالبة خروج
  kind: MoveKind
  ref?: string
  note?: string
  by?: string
  at: number
  date: string // YYYY-MM-DD محلي
}

export type PayMethod = 'cash' | 'card' | 'baridimob' | 'credit'

export interface SaleLine {
  variantId: ID
  productId: ID
  name: string
  size: string
  color: string
  qty: number // سالبة للقطعة المرتجعة
  price: number
  cost: number
}

export type SaleKind = 'sale' | 'return' | 'exchange'

export interface Sale extends SyncFields {
  no: string
  kind: SaleKind
  refSaleId?: ID
  refNo?: string
  at: number
  date: string
  customerId?: ID
  customerName?: string
  lines: SaleLine[]
  subtotal: number // مجموع الأسطر
  discount: number // تخفيض (موجب)
  total: number // الصافي (سالب = مبلغ مُعاد للزبون)
  method: PayMethod
  paid: number // ما قبضه المحل فعلاً (سالب = ما أعاده)
  credit: number // ما بقي ديناً على الزبون
  received?: number // المبلغ المسلَّم نقداً (لحساب الباقي)
  reason?: string
  note?: string
  cashier?: string
  device?: string
  status: 'done' | 'void'
}

export interface Customer extends SyncFields {
  name: string
  phone: string
  tier: 'normal' | 'vip' | 'gold'
  discountPct: number
  notes?: string
  createdAt: number
}

export interface CustPay extends SyncFields {
  customerId: ID
  amount: number
  method?: PayMethod
  at: number
  date: string
  note?: string
  by?: string
  device?: string
}

export interface Supplier extends SyncFields {
  name: string
  phone: string
  address?: string
  createdAt: number
}

export interface PurchaseLine { variantId: ID; productId: ID; name: string; size: string; color: string; qty: number; cost: number }

export interface Purchase extends SyncFields {
  no: string
  kind: 'purchase' | 'return'
  supplierId: ID
  supplierName: string
  at: number
  date: string
  lines: PurchaseLine[]
  total: number // سالب للإرجاع
  paid: number // نقداً من الصندوق (سالب = مسترد)
  note?: string
  by?: string
  device?: string
  status: 'done' | 'void'
}

export interface SupPay extends SyncFields { supplierId: ID; amount: number; at: number; date: string; note?: string; by?: string; device?: string }

export interface Expense extends SyncFields { category: string; amount: number; note?: string; fromDrawer: boolean; at: number; date: string; by?: string; device?: string }

export interface CashMove extends SyncFields { amount: number; reason: string; at: number; date: string; by?: string; device?: string } // + إدخال، − إخراج

export interface Closing extends SyncFields {
  no: string
  from: number
  at: number
  date: string
  device: string
  by?: string
  opening: number
  sales: number; cashSales: number; cardSales: number; mobSales: number; creditSales: number
  refunds: number; custPays: number; expenses: number; supPays: number; cashIn: number; cashOut: number
  expected: number
  counted: number
  diff: number
  tickets: number
  pieces: number
  note?: string
}

export type PermissionKey =
  | 'viewDashboard'
  | 'viewRevenue'
  | 'viewReports'
  | 'manageStock'
  | 'manageSuppliers'
  | 'manageExpenses'
  | 'manageSettings'
  | 'changeCurrency'
  | 'giveBigDiscount'
  | 'voidSales'

export type UserRole = 'manager' | 'worker'

export interface User extends SyncFields {
  name: string
  pin: string
  active: boolean
  role?: UserRole
  permissions?: Partial<Record<PermissionKey, boolean>>
  createdAt: number
}

export interface Audit extends SyncFields { kind: string; text: string; by?: string; device?: string; at: number; date: string }

export interface Config extends SyncFields { value: unknown } // id = 'settings' …

export interface Held {
  id?: number
  at: number
  label: string
  customerId?: ID
  lines: { variantId: ID; qty: number; price: number }[]
}

export interface KV { key: string; value: unknown }

/** الجداول التي تتزامن بين الحاسوب والهواتف */
export const SYNC_TABLES = ['products', 'variants', 'moves', 'sales', 'customers', 'custPays', 'suppliers', 'purchases', 'supPays', 'expenses', 'cashMoves', 'closings', 'users', 'audit', 'config'] as const
export type SyncTable = (typeof SYNC_TABLES)[number]

const S = 'id, upd, dirty, sv'

class ModeDB extends Dexie {
  products!: Table<Product, ID>
  variants!: Table<Variant, ID>
  moves!: Table<Move, ID>
  sales!: Table<Sale, ID>
  customers!: Table<Customer, ID>
  custPays!: Table<CustPay, ID>
  suppliers!: Table<Supplier, ID>
  purchases!: Table<Purchase, ID>
  supPays!: Table<SupPay, ID>
  expenses!: Table<Expense, ID>
  cashMoves!: Table<CashMove, ID>
  closings!: Table<Closing, ID>
  users!: Table<User, ID>
  audit!: Table<Audit, ID>
  config!: Table<Config, ID>
  held!: Table<Held, number>
  kv!: Table<KV, string>
  constructor() {
    super('modepro-data')
    this.version(1).stores({
      products: `${S}, name, category, sku, archived`,
      variants: `${S}, productId, barcode`,
      moves: `${S}, variantId, productId, kind, date, ref`,
      sales: `${S}, no, kind, date, at, customerId, refSaleId, status`,
      customers: `${S}, name, phone`,
      custPays: `${S}, customerId, date, at`,
      suppliers: `${S}, name`,
      purchases: `${S}, no, supplierId, date, at`,
      supPays: `${S}, supplierId, date, at`,
      expenses: `${S}, date, at, category`,
      cashMoves: `${S}, date, at`,
      closings: `${S}, at, device`,
      users: `${S}, name`,
      audit: `${S}, at, date, kind`,
      config: S,
      held: '++id, at',
      kv: 'key',
    })
    this.version(2).stores({ variants: `${S}, productId, barcode, *alt` })
    for (const t of SYNC_TABLES) {
      const table = this.table(t)
      table.hook('creating', function (_pk, obj) {
        const now = Date.now()
        if (!obj.id) obj.id = uid()
        if (applying) return obj.id
        obj.upd = now
        obj.dirty = 1
        obj.dev = DEVICE()
        if (IS_SERVER()) obj.sv = mono()
        return obj.id
      })
      table.hook('updating', function (mods) {
        if (applying) return undefined
        void mods
        return { upd: Date.now(), dirty: 1, ...(IS_SERVER() ? { sv: mono() } : {}) }
      })
    }
  }
}

/* ───────── المعرّفات وساعة الخادم ───────── */

export function uid() {
  const a = new Uint8Array(10)
  crypto.getRandomValues(a)
  return Date.now().toString(36) + Array.from(a, b => (b % 36).toString(36)).join('')
}
let applying = false
/** تطبيق بيانات قادمة من المزامنة دون تعليمها «معدّلة» */
export async function applyRemote(fn: () => Promise<void>) {
  applying = true
  try { await fn() } finally { applying = false }
}
let lastMono = 0
export function mono() { lastMono = Math.max(lastMono + 1, Date.now()); return lastMono }
/** يُضبط من sync.ts */
export const syncRole = { device: '', server: false }
const DEVICE = () => syncRole.device
const IS_SERVER = () => syncRole.server

export const db = new ModeDB()

/* ───────── أدوات ───────── */

export const pad = (n: number, w = 2) => String(n).padStart(w, '0')
export const localDate = (t = Date.now()) => {
  const d = new Date(t)
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}
export const addDays = (date: string, n: number) => {
  const [y, m, d] = date.split('-').map(Number)
  return localDate(new Date(y, m - 1, d + n).getTime())
}

export type CurrencyCode = 'DZD' | 'EUR' | 'USD' | 'MAD' | 'TND' | 'SAR'

export const CURRENCIES: Record<CurrencyCode, { code: CurrencyCode; symbolAr: string; symbolFr: string; labelAr: string; labelFr: string }> = {
  DZD: { code: 'DZD', symbolAr: 'دج', symbolFr: 'DA', labelAr: 'دينار جزائري (دج)', labelFr: 'Dinar algérien (DA)' },
  EUR: { code: 'EUR', symbolAr: '€', symbolFr: '€', labelAr: 'يورو (€)', labelFr: 'Euro (€)' },
  USD: { code: 'USD', symbolAr: '$', symbolFr: '$', labelAr: 'دولار أمريكي ($)', labelFr: 'Dollar US ($)' },
  MAD: { code: 'MAD', symbolAr: 'د.م', symbolFr: 'MAD', labelAr: 'درهم مغربي (د.م)', labelFr: 'Dirham marocain (MAD)' },
  TND: { code: 'TND', symbolAr: 'د.ت', symbolFr: 'TND', labelAr: 'دينار تونسي (د.ت)', labelFr: 'Dinar tunisien (TND)' },
  SAR: { code: 'SAR', symbolAr: 'ر.س', symbolFr: 'SAR', labelAr: 'ريال سعودي (ر.س)', labelFr: 'Riyal saoudien (SAR)' },
}

let activeCurrency: CurrencyCode = (() => {
  try {
    const c = localStorage.getItem('mp_currency') as CurrencyCode | null
    return c && CURRENCIES[c] ? c : 'DZD'
  } catch { return 'DZD' }
})()

export function getCurrency(): CurrencyCode { return activeCurrency }
export function setCurrencyDisplay(code: CurrencyCode) {
  if (!CURRENCIES[code]) return
  activeCurrency = code
  try { localStorage.setItem('mp_currency', code) } catch { /* ignore */ }
}

/** تنسيق المبلغ بالعملة المختارة */
export function money(v: number, withUnit = true) {
  const neg = v < 0
  const n = Math.round(Math.abs(v) * 100) / 100
  const [i, f] = n.toFixed(2).split('.')
  const int = i.replace(/\B(?=(\d{3})+(?!\d))/g, ' ')
  const s = (neg ? '-' : '') + int + (f !== '00' ? ',' + f : '')
  const cur = CURRENCIES[activeCurrency] || CURRENCIES.DZD
  const unit = getLang() === 'fr' ? cur.symbolFr : cur.symbolAr
  return '⁦' + s + (withUnit ? ' ' + unit : '') + '⁩'
}
export const num = (v: number) => '⁦' + String(v).replace(/\B(?=(\d{3})+(?!\d))/g, ' ') + '⁩'

export const timeOf = (t: number) => new Date(t).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })
export const dateOf = (t: number) => new Date(t).toLocaleDateString('fr-FR')

export const AR_DAYS = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت']
export const AR_MONTHS = ['جانفي', 'فيفري', 'مارس', 'أفريل', 'ماي', 'جوان', 'جويلية', 'أوت', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر']
export const FR_DAYS = ['Dimanche', 'Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi']
export const FR_MONTHS = ['Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin', 'Juillet', 'Août', 'Septembre', 'Octobre', 'Novembre', 'Décembre']
export const longDate = (t = Date.now()) => {
  const d = new Date(t)
  if (getLang() === 'fr') return `${FR_DAYS[d.getDay()]} ${d.getDate()} ${FR_MONTHS[d.getMonth()]}`
  return `${AR_DAYS[d.getDay()]} ${d.getDate()} ${AR_MONTHS[d.getMonth()]}`
}

/* ───────── الإعدادات ───────── */

export interface Settings {
  shopName: string
  shopTag: string
  address: string
  phone: string
  nif: string
  rc: string
  footer: string
  logo?: string // شعار المحل على التذكرة
  tva: number // 0 = لا تظهر
  cashier: string
  minStockDefault: number
  currency?: CurrencyCode
  lang?: 'ar' | 'fr'
}

export const DEFAULT_SETTINGS: Settings = {
  shopName: 'بوتيك الأناقة',
  shopTag: 'ملابس وأحذية',
  address: '',
  phone: '',
  nif: '',
  rc: '',
  footer: 'شكراً لزيارتكم — الاستبدال خلال 7 أيام بالفاتورة',
  tva: 0,
  cashier: 'صاحب المحل',
  minStockDefault: 2,
  currency: 'DZD',
  lang: 'ar',
}

export async function getSettings(): Promise<Settings> {
  const r = await db.config.get('settings')
  const local = (await db.kv.get('localCashier'))?.value as string | undefined
  const s = { ...DEFAULT_SETTINGS, ...((r?.value as Partial<Settings>) || {}) }
  if (s.currency) setCurrencyDisplay(s.currency)
  return local ? { ...s, cashier: local } : s
}
export async function saveSettings(s: Settings) {
  if (s.currency) setCurrencyDisplay(s.currency)
  await db.config.put({ id: 'settings', value: s })
}

/* ───────── المقاسات والألوان الجاهزة ───────── */

export const SIZE_PRESETS: { key: string; label: string; sizes: string[] }[] = [
  { key: 'shoes-w', label: 'أحذية نسائية (35–41)', sizes: ['35', '36', '37', '38', '39', '40', '41'] },
  { key: 'shoes-m', label: 'أحذية رجالية (39–45)', sizes: ['39', '40', '41', '42', '43', '44', '45'] },
  { key: 'shoes-k', label: 'أحذية أطفال (24–34)', sizes: ['24', '25', '26', '27', '28', '29', '30', '31', '32', '33', '34'] },
  { key: 'letters', label: 'حروف (XS–XXL)', sizes: ['XS', 'S', 'M', 'L', 'XL', 'XXL'] },
  { key: 'suit', label: 'بدلات (46–56)', sizes: ['46', '48', '50', '52', '54', '56'] },
  { key: 'pants', label: 'سراويل (36–46)', sizes: ['36', '38', '40', '42', '44', '46'] },
  { key: 'kids', label: 'أطفال (بالعمر)', sizes: ['2س', '4س', '6س', '8س', '10س', '12س', '14س'] },
  { key: 'one', label: 'مقاس موحّد', sizes: ['موحّد'] },
]

export const COLOR_PRESETS: Color[] = [
  { name: 'أسود', hex: '#111111' },
  { name: 'أبيض', hex: '#F5F5F0' },
  { name: 'بني', hex: '#6B4226' },
  { name: 'بيج', hex: '#D8C3A5' },
  { name: 'كحلي', hex: '#1E2A44' },
  { name: 'رمادي', hex: '#8A8D91' },
  { name: 'أحمر', hex: '#B3261E' },
  { name: 'عنابي', hex: '#6D1A36' },
  { name: 'أخضر', hex: '#1F5F4A' },
  { name: 'أزرق', hex: '#2F5DA8' },
  { name: 'وردي', hex: '#E8A1B0' },
  { name: 'ذهبي', hex: '#C29B38' },
  { name: 'فضي', hex: '#C0C0C0' },
  { name: 'جملي', hex: '#B8865B' },
]

export const DEFAULT_CATEGORIES = ['أحذية نسائية', 'أحذية رجالية', 'أزياء نسائية', 'ملابس رجالية', 'أطفال', 'حقائب وإكسسوارات']

/* ───────── الباركود الداخلي: EAN-13 يبدأ بـ 20 ───────── */

export function ean13(body12: string) {
  const d = body12.split('').map(Number)
  const sum = d.reduce((s, x, i) => s + x * (i % 2 ? 3 : 1), 0)
  return body12 + ((10 - (sum % 10)) % 10)
}
async function bump(key: string, start = 0) {
  return db.transaction('rw', db.kv, async () => {
    const r = await db.kv.get(key)
    const n = ((r?.value as number) || start) + 1
    await db.kv.put({ key, value: n })
    return n
  })
}
/** حرف الجهاز في الترقيم: الحاسوب الرئيسي دون حرف، الهاتف بحرف */
export const devTag = { letter: '', digit: '0' }

export async function nextBarcode(): Promise<string> {
  const n = await bump('barcodeSeq')
  return ean13('2' + devTag.digit + pad(n, 10))
}
export async function nextSku(): Promise<string> {
  const n = await bump('skuSeq', 1000)
  return 'MP-' + (devTag.letter ? devTag.letter : '') + n
}

/** رقم المستند: 000125 للبيع، R-0012 للإرجاع، X-0008 للاستبدال، A-0001 للشراء، Z-0001 للإغلاق */
export type DocKind = SaleKind | 'purchase' | 'supreturn' | 'closing'
const PREFIX: Record<DocKind, string> = { sale: '', return: 'R-', exchange: 'X-', purchase: 'A-', supreturn: 'RF-', closing: 'Z-' }
export async function nextNo(kind: DocKind): Promise<string> {
  const n = await bump('seq_' + kind)
  const body = kind === 'sale' ? pad(n, 6) : pad(n, 4)
  const dev = devTag.letter ? devTag.letter + (kind === 'sale' ? '-' : '') : ''
  return PREFIX[kind] + dev + body
}

/** صحة رقم EAN-13 (رقم التحقق) */
export function isEan13(code: string) {
  return /^\d{13}$/.test(code) && ean13(code.slice(0, 12)) === code
}