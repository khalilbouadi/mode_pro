import { db, applyRemote, mono, syncRole, devTag, SYNC_TABLES, type SyncTable, getSettings } from './db'
import { deviceId, serverLicense, receiveServerLicense } from './license'
import { electron } from './native'
import { setSellerDevice, audit } from './lock'

/* ───────── المزامنة المطوّرة عبر الشبكة المحلية ─────────
 * الحاسوب الرئيسي (ويندوز) مرجع البيانات: خادم HTTP على المنفذ 8767.
 * التحسينات:
 * - عدّاد السجلات بانتظار الإرسال (pending) وحالة المزامنة الحية (syncing).
 * - إعادة المحاولة الذكية بتأخير متصاعد (Exponential Backoff) عند انقطاع الشبكة.
 * - فحص صحة الاتصال (ping / hello) وقياس زمن الاستجابة (latencyMs) قبل الربط.
 * - المزامنة الفورية عند عودة الشبكة (online event) أو عودة التطبيق للواجهة.
 * - تتبع التعارضات (conflicts) ودمج الأحدث (upd) مع منع فقدان التعديلات المحلية.
 */

export const SYNC_PORT = 8767
export interface Link { url: string; token: string; role: 'full' | 'seller'; shop?: string; at: number }
export interface Phone { device: string; name: string; token: string; role: 'full' | 'seller'; at: number; last?: number }

export async function getLink(): Promise<Link | null> {
  return ((await db.kv.get('link'))?.value as Link | undefined) || null
}

/** حساب عدد السجلات المحلية المعدّلة التي لم تُرسل بعد */
export async function countPending(): Promise<number> {
  let total = 0
  for (const t of SYNC_TABLES) {
    total += await db.table(t).where('dirty').equals(1).count()
  }
  return total
}

/** يُستدعى عند بدء التطبيق: يضبط رقم الجهاز ودوره وحرفه في الترقيم */
export async function initSyncRole() {
  const dev = await deviceId()
  const link = await getLink()
  syncRole.device = dev
  syncRole.server = !link
  if (link) {
    const ch = dev.replace(/[^A-Z0-9]/g, '').slice(1)
    devTag.letter = ch[0] || 'H'
    devTag.digit = String(1 + (ch.charCodeAt(1) % 9))
    setSellerDevice(link.role === 'seller')
  } else {
    devTag.letter = ''
    devTag.digit = '0'
    await stampMissingSv()
  }
  return { dev, link }
}

/** السجلات القديمة دون sv (أُنشئت قبل وضع الخادم) تأخذ sv حتى تصل الهواتف */
async function stampMissingSv() {
  if ((await db.kv.get('svStamped'))?.value) return
  await applyRemote(async () => {
    for (const t of SYNC_TABLES) {
      const tbl = db.table(t)
      const all = await tbl.toArray()
      const miss = all.filter(r => !r.sv)
      for (const r of miss) await tbl.update(r.id, { sv: mono() })
    }
  })
  await db.kv.put({ key: 'svStamped', value: true })
}

/* ───────── جهة الخادم (الحاسوب) ───────── */

const MAX_PULL = 1500

async function phones(): Promise<Phone[]> { return ((await db.kv.get('phones'))?.value as Phone[]) || [] }
async function savePhones(p: Phone[]) { await db.kv.put({ key: 'phones', value: p }) }

export async function newPairCode(role: Phone['role']) {
  const code = String(Math.floor(100000 + Math.random() * 900000))
  await db.kv.put({ key: 'pair', value: { code, role, until: Date.now() + 15 * 60000 } })
  return code
}

export async function listPhones() { return phones() }
export async function revokePhone(token: string) {
  const p = await phones()
  await savePhones(p.filter(x => x.token !== token))
  await audit('sync', `إلغاء ربط هاتف ${p.find(x => x.token === token)?.name || ''}`)
}

function token() {
  const a = new Uint8Array(18)
  crypto.getRandomValues(a)
  return Array.from(a, b => b.toString(16).padStart(2, '0')).join('')
}

type Body = Record<string, unknown>

export async function handleServer(path: string, body: Body): Promise<[number, unknown]> {
  const s = await getSettings()
  if (path === '/mp/hello' || path === '/mp/ping') {
    return [200, { app: 'ModePro', shop: s.shopName, time: Date.now() }]
  }
  if (path === '/mp/pair') {
    const pair = (await db.kv.get('pair'))?.value as { code: string; role: Phone['role']; until: number } | undefined
    if (!pair || pair.until < Date.now() || String(body.code) !== pair.code) return [403, { error: 'رمز الربط غير صحيح أو انتهت مدته' }]
    const list = await phones()
    const t = token()
    const dev = String(body.device || '')
    const next = list.filter(p => p.device !== dev)
    next.push({ device: dev, name: String(body.name || dev), token: t, role: pair.role, at: Date.now() })
    await savePhones(next)
    await db.kv.delete('pair')
    await audit('sync', `ربط هاتف ${body.name || dev} (${pair.role === 'seller' ? 'بائع' : 'كامل'})`)
    return [200, { token: t, role: pair.role, shop: s.shopName, lic: await serverLicense() }]
  }
  if (path === '/mp/sync') {
    const list = await phones()
    const ph = list.find(p => p.token === body.token)
    if (!ph) return [401, { error: 'revoked' }]
    ph.last = Date.now()
    await savePhones(list)
    let conflicts = 0
    const changes = (body.changes || {}) as Record<string, Body[]>
    await applyRemote(async () => {
      for (const t of SYNC_TABLES) {
        const recs = changes[t]
        if (!recs?.length) continue
        const tbl = db.table(t)
        for (const r of recs) {
          const cur = await tbl.get(r.id as string)
          if (cur && (cur.upd || 0) > ((r.upd as number) || 0)) {
            conflicts++
            continue
          }
          await tbl.put({ ...r, sv: mono(), dirty: 0 })
        }
      }
    })
    const since = (body.since || {}) as Record<string, number>
    const data: Record<string, unknown[]> = {}
    let more = false
    for (const t of SYNC_TABLES) {
      const recs = await db.table(t).where('sv').above(since[t] || 0).limit(MAX_PULL + 1).sortBy('sv')
      if (recs.length > MAX_PULL) { more = true; recs.length = MAX_PULL }
      if (recs.length) data[t] = recs
    }
    return [200, { data, more, conflicts, serverTime: Date.now(), role: ph.role, shop: s.shopName, lic: await serverLicense() }]
  }
  return [404, { error: 'not found' }]
}

/** ربط الخادم بجسر Electron */
export async function startServer(): Promise<{ ok: boolean; error?: string }> {
  const n = electron()
  if (!n) return { ok: false, error: 'الخادم يعمل على حاسوب ويندوز فقط' }
  n.onSyncRequest(async (id, path, body) => {
    try {
      const [st, res] = await handleServer(path, (body || {}) as Body)
      n.syncReply(id, st, res)
    } catch (e) {
      n.syncReply(id, 500, { error: String(e) })
    }
  })
  const r = await n.syncStart()
  return { ok: r.ok, error: r.error }
}

/* ───────── جهة الهاتف ───────── */

function normalizeUrl(url: string) {
  let u = url.trim()
  if (!/^https?:\/\//.test(u)) u = 'http://' + u
  if (!/:\d+/.test(u.replace(/^https?:\/\//, ''))) u += ':' + SYNC_PORT
  return u.replace(/\/$/, '')
}

async function post(url: string, path: string, body: unknown, timeout = 12000) {
  const ctl = new AbortController()
  const t = setTimeout(() => ctl.abort(), timeout)
  const started = performance.now()
  try {
    const r = await fetch(url.replace(/\/$/, '') + path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: ctl.signal,
    })
    const j = await r.json().catch(() => ({}))
    const latencyMs = Math.round(performance.now() - started)
    return { status: r.status, j, latencyMs }
  } finally {
    clearTimeout(t)
  }
}

/** فحص سريع لاتصال الهاتف بالحاسوب وقياس زمن الاستجابة */
export async function testServer(url: string): Promise<{ ok: boolean; shop?: string; latencyMs?: number; error?: string }> {
  try {
    const norm = normalizeUrl(url)
    const { status, j, latencyMs } = await post(norm, '/mp/hello', {}, 5000)
    if (status === 200) {
      return { ok: true, shop: (j as Body).shop as string | undefined, latencyMs }
    }
    return { ok: false, error: `HTTP ${status}` }
  } catch {
    return { ok: false, error: 'لا يمكن الوصول إلى الحاسوب على الشبكة المحلية' }
  }
}

/** يقرأ نص رمز QR: MPSYNC|http://192.168.1.10:8767|123456 */
export function parsePairQr(text: string) {
  const p = text.trim().split('|')
  if (p[0] !== 'MPSYNC' || p.length < 3) return null
  return { url: p[1], code: p[2] }
}

export async function pairWith(url: string, code: string, name: string): Promise<{ ok: boolean; msg: string }> {
  const norm = normalizeUrl(url)
  try {
    const dev = await deviceId()
    const { status, j } = await post(norm, '/mp/pair', { code, device: dev, name })
    if (status !== 200) return { ok: false, msg: (j as Body).error as string || 'تعذّر الربط' }
    await db.transaction('rw', SYNC_TABLES.map(t => db.table(t)), async () => {
      for (const t of SYNC_TABLES) await db.table(t).clear()
    })
    await db.kv.bulkDelete(['since', 'seeded'])
    await db.kv.put({ key: 'seeded', value: true })
    const r = j as { token: string; role: Link['role']; shop: string; lic?: { code: string; device: string } | null }
    await receiveServerLicense(r.lic)
    await db.kv.put({ key: 'link', value: { url: norm, token: r.token, role: r.role, shop: r.shop, at: Date.now() } satisfies Link })
    await initSyncRole()
    await syncNow()
    return { ok: true, msg: `رُبط الهاتف بـ «${r.shop}»` }
  } catch {
    return { ok: false, msg: 'لا يمكن الوصول إلى الحاسوب. تأكد أن الهاتف والحاسوب على شبكة الواي فاي نفسها وأن ModePro مفتوح على الحاسوب.' }
  }
}

export async function unlink() {
  await db.kv.delete('link')
  await db.kv.delete('since')
  setSellerDevice(false)
  await initSyncRole()
}

export interface SyncState {
  ok: boolean
  syncing: boolean
  at: number
  error?: string
  pushed: number
  pulled: number
  pending: number
  conflicts: number
  latencyMs?: number
}

let state: SyncState = { ok: false, syncing: false, at: 0, pushed: 0, pulled: 0, pending: 0, conflicts: 0 }
const listeners = new Set<(s: SyncState) => void>()
export const onSyncState = (f: (s: SyncState) => void) => { listeners.add(f); f(state); return () => { listeners.delete(f) } }
const setState = (s: SyncState) => { state = s; listeners.forEach(f => f(s)) }

let running = false
let failStreak = 0
let retryTimer: ReturnType<typeof setTimeout> | null = null

function scheduleRetry() {
  if (retryTimer) clearTimeout(retryTimer)
  const delay = Math.min(30000, 2000 * Math.pow(2, Math.min(failStreak, 4)))
  retryTimer = setTimeout(() => {
    if (document.visibilityState === 'visible') syncNow()
  }, delay)
}

export async function syncNow(): Promise<SyncState> {
  const link = await getLink()
  if (!link || running) return state
  running = true
  const initialPending = await countPending()
  setState({ ...state, syncing: true, pending: initialPending })
  try {
    let pushed = 0, pulled = 0, conflicts = 0, lastLatency = 0, more = true, rounds = 0
    while (more && rounds++ < 20) {
      const changes: Record<string, unknown[]> = {}
      const sent: [SyncTable, string, number][] = []
      for (const t of SYNC_TABLES) {
        const recs = await db.table(t).where('dirty').equals(1).limit(800).toArray()
        if (recs.length) { changes[t] = recs; recs.forEach(r => sent.push([t, r.id, r.upd])) }
      }
      const since = ((await db.kv.get('since'))?.value as Record<string, number>) || {}
      const { status, j, latencyMs } = await post(link.url, '/mp/sync', { token: link.token, since, changes }, 30000)
      lastLatency = latencyMs
      if (status === 401) { await unlink(); throw new Error('ألغى الحاسوب ربط هذا الهاتف') }
      if (status !== 200) throw new Error((j as Body).error as string || 'خطأ ' + status)
      const res = j as {
        data: Record<string, Body[]>
        more: boolean
        conflicts?: number
        role: Link['role']
        shop: string
        lic?: { code: string; device: string } | null
      }
      conflicts += res.conflicts || 0
      if (rounds === 1) await receiveServerLicense(res.lic)
      await applyRemote(async () => {
        for (const [t, id, upd] of sent) {
          const cur = await db.table(t).get(id)
          if (cur && cur.upd === upd) await db.table(t).update(id, { dirty: 0 })
        }
        for (const t of SYNC_TABLES) {
          const recs = res.data[t]
          if (!recs?.length) continue
          const tbl = db.table(t)
          for (const r of recs) {
            const cur = await tbl.get(r.id as string)
            if (cur && cur.dirty === 1 && (cur.upd || 0) > ((r.upd as number) || 0)) {
              conflicts++
              continue
            }
            await tbl.put({ ...r, dirty: 0 })
            since[t] = Math.max(since[t] || 0, r.sv as number)
          }
          pulled += recs.length
        }
      })
      await db.kv.put({ key: 'since', value: since })
      pushed += sent.length
      more = res.more || sent.length >= 800
      if (res.role !== link.role) {
        await db.kv.put({ key: 'link', value: { ...link, role: res.role } })
        setSellerDevice(res.role === 'seller')
      }
    }
    failStreak = 0
    if (retryTimer) { clearTimeout(retryTimer); retryTimer = null }
    const remaining = await countPending()
    setState({ ok: true, syncing: false, at: Date.now(), pushed, pulled, pending: remaining, conflicts, latencyMs: lastLatency, error: undefined })
  } catch (e) {
    failStreak++
    const remaining = await countPending()
    setState({
      ...state,
      ok: false,
      syncing: false,
      at: Date.now(),
      pending: remaining,
      error: e instanceof Error ? e.message : String(e),
    })
    scheduleRetry()
  } finally {
    running = false
  }
  return state
}

let timer: ReturnType<typeof setInterval> | null = null
export function startSyncLoop() {
  if (timer) return
  syncNow()
  timer = setInterval(() => {
    if (document.visibilityState === 'visible' && !running) syncNow()
  }, 10000)
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') syncNow()
  })
  window.addEventListener('online', () => {
    failStreak = 0
    syncNow()
  })
}

/** بعد كل عملية مهمة (بيع، تعديل مخزون، تغيير إعدادات…) */
export function syncSoon() {
  setTimeout(() => { getLink().then(l => l && syncNow()) }, 250)
}
