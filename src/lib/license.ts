import { ed25519 } from '@noble/curves/ed25519.js'
import { db, localDate } from './db'
import { platformPrefix } from './native'
import { TRIAL_TOTAL, trialPlan, setLimited } from './trial'

/* ───────── الترخيص ─────────
 * تجربة: 5 أيام كاملة ثم وضع محدود حتى 30 يوماً (lib/trial.ts)، ثم رمز سنوي:
 *   MP1.<base64url(JSON {n, d:[أرقام الأجهزة], e:'YYYY-MM-DD', i:'YYYY-MM-DD'})>.<base64url(توقيع Ed25519)>
 * التوقيع على النص «MP1.<البيانات>» بالمفتاح الخاص نفسه للتطبيقات الأخرى.
 */

export const PUBLIC_KEY = (import.meta.env.VITE_TEST_PUB as string | undefined) || 'e4ddf4193fef62471058dd9cc8e5f20f51c5773e0d158ddbb4d5cd7480a992e9'
/** مدة التجربة الكاملة قبل «الحل الوسط» (لمن بدأ قبل 6 ديسمبر 2026) */
const LEGACY_FULL_DAYS = 4
export const TRIAL_DAYS = TRIAL_TOTAL
/** الجهاز المرتبط يبقى مفعّلاً بترخيص الحاسوب ما دام آخر اتصال ناجح خلال هذه المدة */
export const INHERIT_DAYS = 45
const PREFIX = 'MP1'

const hex = (h: string) => Uint8Array.from(h.match(/../g)!.map(b => parseInt(b, 16)))
export function b64urlDecode(s: string): Uint8Array {
  const b = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4))
  return Uint8Array.from(b, c => c.charCodeAt(0))
}

export interface LicensePayload { n: string; d: string[]; e: string; i: string }

export function parseCode(code: string): { ok: true; p: LicensePayload } | { ok: false; why: string } {
  const parts = code.trim().replace(/\s+/g, '').split('.')
  if (parts.length !== 3 || parts[0] !== PREFIX) return { ok: false, why: 'صيغة الرمز غير صحيحة (يبدأ بـ MP1)' }
  try {
    const sig = b64urlDecode(parts[2])
    const okSig = ed25519.verify(sig, new TextEncoder().encode(`${PREFIX}.${parts[1]}`), hex(PUBLIC_KEY))
    if (!okSig) return { ok: false, why: 'الرمز غير صالح (التوقيع لا يطابق)' }
    const p = JSON.parse(new TextDecoder().decode(b64urlDecode(parts[1]))) as LicensePayload
    return { ok: true, p }
  } catch {
    return { ok: false, why: 'الرمز غير صالح' }
  }
}

/* رقم الجهاز: عشوائي ثابت، يبدأ بـ A- (أندرويد) أو W- (ويندوز) أو B- (متصفح) */
const ALPH = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
function randomId() {
  const a = new Uint8Array(12)
  crypto.getRandomValues(a)
  const s = Array.from(a, b => ALPH[b % ALPH.length]).join('')
  return `${platformPrefix()}-${s.slice(0, 4)}-${s.slice(4, 8)}-${s.slice(8, 12)}`
}
export async function deviceId(): Promise<string> {
  let id = localStorage.getItem('mp_dev') || ((await db.kv.get('deviceId'))?.value as string | undefined)
  if (!id || id[0] !== platformPrefix()) id = randomId()
  localStorage.setItem('mp_dev', id)
  await db.kv.put({ key: 'deviceId', value: id })
  return id
}

export interface LicenseStatus {
  state: 'trial' | 'licensed' | 'expired'
  daysLeft: number
  device: string
  name?: string
  expires?: string
  trialEnd?: string
  via?: 'pc'
  /** الوضع المحدود من التجربة (بعد الأيام الكاملة) */
  limited?: boolean
  fullLeft?: number
}

const dayMs = 86400000
const daysBetween = (a: string, b: string) => Math.round((new Date(b + 'T12:00').getTime() - new Date(a + 'T12:00').getTime()) / dayMs)

/** «اليوم» محمي من إرجاع ساعة الجهاز إلى الوراء */
async function safeToday() {
  const last = ((await db.kv.get('lastSeen'))?.value as string) || localStorage.getItem('mp_seen') || ''
  let t = localDate()
  if (last && t < last) t = last
  await db.kv.put({ key: 'lastSeen', value: t })
  localStorage.setItem('mp_seen', t)
  return t
}

export async function licenseStatus(): Promise<LicenseStatus> {
  const st = await licenseStatusRaw()
  setLimited(st.state === 'trial' && !!st.limited, st.daysLeft)
  return st
}

async function licenseStatusRaw(): Promise<LicenseStatus> {
  const device = await deviceId()
  const today = await safeToday()
  const code = ((await db.kv.get('license'))?.value as string) || localStorage.getItem('mp_lic') || ''
  if (code) {
    const r = parseCode(code)
    if (r.ok && r.p.d.includes(device)) {
      const left = daysBetween(today, r.p.e)
      if (left >= 0) return { state: 'licensed', daysLeft: left, device, name: r.p.n, expires: r.p.e }
      return { state: 'expired', daysLeft: 0, device, name: r.p.n, expires: r.p.e }
    }
  }
  // جهاز مرتبط بحاسوب مفعّل: يرث ترخيصه
  const inh = await inheritedLicense(today)
  if (inh) return { state: 'licensed', daysLeft: daysBetween(today, inh.e), device, name: inh.n, expires: inh.e, via: 'pc' }
  let start = ((await db.kv.get('trialStart'))?.value as string) || localStorage.getItem('mp_trial') || ''
  if (!start) start = today
  await db.kv.put({ key: 'trialStart', value: start })
  localStorage.setItem('mp_trial', start)
  const t0 = new Date(start + 'T12:00').getTime()
  const tp = trialPlan(t0, new Date(today + 'T12:00').getTime(), LEGACY_FULL_DAYS)
  const end = new Date(t0 + tp.total * dayMs)
  return { state: tp.left > 0 ? 'trial' : 'expired', daysLeft: tp.left, device, trialEnd: localDate(end.getTime()), limited: tp.limited, fullLeft: tp.fullLeft }
}

export async function activate(code: string): Promise<{ ok: boolean; msg: string }> {
  const device = await deviceId()
  const r = parseCode(code)
  if (!r.ok) return { ok: false, msg: r.why }
  if (!r.p.d.includes(device)) return { ok: false, msg: `هذا الرمز ليس لهذا الجهاز (${device})` }
  if (r.p.e < (await safeToday())) return { ok: false, msg: `انتهت صلاحية هذا الرمز في ${r.p.e}` }
  const clean = code.trim().replace(/\s+/g, '')
  await db.kv.put({ key: 'license', value: clean })
  localStorage.setItem('mp_lic', clean)
  return { ok: true, msg: `فُعّل الترخيص باسم «${r.p.n}» حتى ${r.p.e}` }
}

/* ───────── وراثة ترخيص الحاسوب الرئيسي ─────────
 * الخادم يرسل رمزه ورقم جهازه مع كل مزامنة؛ الهاتف يتحقق من التوقيع ويحفظهما مع وقت آخر اتصال.
 */

export interface Inherited { code: string; device: string; at: number }

/** يُستدعى في الحاسوب: ما يُرسل إلى الهواتف */
export async function serverLicense(): Promise<{ code: string; device: string } | null> {
  const st = await licenseStatus()
  if (st.state !== 'licensed' || st.via) return null
  const code = ((await db.kv.get('license'))?.value as string) || localStorage.getItem('mp_lic') || ''
  return code ? { code, device: st.device } : null
}

/** يُستدعى في الهاتف بعد كل رد من الحاسوب */
export async function receiveServerLicense(lic: { code: string; device: string } | null | undefined) {
  if (!lic) { await db.kv.delete('inherited'); return }
  const r = parseCode(lic.code)
  if (!r.ok || !r.p.d.includes(lic.device)) { await db.kv.delete('inherited'); return }
  await db.kv.put({ key: 'inherited', value: { code: lic.code, device: lic.device, at: Date.now() } satisfies Inherited })
}

async function inheritedLicense(today: string): Promise<LicensePayload | null> {
  if (!(await db.kv.get('link'))) return null
  const inh = (await db.kv.get('inherited'))?.value as Inherited | undefined
  if (!inh || Date.now() - inh.at > INHERIT_DAYS * dayMs) return null
  const r = parseCode(inh.code)
  if (!r.ok || !r.p.d.includes(inh.device) || r.p.e < today) return null
  return r.p
}
