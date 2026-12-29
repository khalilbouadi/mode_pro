// ModePro — حاسوب ويندوز: النافذة، خادم المزامنة، الطباعة، النسخ التلقائي، التحديث التلقائي
const { app, BrowserWindow, ipcMain, dialog, shell, Menu, session } = require('electron')
const path = require('path')
const fs = require('fs')
const os = require('os')
const http = require('http')

const SYNC_PORT = 8767
let win = null
let server = null
let reqSeq = 0
const pending = new Map()

if (!app.requestSingleInstanceLock()) { app.quit(); process.exit(0) }
app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus() } })

/* ───────── الإعدادات المحلية ───────── */
const cfgFile = () => path.join(app.getPath('userData'), 'modepro-config.json')
function cfg() { try { return JSON.parse(fs.readFileSync(cfgFile(), 'utf8')) } catch { return {} } }
function setCfg(patch) { fs.writeFileSync(cfgFile(), JSON.stringify({ ...cfg(), ...patch }, null, 2)) }
function backupDir() {
  const d = cfg().backupDir || path.join(app.getPath('documents'), 'ModePro', 'نسخ احتياطية')
  fs.mkdirSync(d, { recursive: true })
  return d
}

/* ───────── النافذة ───────── */
function createWindow() {
  win = new BrowserWindow({
    width: 1400, height: 880, minWidth: 1000, minHeight: 640, show: false,
    backgroundColor: '#FAF9F6', title: 'ModePro', autoHideMenuBar: true,
    icon: path.join(__dirname, '..', 'build', 'icon.png'),
    webPreferences: { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, nodeIntegration: false, spellcheck: false },
  })
  Menu.setApplicationMenu(null)
  win.once('ready-to-show', () => { win.maximize(); win.show() })
  win.loadFile(path.join(__dirname, '..', 'dist', 'index.html'))
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:/.test(url)) shell.openExternal(url); return { action: 'deny' } })
  win.webContents.on('before-input-event', (_e, input) => {
    if (input.type === 'keyDown' && input.key === 'F12' && input.control) win.webContents.toggleDevTools()
    if (input.type === 'keyDown' && input.key === 'F5') win.webContents.reload()
  })
}

/* ───────── خادم المزامنة (يُحيل الطلبات إلى الواجهة حيث قاعدة البيانات) ───────── */
function lanIps() {
  const out = []
  for (const list of Object.values(os.networkInterfaces())) for (const n of list || [])
    if (n.family === 'IPv4' && !n.internal && !n.address.startsWith('169.254')) out.push(n.address)
  return out.sort((a, b) => (b.startsWith('192.168') ? 1 : 0) - (a.startsWith('192.168') ? 1 : 0))
}

function startServer() {
  return new Promise(resolve => {
    if (server) return resolve({ ok: true, port: SYNC_PORT })
    const s = http.createServer((req, res) => {
      res.setHeader('Access-Control-Allow-Origin', '*')
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type')
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
      if (req.method === 'OPTIONS') { res.writeHead(204); return res.end() }
      const url = (req.url || '').split('?')[0]
      if (url === '/mp/ping' && req.method === 'GET') {
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' })
        return res.end(JSON.stringify({ ok: true, app: 'ModePro', port: SYNC_PORT, time: Date.now() }))
      }
      if (!url.startsWith('/mp/')) { res.writeHead(404); return res.end() }
      let raw = ''
      req.on('data', c => { raw += c; if (raw.length > 60e6) req.destroy() })
      req.on('end', () => {
        let body = {}
        try { body = raw ? JSON.parse(raw) : {} } catch { res.writeHead(400); return res.end('{}') }
        if (!win || win.isDestroyed()) { res.writeHead(503); return res.end('{"error":"busy"}') }
        const id = ++reqSeq
        const timer = setTimeout(() => { pending.delete(id); res.writeHead(504); res.end('{"error":"timeout"}') }, 60000)
        pending.set(id, (status, out) => {
          clearTimeout(timer)
          res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' })
          res.end(JSON.stringify(out))
        })
        win.webContents.send('mp-sync-req', id, url, body)
      })
    })
    s.on('error', e => resolve({ ok: false, port: SYNC_PORT, error: String(e.code || e) }))
    s.listen(SYNC_PORT, '0.0.0.0', () => { server = s; resolve({ ok: true, port: SYNC_PORT }) })
  })
}

ipcMain.on('mp-sync-res', (_e, id, status, body) => { const f = pending.get(id); if (f) { pending.delete(id); f(status, body) } })
ipcMain.handle('mp-sync-start', () => startServer())
ipcMain.handle('mp-lan', () => ({ ips: lanIps(), port: SYNC_PORT, running: !!server }))

/* ───────── النسخ الاحتياطي ───────── */
ipcMain.handle('mp-backup-dir', () => backupDir())
ipcMain.handle('mp-pick-dir', async () => {
  const r = await dialog.showOpenDialog(win, { properties: ['openDirectory', 'createDirectory'], title: 'مجلد النسخ الاحتياطية' })
  if (r.canceled || !r.filePaths[0]) return null
  setCfg({ backupDir: r.filePaths[0] })
  return backupDir()
})
ipcMain.handle('mp-save-backup', (_e, name, text) => {
  const dir = backupDir()
  const file = path.join(dir, name.replace(/[\\/:*?"<>|]/g, '-'))
  fs.writeFileSync(file, text, 'utf8')
  // الاحتفاظ بآخر 30 نسخة تلقائية
  try {
    const autos = fs.readdirSync(dir).filter(f => f.includes('تلقائي')).sort()
    while (autos.length > 30) fs.unlinkSync(path.join(dir, autos.shift()))
  } catch { /* */ }
  return file
})

/* ───────── الطباعة ───────── */
ipcMain.handle('mp-print', async (_e, html, silent) => {
  const w = new BrowserWindow({ show: false, webPreferences: { sandbox: true } })
  await w.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html))
  await new Promise(r => setTimeout(r, 300))
  return new Promise(resolve => {
    w.webContents.print({ silent: !!silent, printBackground: true, margins: { marginType: 'none' } }, ok => { resolve(ok); setTimeout(() => w.destroy(), 500) })
  })
})

ipcMain.handle('mp-version', () => app.getVersion())
ipcMain.on('mp-open', (_e, url) => { if (/^https?:/.test(url)) shell.openExternal(url) })

/* ───────── التحديث التلقائي ───────── */
let upd = { state: 'idle' }
function sendUpd(s) { upd = s; if (win && !win.isDestroyed()) win.webContents.send('mp-update', s) }
function setupUpdater() {
  if (!app.isPackaged) return
  let autoUpdater
  try { autoUpdater = require('electron-updater').autoUpdater } catch { return }
  autoUpdater.autoDownload = true
  autoUpdater.autoInstallOnAppQuit = true
  autoUpdater.on('update-available', i => sendUpd({ state: 'downloading', version: i.version }))
  autoUpdater.on('download-progress', p => sendUpd({ state: 'downloading', version: upd.version, percent: Math.round(p.percent) }))
  autoUpdater.on('update-downloaded', i => sendUpd({ state: 'ready', version: i.version }))
  autoUpdater.on('error', () => sendUpd({ state: 'idle' }))
  const check = () => autoUpdater.checkForUpdates().catch(() => {})
  setTimeout(check, 20000)
  setInterval(check, 6 * 3600 * 1000)
  ipcMain.on('mp-install-update', () => autoUpdater.quitAndInstall(false, true))
}
ipcMain.handle('mp-update-state', () => upd)

app.whenReady().then(() => {
  // الكاميرا (مسح الباركود و QR) — مثل CommercePro
  session.defaultSession.setPermissionRequestHandler((_wc, permission, cb) => cb(['media', 'fullscreen', 'clipboard-sanitized-write'].includes(permission)))
  session.defaultSession.setPermissionCheckHandler((_wc, permission) => ['media', 'fullscreen', 'clipboard-sanitized-write'].includes(permission))
  createWindow()
  setupUpdater()
})
app.on('window-all-closed', () => app.quit())