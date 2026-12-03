import { RELEASES_REPO, APP_VERSION } from './brand'
import { isAndroid } from './native'

/** الهاتف: مرة في اليوم يقرأ آخر إصدار من المستودع العام؛ الحاسوب يتولاه electron-updater */
export interface PhoneUpdate { version: string; url: string }

const newer = (a: string, b: string) => {
  const pa = a.split('.').map(Number), pb = b.split('.').map(Number)
  for (let i = 0; i < 3; i++) { if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) > (pb[i] || 0) }
  return false
}

export async function checkPhoneUpdate(force = false): Promise<PhoneUpdate | null> {
  if (!isAndroid()) return null
  const last = Number(localStorage.getItem('mp_upd_at') || 0)
  if (!force && Date.now() - last < 20 * 3600000) {
    const cached = localStorage.getItem('mp_upd')
    const u = cached ? (JSON.parse(cached) as PhoneUpdate) : null
    return u && newer(u.version, APP_VERSION) ? u : null
  }
  try {
    const r = await fetch(`https://api.github.com/repos/${RELEASES_REPO}/releases/latest`)
    if (!r.ok) return null
    const j = await r.json()
    const v = String(j.tag_name || '').replace(/^v/, '')
    const apk = (j.assets || []).find((a: { name: string }) => a.name.endsWith('.apk'))
    localStorage.setItem('mp_upd_at', String(Date.now()))
    if (!apk) return null
    const u = { version: v, url: apk.browser_download_url as string }
    localStorage.setItem('mp_upd', JSON.stringify(u))
    return newer(v, APP_VERSION) ? u : null
  } catch { return null }
}
