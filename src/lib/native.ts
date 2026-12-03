/* ───────── المنصة: أندرويد (Capacitor)، ويندوز (Electron)، أو متصفح ───────── */

interface MpNative {
  isElectron: true
  version: () => Promise<string>
  saveBackup: (name: string, json: string) => Promise<string>
  backupDir: () => Promise<string>
  pickBackupDir: () => Promise<string | null>
  lanInfo: () => Promise<{ ips: string[]; port: number; running: boolean }>
  syncStart: () => Promise<{ ok: boolean; port: number; error?: string }>
  onSyncRequest: (cb: (id: number, path: string, body: unknown) => void) => void
  syncReply: (id: number, status: number, body: unknown) => void
  printHtml: (html: string, silent: boolean) => Promise<boolean>
  updateState: () => Promise<{ state: string; version?: string; percent?: number }>
  onUpdate: (cb: (s: { state: string; version?: string; percent?: number }) => void) => void
  installUpdate: () => void
  openExternal: (url: string) => void
}

declare global {
  interface Window { mpNative?: MpNative; Capacitor?: { isNativePlatform?: () => boolean; getPlatform?: () => string } }
}

export const electron = () => window.mpNative
export const isElectron = () => !!window.mpNative?.isElectron
export const isAndroid = () => !!window.Capacitor?.isNativePlatform?.() && window.Capacitor?.getPlatform?.() === 'android'
export const platformPrefix = () => (isAndroid() ? 'A' : isElectron() ? 'W' : 'B')

export function openUrl(url: string) {
  const n = electron()
  if (n) n.openExternal(url)
  else window.open(url, '_blank', 'noopener')
}

/** حفظ ملف: ويندوز ← مجلد النسخ، أندرويد ← مشاركة، المتصفح ← تنزيل */
export async function saveFile(name: string, text: string, mime = 'application/json'): Promise<string> {
  const n = electron()
  if (n) return n.saveBackup(name, text)
  if (isAndroid()) {
    const { Filesystem, Directory, Encoding } = await import('@capacitor/filesystem')
    const { Share } = await import('@capacitor/share')
    const r = await Filesystem.writeFile({ path: name, data: text, directory: Directory.Cache, encoding: Encoding.UTF8 })
    await Share.share({ title: name, url: r.uri })
    return name
  }
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([text], { type: mime }))
  a.download = name
  a.click()
  return name
}

/** مشاركة PDF على الهاتف (التذاكر والتقارير) */
export async function sharePdf(name: string, base64: string) {
  const { Filesystem, Directory } = await import('@capacitor/filesystem')
  const { Share } = await import('@capacitor/share')
  const r = await Filesystem.writeFile({ path: name, data: base64, directory: Directory.Cache })
  await Share.share({ title: name, url: r.uri })
}
