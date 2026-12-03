import { useSyncExternalStore } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, localDate, syncRole, type User } from './db'

/* ───────── صاحب المحل والبائعون ─────────
 * كلمة سر صاحب المحل (اختيارية) تُحفظ مُجزّأة في config «owner».
 * وضع البائع: كلمة السر مضبوطة ولم يُدخل بها في هذه الجلسة، أو هاتف مرتبط بصفة «بائع».
 */

async function sha(text: string) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('modepro:' + text))
  return Array.from(new Uint8Array(buf), b => b.toString(16).padStart(2, '0')).join('')
}

const subs = new Set<() => void>()
const notify = () => subs.forEach(f => f())
const sub = (cb: () => void) => { subs.add(cb); return () => subs.delete(cb) }

let unlocked = sessionStorage.getItem('mp_owner') === '1'
let who = localStorage.getItem('mp_who') || ''
let sellerDevice = localStorage.getItem('mp_role') === 'seller'

export const lockState = () => ({ unlocked, who, sellerDevice })
let snap = lockState()
const getSnap = () => snap
const refresh = () => { snap = lockState(); notify() }

export function useLock() { return useSyncExternalStore(sub, getSnap) }

export function useOwnerPinSet() {
  return useLiveQuery(async () => !!(await db.config.get('owner'))?.value, []) ?? false
}

/** هل يرى المستخدم الحالي صفحات صاحب المحل؟ */
export function useIsOwner() {
  const l = useLock()
  const pinSet = useOwnerPinSet()
  if (l.sellerDevice) return false
  return !pinSet || l.unlocked
}

export async function setOwnerPin(pin: string | null) {
  await db.config.put({ id: 'owner', value: pin ? await sha(pin) : null })
  unlocked = true
  sessionStorage.setItem('mp_owner', '1')
  refresh()
  await audit('owner', pin ? 'تغيير كلمة سر صاحب المحل' : 'إلغاء كلمة سر صاحب المحل')
}

export async function ownerLogin(pin: string) {
  const h = (await db.config.get('owner'))?.value as string | null
  if (!h || h === (await sha(pin))) {
    unlocked = true
    sessionStorage.setItem('mp_owner', '1')
    refresh()
    return true
  }
  return false
}

export function ownerLogout() {
  unlocked = false
  sessionStorage.removeItem('mp_owner')
  refresh()
}

export function setSellerDevice(v: boolean) {
  sellerDevice = v
  if (v) localStorage.setItem('mp_role', 'seller')
  else localStorage.removeItem('mp_role')
  refresh()
}

/* البائعون */
export const hashPin = sha

export async function sellerLogin(user: User, pin: string) {
  if (user.pin && user.pin !== (await sha(pin))) return false
  setWho(user.name)
  return true
}
export function setWho(name: string) {
  who = name
  if (name) localStorage.setItem('mp_who', name)
  else localStorage.removeItem('mp_who')
  refresh()
}
export const currentWho = () => who

/* ───────── سجل العمليات ───────── */

export async function audit(kind: string, text: string) {
  const now = Date.now()
  await db.audit.add({ kind, text, by: who || undefined, device: syncRole.device, at: now, date: localDate(now) })
}

export const AUDIT_KINDS: Record<string, string> = {
  void: 'إلغاء', adjust: 'تعديل مخزون', price: 'تعديل سعر', discount: 'تخفيض كبير', owner: 'صاحب المحل',
  product: 'السلع', user: 'البائعون', closing: 'إغلاق الصندوق', cash: 'حركة نقود', purchase: 'مشتريات',
  backup: 'نسخ احتياطي', license: 'الترخيص', sync: 'المزامنة', customer: 'الزبائن',
}
