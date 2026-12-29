import { useEffect, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import {
  LayoutGrid, ScanLine, Archive, ReceiptText, Users, Settings as Cog, Menu, Bell, Search, Truck, Wallet, Landmark,
  BarChart3, Lock, Download, RefreshCw, Smartphone, Languages,
} from 'lucide-react'
import { db, getSettings, DEFAULT_SETTINGS, type PermissionKey } from './lib/db'
import { useLang, setLang, t } from './lib/i18n'
import { useRoute, go, Toaster, Asker, ProductImage } from './components/ui'
import { SuggestInput, rank } from './components/Suggest'
import { useCatalog } from './lib/shop'
import { TrialGate, TrialBanner } from './components/TrialGate'
import { licenseStatus, type LicenseStatus } from './lib/license'
import { initSyncRole, startServer, startSyncLoop, onSyncState, syncNow, type SyncState } from './lib/sync'
import { useIsOwner, useHasPerm, useCurrentRole, useLock } from './lib/lock'
import { autoBackup } from './lib/backup'
import { electron, openUrl } from './lib/native'
import { checkPhoneUpdate, type PhoneUpdate } from './lib/update'
import { LicenseLock, WhoPicker, PermOnly, Welcome } from './components/Gates'
import Dashboard from './pages/Dashboard'
import Pos from './pages/Pos'
import Stock from './pages/Stock'
import Sales from './pages/Sales'
import SaleDetail from './pages/SaleDetail'
import Exchange from './pages/Exchange'
import Customers from './pages/Customers'
import Suppliers from './pages/Suppliers'
import Expenses from './pages/Expenses'
import Register from './pages/Register'
import Reports from './pages/Reports'
import SettingsPage from './pages/Settings'

type Nav = { key: string; labelKey: string; fullKey: string; icon: typeof LayoutGrid; perm?: PermissionKey }
const NAV: Nav[] = [
  { key: '', labelKey: 'nav.home', fullKey: 'nav.homeFull', icon: LayoutGrid, perm: 'viewDashboard' },
  { key: 'pos', labelKey: 'nav.pos', fullKey: 'nav.posFull', icon: ScanLine },
  { key: 'stock', labelKey: 'nav.stock', fullKey: 'nav.stockFull', icon: Archive },
  { key: 'sales', labelKey: 'nav.sales', fullKey: 'nav.salesFull', icon: ReceiptText },
  { key: 'customers', labelKey: 'nav.customers', fullKey: 'nav.customersFull', icon: Users },
  { key: 'register', labelKey: 'nav.register', fullKey: 'nav.registerFull', icon: Landmark },
  { key: 'suppliers', labelKey: 'nav.suppliers', fullKey: 'nav.suppliersFull', icon: Truck, perm: 'manageSuppliers' },
  { key: 'expenses', labelKey: 'nav.expenses', fullKey: 'nav.expensesFull', icon: Wallet, perm: 'manageExpenses' },
  { key: 'reports', labelKey: 'nav.reports', fullKey: 'nav.reportsFull', icon: BarChart3, perm: 'viewReports' },
  { key: 'settings', labelKey: 'nav.settings', fullKey: 'nav.settingsFull', icon: Cog },
]

function Logo({ dark }: { dark?: boolean }) {
  return (
    <span className={`w-10 h-10 rounded-lg grid place-items-center shrink-0 ${dark ? 'bg-white text-[#1F1B17]' : 'bg-[#1F1B17] text-[#C29B38]'}`}>
      <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="M12 4.5a2 2 0 0 1 2 2c0 .9-.6 1.4-1.3 1.8-.4.2-.7.5-.7.9v.9l7.1 4.7c.8.5.4 1.7-.5 1.7H5.4c-.9 0-1.3-1.2-.5-1.7L12 9.4" /></svg>
    </span>
  )
}

type Boot = { lic: LicenseStatus; linked: boolean; welcome: boolean }

export default function App() {
  const lang = useLang()
  const route = useRoute()
  const [boot, setBoot] = useState<Boot | null>(null)
  const [more, setMore] = useState(false)
  const [sync, setSync] = useState<SyncState | null>(null)
  const [phoneUpd, setPhoneUpd] = useState<PhoneUpdate | null>(null)
  const [pcUpd, setPcUpd] = useState<{ state: string; version?: string } | null>(null)
  const isOwner = useIsOwner()
  const role = useCurrentRole()
  const canDash = useHasPerm('viewDashboard')
  const canSuppliers = useHasPerm('manageSuppliers')
  const canExpenses = useHasPerm('manageExpenses')
  const canReports = useHasPerm('viewReports')
  const lock = useLock()
  const permAllowed = (p?: PermissionKey) => {
    if (!p) return true
    if (isOwner) return true
    if (p === 'viewDashboard') return canDash
    if (p === 'manageSuppliers') return canSuppliers
    if (p === 'manageExpenses') return canExpenses
    if (p === 'viewReports') return canReports
    return false
  }
  const settings = useLiveQuery(getSettings) || DEFAULT_SETTINGS
  const users = useLiveQuery(() => db.users.filter(u => u.active).toArray(), [])
  const lowCount = useLiveQuery(async () => {
    const m = new Map<string, number>()
    await db.moves.each(mv => m.set(mv.variantId, (m.get(mv.variantId) || 0) + mv.qty))
    const prods = new Map((await db.products.toArray()).map(p => [p.id!, p]))
    let n = 0
    await db.variants.each(v => { const p = prods.get(v.productId); if (p && !p.archived && p.sizes.includes(v.size) && (m.get(v.id!) || 0) <= p.minStock) n++ })
    return n
  }) || 0

  useEffect(() => {
    let alive = true
    ;(async () => {
      const { link } = await initSyncRole()
      // الهاتف المرتبط يتصل بالحاسوب أولاً ليرث ترخيصه
      if (link) await Promise.race([syncNow(), new Promise(r => setTimeout(r, 6000))])
      const lic = await licenseStatus()
      const welcome = !link && !(await db.kv.get('seeded')) && (await db.products.count()) === 0
      if (!alive) return
      setBoot({ lic, linked: !!link, welcome })
      const n = electron()
      if (n) {
        startServer()
        autoBackup()
        setInterval(autoBackup, 3600000)
        n.onUpdate(setPcUpd)
        n.updateState().then(setPcUpd)
      }
      if (link) startSyncLoop()
      checkPhoneUpdate().then(setPhoneUpd)
    })()
    return () => { alive = false }
  }, [])
  useEffect(() => onSyncState(s => {
    setSync(s)
    // بعد كل مزامنة: تفعيل الهاتف حين يُفعَّل الحاسوب (أو العكس)
    if (s.at) licenseStatus().then(lic => setBoot(b => (b && (b.lic.state !== lic.state || b.lic.via !== lic.via) ? { ...b, lic } : b)))
  }), [])
  useEffect(() => { setMore(false) }, [route.join('/')])

  if (!boot) return <div className="min-h-screen grid place-items-center text-umber">…</div>
  if (boot.lic.state === 'expired') return <LicenseLock st={boot.lic} onDone={async () => { const { link } = await initSyncRole(); const lic = await licenseStatus(); setBoot({ ...boot, lic, linked: !!link, welcome: boot.welcome && !link }); if (link) startSyncLoop() }} />
  if (boot.welcome) return <Welcome onDone={() => setBoot({ ...boot, welcome: false })} />
  if (users && users.length > 0 && !lock.who) return <WhoPicker />

  const [page, id] = route
  let body = null
  if (page === 'pos') body = <Pos />
  else if (page === 'stock') body = <Stock />
  else if (page === 'sales' && id) body = <SaleDetail id={id} />
  else if (page === 'sales') body = <Sales />
  else if (page === 'exchange') body = <Exchange saleId={id} />
  else if (page === 'customers') body = <Customers />
  else if (page === 'register') body = <Register />
  else if (page === 'suppliers') body = <PermOnly perm="manageSuppliers"><Suppliers /></PermOnly>
  else if (page === 'expenses') body = <PermOnly perm="manageExpenses"><Expenses /></PermOnly>
  else if (page === 'reports') body = <PermOnly perm="viewReports"><TrialGate title={t('nav.reports')} onLicense={() => go('settings')}><Reports /></TrialGate></PermOnly>
  else if (page === 'settings') body = <SettingsPage />
  else body = (isOwner || canDash) ? <Dashboard /> : <Pos />

  const activeKey = page === 'exchange' ? 'sales' : page || ''
  const nav = NAV.filter(n => permAllowed(n.perm))
  const mobileMain = (isOwner || canDash) ? ['', 'pos', 'stock', 'sales'] : ['pos', 'stock', 'sales', 'customers']
  const roleLabel = role === 'owner' ? t('role.owner') : role === 'manager' ? t('role.manager') : t('role.worker')
  const syncText = sync?.syncing
    ? t('sync.syncing')
    : sync?.ok
      ? `${t('sync.synced')}${sync.pending > 0 ? ` (${sync.pending} ${t('sync.pending')})` : ''}`
      : sync?.error
        ? `${t('sync.offline')}${sync.pending > 0 ? ` (${sync.pending})` : ''}`
        : t('sync.connecting')
  const lic = boot.lic
  const showLic = lic.state === 'trial' || (lic.state === 'licensed' && !lic.via && lic.daysLeft <= 30)

  return (
    <div className="min-h-full lg:flex">
      <aside className="hidden lg:flex fixed inset-y-0 start-0 w-[264px] bg-gradient-to-b from-[#0A1D31] via-[#0F2942] to-[#1D3F63] text-white flex-col p-5 z-30 overflow-y-auto no-scrollbar pattern">
        <div className="flex items-center gap-3 pb-5">
          <Logo dark />
          <div className="min-w-0">
            <div className="text-[19px] font-semibold tracking-wide">ModePro</div>
            <div className="text-[11px] text-white/50 truncate">{settings.shopName}</div>
          </div>
        </div>
        <nav className="flex flex-col gap-0.5">
          {NAV.map(n => {
            const on = activeKey === n.key
            const locked = !!n.perm && !permAllowed(n.perm)
            if (locked && n.key === '') return null
            return (
              <button key={n.key} onClick={() => go(n.key)}
                className={`flex items-center gap-3 px-4 h-11 rounded-lg text-[14.5px] transition-colors ${on ? 'bg-white/[0.1] text-white nav-on' : 'text-white/60 hover:text-white hover:bg-white/[0.05]'}`}>
                <n.icon size={18} strokeWidth={1.6} className={on ? 'text-gold' : ''} />
                <span className="whitespace-nowrap">{t(n.fullKey)}</span>
                {n.key === 'stock' && lowCount > 0 && <span className="ms-auto pill bg-out text-white">{lowCount}</span>}
                {locked && <Lock size={13} className="ms-auto opacity-50" />}
              </button>
            )
          })}
        </nav>
        <div className="mt-auto pt-4 space-y-2">
          {boot.linked && (
            <div className={`rounded-lg px-3 py-2 text-[12px] flex items-center gap-2 ${sync?.ok ? 'bg-white/[0.06] text-white/70' : sync?.syncing ? 'bg-gold/20 text-white' : 'bg-out/30 text-white'}`}>
              <Smartphone size={14} /> <span className="truncate">{syncText}</span>
            </div>
          )}
          <div className="rounded-lg bg-white/[0.06] p-3 flex items-center gap-3">
            <span className="w-10 h-10 rounded-full bg-gold text-ink grid place-items-center font-semibold">{(lock.who || settings.cashier).trim()[0] || 'م'}</span>
            <div className="min-w-0">
              <div className="text-[14px] font-medium truncate">{lock.who || settings.cashier}</div>
              <div className="text-[11px] text-white/50">{roleLabel}</div>
            </div>
          </div>
        </div>
      </aside>

      <div className="flex-1 lg:ms-[264px] min-w-0 flex flex-col min-h-screen">
        <header className="sticky top-0 z-20 bg-canvas/90 backdrop-blur border-b border-stone-line/70 pt-[env(safe-area-inset-top)]">
          <div className="flex items-center gap-3 px-4 lg:px-6 h-16">
            <div className="lg:hidden flex items-center gap-2.5 min-w-0">
              <Logo />
              <div className="min-w-0">
                <div className="text-[15px] font-semibold text-ink leading-tight truncate">{settings.shopName}</div>
                <div className="text-[11px] text-umber flex items-center gap-1"><span className={`w-1.5 h-1.5 rounded-full ${boot.linked ? (sync?.error ? 'bg-out' : sync?.syncing ? 'bg-low' : sync?.ok ? 'bg-ok' : 'bg-low') : 'bg-gold'}`} />{boot.linked ? (sync?.syncing ? t('sync.syncing') : sync?.error ? t('sync.offlineShort') : sync?.ok ? t('sync.syncedShort') : t('sync.connecting')) : (lock.who || settings.shopTag)}</div>
              </div>
            </div>
            <HeaderSearch />
            <div className="ms-auto flex items-center gap-2">
              <button
                onClick={() => setLang(lang === 'ar' ? 'fr' : 'ar')}
                className="inline-flex items-center gap-1.5 h-9 px-2.5 rounded-lg border border-stone-line bg-white hover:bg-sc-low text-[12px] font-semibold text-ink"
                title={lang === 'ar' ? 'Passer en français' : 'التبديل إلى العربية'}>
                <Languages size={15} className="text-gold-deep" />
                <span>{lang === 'ar' ? 'FR' : 'عربي'}</span>
              </button>
              {showLic && (
                <button onClick={() => go('settings')} className={`hidden sm:inline-flex items-center gap-1.5 text-[12px] px-3 h-9 rounded-full ${lic.daysLeft <= 5 ? 'bg-out-bg text-out-fg' : 'bg-gold-tint text-gold-text border border-gold/30'}`}>
                  {lic.state === 'trial' ? `${lang === 'fr' ? 'Essai' : 'تجربة'}: ${lic.daysLeft}j` : `${lang === 'fr' ? 'Expire dans' : 'ينتهي بعد'} ${lic.daysLeft}j`}
                </button>
              )}
              <button onClick={() => go('stock')} className="relative w-10 h-10 grid place-items-center rounded-lg hover:bg-sc-low" title={t('header.stockAlerts')}>
                <Bell size={19} />
                {lowCount > 0 && <span className="absolute top-2 end-2 w-2 h-2 rounded-full bg-out" />}
              </button>
            </div>
          </div>
          {(phoneUpd || pcUpd?.state === 'ready') && (
            <div className="bg-ink text-white text-[13px] px-4 py-2 flex items-center gap-3">
              <Download size={15} className="text-gold" />
              <span className="flex-1">إصدار جديد من ModePro ({phoneUpd?.version || pcUpd?.version}) جاهز</span>
              {phoneUpd && <button className="bg-gold text-ink rounded px-3 h-8 font-medium" onClick={() => openUrl(phoneUpd.url)}>تنزيل</button>}
              {pcUpd?.state === 'ready' && <button className="bg-gold text-ink rounded px-3 h-8 font-medium flex items-center gap-1" onClick={() => electron()?.installUpdate()}><RefreshCw size={13} /> أعد التشغيل الآن</button>}
            </div>
          )}
        </header>

        <main className="flex-1 px-4 lg:px-6 py-5 pb-28 lg:pb-8 max-w-[1500px] w-full mx-auto"><div className="-mx-4 lg:-mx-6 -mt-5 mb-4"><TrialBanner onLicense={() => go('settings')} /></div>{body}</main>
      </div>

      <nav className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-white border-t border-stone-line pb-[env(safe-area-inset-bottom)]">
        <div className="grid grid-cols-5 h-16">
          {[...mobileMain.map(k => NAV.find(n => n.key === k)!), { key: '__more', labelKey: 'nav.more', fullKey: '', icon: Menu } as Nav].map(n => {
            const on = n.key === '__more' ? more || !mobileMain.includes(activeKey) : activeKey === n.key
            return (
              <button key={n.key} onClick={() => (n.key === '__more' ? setMore(m => !m) : go(n.key))}
                className={`flex flex-col items-center justify-center gap-1 text-[11px] relative ${on ? 'text-gold-deep font-semibold' : 'text-muted'}`}>
                {on && <span className="absolute top-0 w-8 h-0.5 bg-gold rounded-full" />}
                <n.icon size={21} strokeWidth={1.6} />
                {t(n.labelKey)}
              </button>
            )
          })}
        </div>
      </nav>
      {more && (
        <div className="lg:hidden fixed inset-0 z-20 bg-black/20" onClick={() => setMore(false)}>
          <div className="absolute bottom-[72px] end-3 card p-2 w-60" onClick={e => e.stopPropagation()}>
            {nav.filter(n => !mobileMain.includes(n.key)).map(n => (
              <button key={n.key} onClick={() => go(n.key)} className="w-full flex items-center gap-3 px-3 h-12 rounded hover:bg-sc-low text-[14px]">
                <n.icon size={19} strokeWidth={1.6} /> {t(n.fullKey)}
              </button>
            ))}
          </div>
        </div>
      )}
      <Toaster />
      <Asker />
    </div>
  )
}

/** بحث الرأس: اقتراحات القطع من أول حرف، والاختيار أو Enter يفتح المخزون على النتيجة */
function HeaderSearch() {
  const c = useCatalog()
  const [q, setQ] = useState('')
  const open = (v: string) => { if (!v.trim()) return; sessionStorage.setItem('mp_q', v.trim()); go('stock'); window.dispatchEvent(new Event('mp-q')); setQ('') }
  return (
    <form className="hidden md:flex flex-1 max-w-md items-center gap-2 h-10 px-3 rounded-lg bg-sc-low relative"
      onSubmit={e => { e.preventDefault(); open(q) }}>
      <Search size={17} className="text-umber" />
      <SuggestInput value={q} onChange={setQ} className="bg-transparent outline-none flex-1 text-[14px]" placeholder={t('header.search')}
        options={c ? rank(c.products, q, p => [{ text: p.name }, { text: p.sku, code: true }, { text: p.category }, { text: p.material }], p => p.name)
          .map(p => ({ key: p.id!, title: p.name, sub: `${p.sku} · ${p.category}`, lead: <ProductImage p={p} className="w-9 h-10 rounded shrink-0" /> })) : []}
        onPick={id => open(c?.prodById.get(id)?.sku || '')} />
    </form>
  )
}