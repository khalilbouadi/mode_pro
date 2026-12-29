import { useSyncExternalStore } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, localDate, syncRole, type User, type PermissionKey, type UserRole } from './db'

/* ───────── صاحب المحل، المدير، والعاملون (RBAC) ─────────
 * كلمة سر صاحب المحل (اختيارية) تُحفظ مُجزّأة في config «owner».
 * كل مستخدم (عامل / مدير) له صلاحيات محددة، وصاحب المحل يملك كل الصلاحيات دائماً.
 */

export const ALL_PERMISSION_KEYS: PermissionKey[] = [
  'viewDashboard',
  'viewRevenue',
  'viewReports',
  'manageStock',
  'manageSuppliers',
  'manageExpenses',
  'manageSettings',
  'changeCurrency',
  'giveBigDiscount',
  'voidSales',
]

export const DEFAULT_WORKER_PERMS: Record<PermissionKey, boolean> = {
  viewDashboard: true,
  viewRevenue: false,
  viewReports: false,
  manageStock: false,
  manageSuppliers: false,
  manageExpenses: false,
  manageSettings: false,
  changeCurrency: false,
  giveBigDiscount: false,
  voidSales: false,
}

export const DEFAULT_MANAGER_PERMS: Record<PermissionKey, boolean> = {
  viewDashboard: true,
  viewRevenue: true,
  viewReports: true,
  manageStock: true,
  manageSuppliers: true,
  manageExpenses: true,
  manageSettings: true,
  changeCurrency: true,
  giveBigDiscount: true,
  voidSales: true,
}

export function resolvePerms(user?: Pick<User, 'role' | 'permissions'> | null): Record<PermissionKey, boolean> {
  if (!user) return { ...DEFAULT_WORKER_PERMS }
  const base = user.role === 'manager' ? DEFAULT_MANAGER_PERMS : DEFAULT_WORKER_PERMS
  return { ...base, ...(user.permissions || {}) }
}

async function sha(text: string) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('modepro:' + text))
  return Array.from(new Uint8Array(buf), b => b.toString(16).padStart(2, '0')).join('')
}

const subs = new Set<() => void>()
const notify = () => subs.forEach(f => f())
const sub = (cb: () => void) => { subs.add(cb); return () => subs.delete(cb) }

let unlocked = sessionStorage.getItem('mp_owner') === '1'
let who = localStorage.getItem('mp_who') || ''
let whoId = localStorage.getItem('mp_who_id') || ''
let sellerDevice = localStorage.getItem('mp_role') === 'seller'

export const lockState = () => ({ unlocked, who, whoId, sellerDevice })
let snap = lockState()
const getSnap = () => snap
const refresh = () => { snap = lockState(); notify() }

export function useLock() { return useSyncExternalStore(sub, getSnap) }

export function useOwnerPinSet() {
  return useLiveQuery(async () => !!(await db.config.get('owner'))?.value, []) ?? false
}

export function useCurrentUser(): User | undefined {
  const l = useLock()
  return useLiveQuery(async () => (l.whoId ? await db.users.get(l.whoId) : undefined), [l.whoId])
}

/** هل يملك المستخدم الحالي صلاحية صاحب المحل الكاملة؟ */
export function useIsOwner() {
  const l = useLock()
  const pinSet = useOwnerPinSet()
  if (l.sellerDevice) return false
  if (l.unlocked) return true
  if (l.whoId) return false // عامل أو مدير محدّد → نعتمد على صلاحياته
  return !pinSet
}

/** فحص صلاحية محددة للمستخدم الحالي */
export function useHasPerm(perm: PermissionKey): boolean {
  const isOwner = useIsOwner()
  const user = useCurrentUser()
  const l = useLock()
  if (isOwner) return true
  if (l.sellerDevice && !user) return DEFAULT_WORKER_PERMS[perm]
  if (user) {
    if (l.sellerDevice && (perm === 'viewRevenue' || perm === 'manageSettings' || perm === 'changeCurrency')) {
      return !!user.permissions?.[perm]
    }
    return resolvePerms(user)[perm]
  }
  return false
}

export function useCurrentRole(): UserRole | 'owner' {
  const isOwner = useIsOwner()
  const user = useCurrentUser()
  if (isOwner) return 'owner'
  return user?.role === 'manager' ? 'manager' : 'worker'
}

export async function setOwnerPin(pin: string | null) {
  await db.config.put({ id: 'owner', value: pin ? await sha(pin) : null })
  unlocked = true
  whoId = ''
  localStorage.removeItem('mp_who_id')
  sessionStorage.setItem('mp_owner', '1')
  refresh()
  await audit('owner', pin ? 'تغيير كلمة سر صاحب المحل' : 'إلغاء كلمة سر صاحب المحل')
}

export async function ownerLogin(pin: string) {
  const h = (await db.config.get('owner'))?.value as string | null
  if (!h || h === (await sha(pin))) {
    unlocked = true
    whoId = ''
    localStorage.removeItem('mp_who_id')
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

/* العاملون والمديرون */
export const hashPin = sha

export async function sellerLogin(user: User, pin: string) {
  if (user.pin && user.pin !== (await sha(pin))) return false
  unlocked = false
  sessionStorage.removeItem('mp_owner')
  setWho(user.name, user.id || '')
  return true
}

export function setWho(name: string, id = '') {
  who = name
  whoId = id
  if (name) localStorage.setItem('mp_who', name)
  else localStorage.removeItem('mp_who')
  if (id) localStorage.setItem('mp_who_id', id)
  else localStorage.removeItem('mp_who_id')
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
  product: 'السلع', user: 'البائعون والصلاحيات', perm: 'الصلاحيات', currency: 'العملة',
  closing: 'إغلاق الصندوق', cash: 'حركة نقود', purchase: 'مشتريات',
  backup: 'نسخ احتياطي', license: 'الترخيص', sync: 'المزامنة', customer: 'الزبائن',
}
