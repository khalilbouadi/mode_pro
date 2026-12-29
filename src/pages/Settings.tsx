import { useEffect, useState, type ReactNode } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import QRCode from 'qrcode'
import { Save, Download, Upload, RotateCcw, Store, Users, KeyRound, Smartphone, Printer, ScrollText, Info, QrCode,
  RefreshCw, Unlink, Plus, Trash2, MessageCircle, ShieldCheck, Wifi, LogOut, Languages, Coins, Lock,
} from 'lucide-react'
import {
  db, getSettings, saveSettings, dateOf, timeOf, DEFAULT_SETTINGS, SYNC_TABLES, CURRENCIES, setCurrencyDisplay,
  type Settings, type User, type CurrencyCode, type PermissionKey, type UserRole,
} from '../lib/db'
import { useLang, setLang, t } from '../lib/i18n'
import { licenseStatus, activate, type LicenseStatus } from '../lib/license'
import { isLimited, LOCKED_MSG } from '../lib/trial'
import { APP_VERSION, CONTACT_PHONE, waLink } from '../lib/brand'
import { electron, isElectron, openUrl } from '../lib/native'
import {
  setOwnerPin, useOwnerPinSet, hashPin, setWho, useLock, ownerLogout, useIsOwner, useHasPerm,
  audit, AUDIT_KINDS, ALL_PERMISSION_KEYS, DEFAULT_WORKER_PERMS, DEFAULT_MANAGER_PERMS, resolvePerms,
} from '../lib/lock'
import { exportBackup, restoreBackup } from '../lib/backup'
import { getLink, listPhones, newPairCode, revokePhone, pairWith, parsePairQr, unlink, syncNow, testServer, onSyncState, SYNC_PORT, type Phone, type SyncState, type Link } from '../lib/sync'
import { toast, ask, Modal, resizeImage } from '../components/ui'
import Scanner from '../components/Scanner'
import { OwnerOnly } from '../components/Gates'

function Section({ icon, title, children, sub }: { icon: ReactNode; title: string; sub?: string; children: ReactNode }) {
  return (
    <div className="card p-5">
      <div className="font-semibold flex items-center gap-2">{icon} {title}</div>
      {sub && <div className="text-[13px] text-umber mt-0.5">{sub}</div>}
      <div className="mt-4">{children}</div>
    </div>
  )
}

/* ───────── بيانات المحل ───────── */

function ShopSection() {
  const [s, setS] = useState<Settings>(DEFAULT_SETTINGS)
  useEffect(() => { getSettings().then(setS) }, [])
  const F = (k: keyof Settings, label: string, opts: { wide?: boolean; numeric?: boolean } = {}) => (
    <div className={opts.wide ? 'sm:col-span-2' : ''}><label className="label">{label}</label>
      <input className={`field ${opts.numeric ? 'num' : ''}`} inputMode={opts.numeric ? 'numeric' : undefined} value={String(s[k])}
        onChange={e => setS({ ...s, [k]: opts.numeric ? Number(e.target.value.replace(/[^\d.]/g, '')) || 0 : e.target.value })} /></div>
  )
  return (
    <Section icon={<Store size={18} />} title="بيانات المحل" sub="تظهر على التذكرة، وتصل إلى الهواتف المرتبطة">
      <div className="grid sm:grid-cols-2 gap-3">
        {F('shopName', 'اسم المحل')}{F('shopTag', 'النشاط (سطر تحت الاسم)')}
        {F('address', 'العنوان', { wide: true })}{F('phone', 'الهاتف')}{F('cashier', 'اسم البائع الافتراضي')}
        {F('rc', 'السجل التجاري RC (اختياري)')}{F('nif', 'NIF (اختياري)')}
        {F('tva', 'نسبة TVA % (0 = لا تظهر)', { numeric: true })}{F('minStockDefault', 'حد التنبيه الافتراضي', { numeric: true })}
        {F('footer', 'عبارة أسفل التذكرة', { wide: true })}
        <div className="sm:col-span-2"><label className="label">شعار المحل (يُطبع أعلى التذكرة)</label>
          <div className="flex items-center gap-3">
            <div className="w-14 h-14 rounded-lg border border-stone-line bg-stone-fill grid place-items-center overflow-hidden">{s.logo ? <img src={s.logo} alt="" className="w-full h-full object-contain" /> : <span className="text-[11px] text-umber">لا شعار</span>}</div>
            <label className="btn-line cursor-pointer">اختيار صورة<input type="file" accept="image/*" hidden onChange={async e => { const f = e.target.files?.[0]; if (f) setS({ ...s, logo: await resizeImage(f, 300) }) }} /></label>
            {s.logo && <button type="button" className="text-[13px] text-out font-semibold" onClick={() => setS({ ...s, logo: undefined })}>حذف</button>}
          </div>
        </div>
      </div>
      <button className="btn-dark mt-4" onClick={async () => { await saveSettings(s); toast('حُفظت الإعدادات') }}><Save size={16} /> حفظ</button>
    </Section>
  )
}

/* ───────── البائعون وكلمة السر ───────── */

function LangAndCurrencySection() {
  const lang = useLang()
  const canChangeCurrency = useHasPerm('changeCurrency')
  const [s, setS] = useState<Settings>(DEFAULT_SETTINGS)
  useEffect(() => { getSettings().then(setS) }, [])
  const cur: CurrencyCode = s.currency && CURRENCIES[s.currency] ? s.currency : 'DZD'
  const changeCurrency = async (next: CurrencyCode) => {
    if (!canChangeCurrency) return toast(t('set.currencyLocked'), 'err')
    const updated = { ...s, currency: next }
    setS(updated)
    setCurrencyDisplay(next)
    await saveSettings(updated)
    await audit('currency', `${lang === 'fr' ? 'Changement de devise' : 'تغيير العملة'}: ${cur} ← ${next}`)
    toast(t('set.currencySaved'))
  }
  const changeLang = async (next: 'ar' | 'fr') => {
    setLang(next)
    const updated = { ...s, lang: next }
    setS(updated)
    await saveSettings(updated)
  }
  return (
    <Section icon={<Languages size={18} />} title={t('set.langTitle')} sub={t('set.langSub')}>
      <div className="grid sm:grid-cols-2 gap-4">
        <div>
          <label className="label">{t('set.langLabel')}</label>
          <div className="grid grid-cols-2 gap-2">
            <button type="button" onClick={() => changeLang('ar')}
              className={`h-11 rounded-lg border font-medium text-[14px] ${lang === 'ar' ? 'bg-ink text-white border-ink' : 'bg-white border-stone-line hover:bg-sc-low'}`}>
              العربية (AR)
            </button>
            <button type="button" onClick={() => changeLang('fr')}
              className={`h-11 rounded-lg border font-medium text-[14px] ${lang === 'fr' ? 'bg-ink text-white border-ink' : 'bg-white border-stone-line hover:bg-sc-low'}`}>
              Français (FR)
            </button>
          </div>
        </div>
        <div>
          <label className="label flex items-center gap-1.5"><Coins size={14} /> {t('set.currencyLabel')}</label>
          <select
            className="field disabled:opacity-60"
            value={cur}
            disabled={!canChangeCurrency}
            onChange={e => changeCurrency(e.target.value as CurrencyCode)}>
            {(Object.keys(CURRENCIES) as CurrencyCode[]).map(k => (
              <option key={k} value={k}>
                {lang === 'fr' ? CURRENCIES[k].labelFr : CURRENCIES[k].labelAr}
              </option>
            ))}
          </select>
          {!canChangeCurrency && (
            <div className="text-[11px] text-umber mt-1 flex items-center gap-1">
              <Lock size={11} /> {t('set.currencyLocked')}
            </div>
          )}
        </div>
      </div>
    </Section>
  )
}

/* ───────── البائعون والصلاحيات وكلمة السر ───────── */

function UsersSection() {
  const lang = useLang()
  const users = useLiveQuery(() => db.users.toArray(), []) || []
  const pinSet = useOwnerPinSet()
  const l = useLock()
  const [pin, setPin] = useState({ a: '', b: '' })
  const [nu, setNu] = useState<{ name: string; pin: string; role: UserRole }>({ name: '', pin: '', role: 'worker' })
  const [pinOpen, setPinOpen] = useState(false)
  const [editing, setEditing] = useState<User | null>(null)
  const [editPerms, setEditPerms] = useState<Record<PermissionKey, boolean>>({ ...DEFAULT_WORKER_PERMS })
  const [editRole, setEditRole] = useState<UserRole>('worker')
  const savePin = async () => {
    if (pin.a.length < 4) return toast('4 أرقام على الأقل', 'err')
    if (pin.a !== pin.b) return toast('الرمزان غير متطابقين', 'err')
    await setOwnerPin(pin.a); setPin({ a: '', b: '' }); setPinOpen(false); toast('ضُبطت كلمة السر')
  }
  const addUser = async () => {
    if (!nu.name.trim()) return
    const perms = nu.role === 'manager' ? { ...DEFAULT_MANAGER_PERMS } : { ...DEFAULT_WORKER_PERMS }
    await db.users.add({
      name: nu.name.trim(),
      pin: nu.pin ? await hashPin(nu.pin) : '',
      active: true,
      role: nu.role,
      permissions: perms,
      createdAt: Date.now(),
    })
    await audit('user', `إضافة ${nu.role === 'manager' ? 'المدير' : 'العامل'} ${nu.name}`)
    setNu({ name: '', pin: '', role: 'worker' })
  }
  const toggle = async (u: User) => { await db.users.update(u.id!, { active: !u.active }); await audit('user', `${u.active ? 'إيقاف' : 'تفعيل'} ${u.name}`) }
  const openPerms = (u: User) => {
    setEditing(u)
    setEditRole(u.role === 'manager' ? 'manager' : 'worker')
    setEditPerms(resolvePerms(u))
  }
  const savePerms = async () => {
    if (!editing?.id) return
    await db.users.update(editing.id, { role: editRole, permissions: editPerms })
    await audit('perm', `تعديل صلاحيات ${editing.name} (${editRole === 'manager' ? 'مدير' : 'عامل'})`)
    setEditing(null)
    toast(t('set.saved'))
  }
  return (
    <Section icon={<Users size={18} />} title={lang === 'fr' ? 'Utilisateurs, rôles et permissions' : 'العاملون والصلاحيات وكلمة سر المدير'} sub={lang === 'fr' ? "Définissez précisément ce que chaque employé peut voir (chiffre d'affaires, devise, stock…)" : 'حدد بدقة ما يراه كل عامل أو مدير (رقم الأعمال، تغيير العملة، التقارير، المخزون…)'}>
      <div className="flex flex-wrap items-center gap-2 mb-5">
        <span className={`pill ${pinSet ? 'bg-ok-bg text-ok-fg' : 'bg-low-bg text-low-fg'}`}><ShieldCheck size={12} /> {pinSet ? (lang === 'fr' ? 'Code gérant actif' : 'كلمة السر مضبوطة') : (lang === 'fr' ? 'Sans code gérant' : 'دون كلمة سر: كل من يفتح التطبيق يرى كل شيء')}</span>
        <button className="btn-line h-9" onClick={() => setPinOpen(true)}><KeyRound size={15} /> {pinSet ? (lang === 'fr' ? 'Changer code' : 'تغيير كلمة السر') : (lang === 'fr' ? 'Définir code' : 'ضبط كلمة السر')}</button>
        {pinSet && <button className="btn-soft h-9" onClick={() => setOwnerPin(null)}>{lang === 'fr' ? 'Supprimer' : 'إلغاؤها'}</button>}
        {pinSet && l.unlocked && <button className="btn-soft h-9" onClick={ownerLogout}><LogOut size={15} /> {lang === 'fr' ? 'Verrouiller' : 'خروج صاحب المحل'}</button>}
      </div>
      <div className="text-[13px] font-semibold mb-2">{lang === 'fr' ? 'Équipe' : 'العاملون والمديرون'}</div>
      {users.map(u => (
        <div key={u.id} className="flex flex-wrap items-center gap-3 py-2.5 border-b border-stone-line">
          <span className="w-8 h-8 rounded-full bg-sc grid place-items-center text-[13px] font-semibold">{u.name[0]}</span>
          <div className="flex-1 min-w-0">
            <div className={u.active ? 'font-medium' : 'line-through text-umber'}>
              {u.name} <span className={`pill ms-1 ${u.role === 'manager' ? 'bg-gold-soft/60 text-gold-deep' : 'bg-sc text-muted'}`}>{u.role === 'manager' ? t('role.manager') : t('role.worker')}</span>
            </div>
            <div className="text-[11px] text-umber">
              {u.pin ? 'PIN ●●●●' : (lang === 'fr' ? 'Sans PIN' : 'دون رمز')}
              {resolvePerms(u).viewRevenue ? ` · ${lang === 'fr' ? 'CA visible' : 'يرى رقم الأعمال'}` : ` · ${lang === 'fr' ? 'CA masqué' : 'رقم الأعمال مخفي'}`}
              {resolvePerms(u).changeCurrency ? ` · ${lang === 'fr' ? 'Devise' : 'تغيير العملة'}` : ''}
            </div>
          </div>
          <button className="btn-soft h-8 px-2.5 text-[12px]" onClick={() => openPerms(u)}><ShieldCheck size={13} /> {t('set.perms')}</button>
          <button className="text-[12px] text-gold-deep" onClick={() => toggle(u)}>{u.active ? (lang === 'fr' ? 'Désactiver' : 'إيقاف') : (lang === 'fr' ? 'Activer' : 'تفعيل')}</button>
        </div>
      ))}
      <div className="flex flex-wrap gap-2 mt-3">
        <input className="field flex-1 min-w-[140px]" placeholder={lang === 'fr' ? 'Nom' : 'اسم العامل'} value={nu.name} onChange={e => setNu({ ...nu, name: e.target.value })} />
        <select className="field w-32" value={nu.role} onChange={e => setNu({ ...nu, role: e.target.value as UserRole })}>
          <option value="worker">{t('role.worker')}</option>
          <option value="manager">{t('role.manager')}</option>
        </select>
        <input className="field w-28 num" inputMode="numeric" placeholder="PIN" value={nu.pin} onChange={e => setNu({ ...nu, pin: e.target.value.replace(/\D/g, '').slice(0, 8) })} />
        <button className="btn-dark shrink-0" onClick={addUser}><Plus size={16} /></button>
      </div>
      {users.length > 0 && <button className="btn-soft h-9 mt-3" onClick={() => setWho('', '')}>{t('set.whoSwitch')} ({l.who || '—'})</button>}
      <Modal open={pinOpen} onClose={() => setPinOpen(false)} title={lang === 'fr' ? 'Code gérant' : 'كلمة سر صاحب المحل'} footer={<button className="btn-dark" onClick={savePin}>{t('set.save')}</button>}>
        <div className="space-y-3">
          <div><label className="label">{lang === 'fr' ? '4 à 8 chiffres' : 'رمز من 4 إلى 8 أرقام'}</label><input autoFocus type="password" inputMode="numeric" className="field num" value={pin.a} onChange={e => setPin({ ...pin, a: e.target.value.replace(/\D/g, '').slice(0, 8) })} /></div>
          <div><label className="label">{lang === 'fr' ? 'Confirmer' : 'أعد كتابته'}</label><input type="password" inputMode="numeric" className="field num" value={pin.b} onChange={e => setPin({ ...pin, b: e.target.value.replace(/\D/g, '').slice(0, 8) })} /></div>
          <div className="text-[12px] text-umber">احفظه جيداً. إن نسيته: انسخ بياناتك احتياطياً واتصل بنا.</div>
        </div>
      </Modal>
      <Modal open={!!editing} onClose={() => setEditing(null)} title={`${t('set.editPerms')} — ${editing?.name || ''}`} footer={<button className="btn-dark" onClick={savePerms}><Save size={15} /> {t('set.save')}</button>}>
        <div className="space-y-3">
          <div>
            <label className="label">{t('set.role')}</label>
            <div className="grid grid-cols-2 gap-2">
              <button type="button" onClick={() => { setEditRole('worker'); setEditPerms({ ...DEFAULT_WORKER_PERMS }) }}
                className={`h-10 rounded-lg border text-[13px] font-medium ${editRole === 'worker' ? 'bg-ink text-white border-ink' : 'border-stone-line'}`}>
                {t('role.worker')}
              </button>
              <button type="button" onClick={() => { setEditRole('manager'); setEditPerms({ ...DEFAULT_MANAGER_PERMS }) }}
                className={`h-10 rounded-lg border text-[13px] font-medium ${editRole === 'manager' ? 'bg-ink text-white border-ink' : 'border-stone-line'}`}>
                {t('role.manager')}
              </button>
            </div>
          </div>
          <div className="divide-y divide-stone-line border border-stone-line rounded-lg px-3">
            {ALL_PERMISSION_KEYS.map(k => (
              <label key={k} className="flex items-center justify-between gap-3 py-2.5 text-[13.5px] cursor-pointer">
                <span>{t(`perm.${k}`)}</span>
                <input
                  type="checkbox"
                  className="w-4 h-4 accent-[#0284C7]"
                  checked={!!editPerms[k]}
                  onChange={e => setEditPerms({ ...editPerms, [k]: e.target.checked })}
                />
              </label>
            ))}
          </div>
        </div>
      </Modal>
    </Section>
  )
}

/* ───────── الترخيص ───────── */

function LicenseSection() {
  const [st, setSt] = useState<LicenseStatus | null>(null)
  const [code, setCode] = useState('')
  const [msg, setMsg] = useState('')
  useEffect(() => { licenseStatus().then(setSt) }, [])
  if (!st) return null
  const go = async () => { const r = await activate(code); setMsg(r.msg); if (r.ok) { setCode(''); setSt(await licenseStatus()); await audit('license', r.msg) } }
  return (
    <Section icon={<KeyRound size={18} />} title="الترخيص والتفعيل">
      <div className={`rounded-lg p-4 mb-4 ${st.state === 'licensed' ? 'bg-ok-bg' : st.state === 'trial' ? 'bg-gold-tint border border-gold/30' : 'bg-out-bg'}`}>
        <div className="font-semibold">{st.state === 'licensed' ? (st.via ? `مفعّل عبر حاسوب المحل («${st.name}»)` : `مفعّل باسم «${st.name}»`) : st.state === 'trial' ? 'الفترة التجريبية' : 'منتهٍ'}</div>
        <div className="text-[13px] text-muted">{st.state === 'licensed' ? `صالح حتى ${st.expires} (${st.daysLeft} يوماً)` : st.state === 'trial' ? `بقي ${st.daysLeft} يوماً (حتى ${st.trialEnd}) — ${st.limited ? 'وضع محدود: الوثائق تحمل علامة «نسخة تجريبية» والتقارير وربط الهواتف مقفلة' : `كل الميزات مفتوحة ${st.fullLeft ?? 0} يوماً، ثم وضع محدود`}` : ''}</div>
      </div>
      <div className="label">رقم هذا الجهاز</div>
      <div className="flex gap-2 mb-4"><div className="field flex items-center num font-semibold tracking-wider select-all" dir="ltr">{st.device}</div>
        <button className="btn-line shrink-0" onClick={() => navigator.clipboard?.writeText(st.device).then(() => toast('نُسخ'))}>نسخ</button>
        <button className="btn shrink-0 bg-[#25D366] text-white" onClick={() => openUrl(waLink(`السلام عليكم، أريد ${st.state === 'licensed' ? 'تجديد' : 'تفعيل'} ModePro.\nرقم الجهاز: ${st.device}`))}><MessageCircle size={16} /></button></div>
      <div className="text-[12px] text-umber mb-3">{isElectron() ? 'تفعيل هذا الحاسوب يفعّل تلقائياً كل الهواتف المرتبطة به.' : 'هاتف مرتبط بحاسوب مفعّل يُفعَّل تلقائياً، ولا يحتاج رمزاً خاصاً.'}</div>
      <div className="label">رمز التفعيل</div>
      <textarea className="field h-20 py-2 text-[12px] num" dir="ltr" placeholder="MP1.xxxx.yyyy" value={code} onChange={e => setCode(e.target.value)} />
      {msg && <div className="text-[13px] mt-2">{msg}</div>}
      <button className="btn-dark mt-3" disabled={!code.trim()} onClick={go}>تفعيل</button>
    </Section>
  )
}

/* ───────── الربط والمزامنة ───────── */

function ServerPanel() {
  const [info, setInfo] = useState<{ ips: string[]; port: number; running: boolean } | null>(null)
  const [qr, setQr] = useState<{ img: string; code: string; url: string; role: string } | null>(null)
  const phones = useLiveQuery(listPhones, []) || []
  useEffect(() => {
    const refresh = () => electron()?.lanInfo().then(setInfo)
    refresh()
    const t = setInterval(refresh, 5000)
    return () => clearInterval(t)
  }, [])
  const pair = async (role: Phone['role']) => {
    if (isLimited()) return toast(LOCKED_MSG, 'err')
    const code = await newPairCode(role)
    const url = `http://${info?.ips[0] || '192.168.1.2'}:${info?.port || SYNC_PORT}`
    setQr({ img: await QRCode.toDataURL(`MPSYNC|${url}|${code}`, { margin: 1, width: 280 }), code, url, role })
  }
  return (
    <>
      <div className={`rounded-lg p-3 mb-4 text-[13px] ${info?.running ? 'bg-ok-bg text-ok-fg' : 'bg-low-bg text-low-fg'}`}>
        <Wifi size={14} className="inline me-1" /> {info?.running ? `هذا الحاسوب هو الرئيسي — يستقبل الهواتف على ${info.ips.join(' أو ') || '…'} (المنفذ ${info.port})` : 'خادم المزامنة متوقف'}
      </div>
      <div className="flex gap-2 mb-4">
        <button className="btn-dark" onClick={() => pair('full')}><QrCode size={16} /> ربط هاتف (كامل)</button>
        <button className="btn-line" onClick={() => pair('seller')}><QrCode size={16} /> ربط هاتف بائع</button>
      </div>
      <div className="text-[13px] font-semibold mb-2">الهواتف المرتبطة</div>
      {phones.length === 0 && <div className="text-[13px] text-umber">لا هواتف بعد</div>}
      {phones.map(p => (
        <div key={p.token} className="flex items-center gap-3 py-2 border-b border-stone-line text-[13px]">
          <Smartphone size={16} />
          <div className="flex-1"><div className="font-medium">{p.name} <span className="pill bg-sc text-ink">{p.role === 'seller' ? 'بائع' : 'كامل'}</span></div>
            <div className="text-[11px] text-umber num">{p.device} · آخر اتصال: {p.last ? `${dateOf(p.last)} ${timeOf(p.last)}` : '—'}</div></div>
          <button className="text-out-fg text-[12px]" onClick={async () => { if (await ask(`إلغاء ربط «${p.name}»؟`, true)) revokePhone(p.token) }}><Trash2 size={15} /></button>
        </div>
      ))}
      <Modal open={!!qr} onClose={() => setQr(null)} title={`ربط هاتف ${qr?.role === 'seller' ? 'بائع' : 'كامل'}`}>
        {qr && <div className="text-center">
          <img src={qr.img} className="mx-auto rounded-lg border border-stone-line" width={260} height={260} />
          <div className="text-[13px] text-umber mt-3">في الهاتف: ModePro ← الإعدادات ← الربط بالحاسوب ← مسح الرمز</div>
          <div className="mt-3 text-[13px]">أو أدخل يدوياً: <b className="num" dir="ltr">{qr.url}</b> والرمز <b className="num text-[18px] tracking-widest">{qr.code}</b></div>
          <div className="text-[11px] text-umber mt-2">صالح 15 دقيقة. الهاتف والحاسوب على شبكة الواي فاي نفسها.</div>
        </div>}
      </Modal>
    </>
  )
}

function Linked({ link, st }: { link: Link; st: SyncState | null }) {
  const [testing, setTesting] = useState(false)
  const check = async () => {
    setTesting(true)
    const r = await testServer(link.url)
    setTesting(false)
    toast(r.ok ? `${t('sync.testOk')} (${r.latencyMs} ms)` : r.error || t('sync.testFail'), r.ok ? 'ok' : 'err')
  }
  return (
    <>
      <div className={`rounded-lg p-4 mb-3 ${st?.ok ? 'bg-ok-bg' : st?.error ? 'bg-out-bg' : 'bg-sc-low'}`}>
        <div className="font-semibold">مرتبط بـ «{link.shop}» <span className="pill bg-white text-ink">{link.role === 'seller' ? t('role.worker') : 'كامل'}</span></div>
        <div className="text-[12px] text-muted num" dir="ltr">{link.url}</div>
        <div className="text-[13px] mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
          <span>{st?.syncing ? t('sync.syncing') : st?.error ? `⚠ ${st.error}` : st?.at ? `${t('sync.syncedShort')} ${timeOf(st.at)}` : '…'}</span>
          {!!st?.latencyMs && <span className="text-[11px] text-umber num">{t('sync.latency')}: {st.latencyMs} ms</span>}
          {!!st?.pending && <span className="pill bg-low-bg text-low-fg num">{st.pending} {t('sync.pending')}</span>}
          {!!st?.conflicts && <span className="text-[11px] text-umber num">conflicts: {st.conflicts}</span>}
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        <button className="btn-dark" disabled={!!st?.syncing} onClick={() => syncNow().then(s => toast(s.ok ? t('sync.syncedShort') : s.error || t('sync.testFail'), s.ok ? 'ok' : 'err'))}><RefreshCw size={16} className={st?.syncing ? 'animate-spin' : ''} /> {t('sync.now')}</button>
        <button className="btn-line" disabled={testing} onClick={check}><Wifi size={16} /> {t('sync.test')}</button>
        <button className="btn-line" onClick={async () => { if (await ask('فك الربط؟ يبقى ما في الهاتف من بيانات لكنه لا يتزامن بعدها.', true)) unlink() }}><Unlink size={16} /> فك الربط</button>
      </div>
    </>
  )
}

function PhonePanel() {
  const link = useLiveQuery(getLink, [])
  const [st, setSt] = useState<SyncState | null>(null)
  const [scan, setScan] = useState(false)
  const [m, setM] = useState({ url: '', code: '', name: '' })
  const [busy, setBusy] = useState(false)
  useEffect(() => onSyncState(setSt), [])
  const doPair = async (url: string, code: string) => {
    if (!(await ask('ربط هذا الهاتف يستبدل بياناته ببيانات الحاسوب الرئيسي. متابعة؟', true))) return
    setBusy(true)
    const r = await pairWith(url, code, m.name || 'هاتف')
    setBusy(false)
    toast(r.msg, r.ok ? 'ok' : 'err')
  }
  if (link === undefined) return null
  if (link) return <Linked link={link} st={st} />
  return (
    <>
      <div className="text-[13px] text-umber mb-3">اربط هذا الجهاز بالحاسوب الرئيسي ليعمل على بيانات المحل نفسها (البيع، المخزون، الزبائن).</div>
      <div className="mb-3"><label className="label">اسم هذا الهاتف</label><input className="field" placeholder="مثال: هاتف أمين" value={m.name} onChange={e => setM({ ...m, name: e.target.value })} /></div>
      <button className="btn-dark w-full mb-3" disabled={busy} onClick={() => setScan(true)}><QrCode size={17} /> مسح رمز الربط من الحاسوب</button>
      <div className="text-[12px] text-umber text-center mb-2">أو يدوياً</div>
      <div className="grid grid-cols-[1fr_110px_auto] gap-2">
        <input className="field num" dir="ltr" placeholder="192.168.1.10" value={m.url} onChange={e => setM({ ...m, url: e.target.value })} />
        <input className="field num" inputMode="numeric" placeholder="الرمز" value={m.code} onChange={e => setM({ ...m, code: e.target.value.replace(/\D/g, '') })} />
        <button className="btn-line" disabled={busy || !m.url || !m.code} onClick={() => doPair(m.url, m.code)}>ربط</button>
      </div>
      <Scanner open={scan} title="امسح رمز الربط" onClose={() => setScan(false)} onResult={t => { setScan(false); const p = parsePairQr(t); if (p) doPair(p.url, p.code); else toast('هذا ليس رمز ربط ModePro', 'err') }} />
    </>
  )
}

/* ───────── الطباعة والنسخ ───────── */

function PrintSection() {
  const direct = useLiveQuery(async () => !!(await db.kv.get('directPrint'))?.value, []) ?? false
  return (
    <Section icon={<Printer size={18} />} title="الطباعة" sub={isElectron() ? 'تذكرة حرارية 80 مم وملصقات 50×30 مم' : 'على الهاتف تُنشأ التذكرة PDF وتُشارك (واتساب، طابعة بلوتوث…)'}>
      {isElectron() ? (
        <label className="flex items-center gap-2 text-[14px]"><input type="checkbox" className="w-4 h-4 accent-[#0284C7]" checked={direct} onChange={e => db.kv.put({ key: 'directPrint', value: e.target.checked })} /> طباعة مباشرة على الطابعة الافتراضية دون نافذة</label>
      ) : <div className="text-[13px] text-umber">لا إعدادات إضافية.</div>}
    </Section>
  )
}

function BackupSection() {
  const last = useLiveQuery(async () => (await db.kv.get('lastBackup'))?.value as number | undefined, [])
  const [dir, setDir] = useState('')
  useEffect(() => { electron()?.backupDir().then(setDir) }, [])
  const restore = async (file?: File) => {
    if (!file) return
    if (!(await ask('استرجاع هذه النسخة يستبدل كل البيانات الحالية. متابعة؟', true))) return
    try { await restoreBackup(await file.text()); await audit('backup', 'استرجاع نسخة احتياطية'); toast('استُرجعت البيانات'); setTimeout(() => location.reload(), 600) }
    catch { toast('الملف ليس نسخة ModePro صالحة', 'err') }
  }
  const wipe = async () => {
    if (!(await ask('مسح كل السلع والفواتير والزبائن والبدء من جديد؟ نزّل نسخة احتياطية أولاً. لا يمكن التراجع.', true))) return
    const keep = await db.config.get('settings')
    const tables = [...SYNC_TABLES, 'held'] as const
    await db.transaction('rw', tables.map(t => db.table(t)), async () => { for (const t of tables) await db.table(t).clear() })
    if (keep) await db.config.put({ id: 'settings', value: keep.value })
    await db.kv.put({ key: 'seeded', value: true })
    toast('مُسحت البيانات'); setTimeout(() => location.reload(), 600)
  }
  return (
    <Section icon={<Download size={18} />} title="النسخ الاحتياطي" sub={isElectron() ? `نسخة تلقائية كل يوم في: ${dir}` : 'نزّل نسخة بانتظام واحفظها في فلاش أو Google Drive'}>
      <div className="flex flex-wrap gap-2">
        <button className="btn-dark" onClick={async () => { const w = await exportBackup(); toast(isElectron() ? `حُفظت في ${w}` : 'نُزّلت النسخة') }}><Download size={16} /> نسخة الآن</button>
        <label className="btn-line cursor-pointer"><Upload size={16} /> استرجاع نسخة<input type="file" accept=".json,application/json" className="hidden" onChange={e => restore(e.target.files?.[0])} /></label>
        {isElectron() && <button className="btn-soft" onClick={async () => { const d = await electron()!.pickBackupDir(); if (d) setDir(d) }}>تغيير المجلد (فلاش…)</button>}
      </div>
      {last && <div className="text-[12px] text-umber mt-2">آخر نسخة يدوية: {dateOf(last)} {timeOf(last)}</div>}
      <button className="btn-line text-out-fg border-out/40 mt-5" onClick={wipe}><RotateCcw size={16} /> مسح كل البيانات والبدء من جديد</button>
    </Section>
  )
}

function AuditSection() {
  const list = useLiveQuery(() => db.audit.orderBy('at').reverse().limit(200).toArray(), []) || []
  const [open, setOpen] = useState(false)
  return (
    <Section icon={<ScrollText size={18} />} title="سجل العمليات الحساسة" sub="الإلغاء، تعديل المخزون، التخفيضات الكبيرة، إغلاق الصندوق، البائعون…">
      <button className="btn-line" onClick={() => setOpen(true)}>عرض السجل ({list.length})</button>
      <Modal open={open} onClose={() => setOpen(false)} title="سجل العمليات" wide>
        {list.length === 0 && <div className="text-[13px] text-umber text-center py-6">لا عمليات بعد</div>}
        {list.map(a => (
          <div key={a.id} className="flex gap-3 py-2 border-b border-stone-line text-[13px]">
            <span className="pill bg-sc text-ink shrink-0 h-fit">{AUDIT_KINDS[a.kind] || a.kind}</span>
            <div className="flex-1">{a.text}<div className="text-[11px] text-umber">{a.by || '—'} · {a.device}</div></div>
            <span className="text-[11px] text-umber num whitespace-nowrap">{dateOf(a.at)} {timeOf(a.at)}</span>
          </div>
        ))}
      </Modal>
    </Section>
  )
}

export default function SettingsPage() {
  useLang()
  const isOwner = useIsOwner()
  return (
    <div className="max-w-3xl mx-auto w-full flex flex-col gap-4">
      <h1 className="h-title">{t('set.title')}</h1>
      <LangAndCurrencySection />
      <LicenseSection />
      <Section icon={<Smartphone size={18} />} title={isElectron() ? 'الهواتف المرتبطة (المزامنة)' : 'الربط بالحاسوب الرئيسي'}>
        {isElectron() ? (isOwner ? <ServerPanel /> : <div className="text-[13px] text-umber">لصاحب المحل</div>) : <PhonePanel />}
      </Section>
      <PrintSection />
      <OwnerOnly>
        <div className="flex flex-col gap-4">
          <ShopSection />
          <UsersSection />
          <BackupSection />
          <AuditSection />
        </div>
      </OwnerOnly>
      <Section icon={<Info size={18} />} title="حول التطبيق">
        <div className="text-[14px]">ModePro — نقطة بيع ومخزون لمحلات الملابس والأحذية · الإصدار <b className="num">{APP_VERSION}</b></div>
        <div className="text-[13px] text-umber mt-1">الدعم والتراخيص: <span className="num">{CONTACT_PHONE}</span></div>
        <button className="btn mt-3 bg-[#25D366] text-white" onClick={() => openUrl(waLink('السلام عليكم، لدي سؤال عن تطبيق ModePro.'))}><MessageCircle size={16} /> واتساب</button>
      </Section>
    </div>
  )
}