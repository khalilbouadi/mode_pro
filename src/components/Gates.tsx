import { useState, type ReactNode } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Lock, KeyRound, MessageCircle, Download, UserRound, Sparkles, Store, ShieldCheck, Delete, Monitor, QrCode } from 'lucide-react'
import { pairWith, parsePairQr } from '../lib/sync'
import { isElectron } from '../lib/native'
import Scanner from './Scanner'
import { db, getSettings, type PermissionKey } from '../lib/db'
import { activate, type LicenseStatus } from '../lib/license'
import { CONTACT_PHONE, waLink, PRICE_INFO } from '../lib/brand'
import { openUrl } from '../lib/native'
import { useIsOwner, useHasPerm, ownerLogin, sellerLogin, useLock, setWho, useOwnerPinSet } from '../lib/lock'
import { t, useLang } from '../lib/i18n'
import { exportBackup } from '../lib/backup'
import { seedDemo } from '../lib/shop'
import { toast } from './ui'

/* ───────── شاشة القفل (انتهاء التجربة أو الترخيص) ───────── */

export function LicenseLock({ st, onDone }: { st: LicenseStatus; onDone: () => void }) {
  const [code, setCode] = useState('')
  const [msg, setMsg] = useState('')
  const [pair, setPair] = useState(false)
  const [scan, setScan] = useState(false)
  const [m, setM] = useState({ url: '', code: '' })
  const doPair = async (url: string, c: string) => {
    setMsg('جارٍ الاتصال بالحاسوب…')
    const r = await pairWith(url, c, 'هاتف')
    setMsg(r.msg)
    if (r.ok) { toast(r.msg); onDone() }
  }
  const go = async () => {
    const r = await activate(code)
    setMsg(r.msg)
    if (r.ok) { toast(r.msg); onDone() }
  }
  const wa = waLink(`السلام عليكم، أريد تفعيل تطبيق ModePro.\nرقم الجهاز: ${st.device}`)
  return (
    <div className="min-h-screen bg-ink-side text-white grid place-items-center p-5">
      <div className="w-full max-w-md">
        <div className="w-16 h-16 rounded-2xl bg-white/10 grid place-items-center mx-auto mb-4"><Lock className="text-gold" /></div>
        <h1 className="text-[24px] font-semibold text-center">{st.expires ? 'انتهت صلاحية الترخيص' : 'انتهت الفترة التجريبية'}</h1>
        <p className="text-white/60 text-center text-[14px] mt-1">بياناتك محفوظة كاملة. فعّل التطبيق لمتابعة العمل.</p>
        <div className="bg-white rounded-xl text-ink p-5 mt-6 space-y-4">
          <div><div className="label">رقم هذا الجهاز</div>
            <div className="flex items-center gap-2"><div className="field flex items-center num font-semibold tracking-wider select-all" dir="ltr">{st.device}</div>
              <button className="btn-line shrink-0" onClick={() => navigator.clipboard?.writeText(st.device).then(() => toast('نُسخ'))}>نسخ</button></div></div>
          <button className="btn w-full bg-[#25D366] text-white hover:bg-[#1ebe5a]" onClick={() => openUrl(wa)}><MessageCircle size={18} /> اطلب الرمز عبر واتساب ({CONTACT_PHONE})</button>
          <div className="text-[12px] text-umber text-center">{PRICE_INFO}</div>
          <div><div className="label">رمز التفعيل</div>
            <textarea className="field h-24 py-2 text-[12px] num" dir="ltr" placeholder="MP1.xxxx.yyyy" value={code} onChange={e => setCode(e.target.value)} /></div>
          {msg && <div className="text-[13px] text-out-fg">{msg}</div>}
          <button className="btn-dark w-full" disabled={!code.trim()} onClick={go}><KeyRound size={17} /> تفعيل</button>
          {!isElectron() && (pair ? (
            <div className="rounded-lg border border-stone-line p-3 space-y-2">
              <div className="text-[13px] text-umber">اربط هذا الهاتف بحاسوب المحل المفعّل فيُفعَّل تلقائياً. <b>بيانات الهاتف تُستبدل ببيانات الحاسوب.</b></div>
              <button className="btn-dark w-full" onClick={() => setScan(true)}><QrCode size={16} /> مسح رمز الربط</button>
              <div className="grid grid-cols-[1fr_96px_auto] gap-2">
                <input className="field num" dir="ltr" placeholder="192.168.1.10" value={m.url} onChange={e => setM({ ...m, url: e.target.value })} />
                <input className="field num" inputMode="numeric" placeholder="الرمز" value={m.code} onChange={e => setM({ ...m, code: e.target.value.replace(/\D/g, '') })} />
                <button className="btn-line" disabled={!m.url || !m.code} onClick={() => doPair(m.url, m.code)}>ربط</button>
              </div>
            </div>
          ) : <button className="btn-gold w-full" onClick={() => setPair(true)}><Monitor size={16} /> ربط بحاسوب المحل المفعّل</button>)}
          <button className="btn-line w-full" onClick={() => exportBackup()}><Download size={16} /> تنزيل نسخة احتياطية من بياناتي</button>
          <Scanner open={scan} title="امسح رمز الربط" onClose={() => setScan(false)} onResult={t => { setScan(false); const p = parsePairQr(t); if (p) doPair(p.url, p.code); else setMsg('هذا ليس رمز ربط ModePro') }} />
        </div>
      </div>
    </div>
  )
}

/* ───────── لوحة الأرقام ───────── */

function PinPad({ onSubmit, title, sub }: { onSubmit: (pin: string) => Promise<boolean>; title: string; sub?: string }) {
  const [pin, setPin] = useState('')
  const [bad, setBad] = useState(false)
  const press = async (d: string) => {
    const p = (pin + d).slice(0, 8)
    setPin(p); setBad(false)
  }
  const ok = async () => {
    if (!(await onSubmit(pin))) { setBad(true); setPin('') }
  }
  return (
    <div className="text-center">
      <div className="font-semibold text-[17px]">{title}</div>
      {sub && <div className="text-[13px] text-umber">{sub}</div>}
      <div className={`flex justify-center gap-2 my-5 ${bad ? 'animate-pulse' : ''}`}>
        {Array.from({ length: Math.max(4, pin.length) }, (_, i) => <span key={i} className={`w-3.5 h-3.5 rounded-full ${i < pin.length ? (bad ? 'bg-out' : 'bg-ink') : 'bg-sc-high'}`} />)}
      </div>
      {bad && <div className="text-out-fg text-[13px] -mt-3 mb-3">الرمز غير صحيح</div>}
      <div className="grid grid-cols-3 gap-2 max-w-[260px] mx-auto">
        {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map(d => <button key={d} onClick={() => press(d)} className="h-14 rounded-lg bg-sc-low text-[20px] font-medium num hover:bg-sc">{d}</button>)}
        <button onClick={() => setPin(pin.slice(0, -1))} className="h-14 rounded-lg grid place-items-center hover:bg-sc-low"><Delete size={20} /></button>
        <button onClick={() => press('0')} className="h-14 rounded-lg bg-sc-low text-[20px] font-medium num hover:bg-sc">0</button>
        <button onClick={ok} disabled={!pin} className="h-14 rounded-lg bg-ink text-white text-[14px] disabled:opacity-40">دخول</button>
      </div>
    </div>
  )
}

/* ───────── من يبيع الآن؟ ───────── */

export function WhoPicker({ onDone }: { onDone?: () => void }) {
  useLang()
  const users = useLiveQuery(() => db.users.filter(u => u.active).toArray(), []) || []
  const [pick, setPick] = useState<string | null>(null)
  const pinSet = useOwnerPinSet()
  const u = users.find(x => x.id === pick)
  const asOwner = async (pin?: string) => {
    if (pinSet && !(await ownerLogin(pin || ''))) return false
    setWho((await getSettings()).cashier || 'صاحب المحل', '')
    onDone?.()
    return true
  }
  return (
    <div className="min-h-screen bg-canvas grid place-items-center p-5">
      <div className="card w-full max-w-md p-6">
        {pick === '__owner' ? <>
          <PinPad title={t('gate.ownerBtn')} sub={t('gate.enterPin')} onSubmit={asOwner} />
          <button className="text-[13px] text-umber mt-4 block mx-auto" onClick={() => setPick(null)}>{t('gate.back')}</button>
        </> : !u ? <>
          <div className="text-center mb-5"><div className="w-14 h-14 rounded-full bg-sc-low grid place-items-center mx-auto mb-2"><UserRound /></div>
            <div className="text-[20px] font-semibold">{t('gate.whoTitle')}</div><div className="text-[13px] text-umber">{t('gate.whoSub')}</div></div>
          <div className="grid grid-cols-2 gap-2">
            {users.map(x => <button key={x.id} onClick={() => setPick(x.id!)} className="h-24 rounded-lg border border-stone-line hover:border-gold flex flex-col items-center justify-center gap-1 p-2">
              <span className="w-9 h-9 rounded-full bg-gold-soft text-gold-deep grid place-items-center font-semibold">{x.name[0]}</span>
              <span className="text-[14px] font-medium truncate max-w-full">{x.name}</span>
              <span className="text-[10px] text-umber">{x.role === 'manager' ? t('role.manager') : t('role.worker')}</span>
            </button>)}
          </div>
          <button onClick={() => (pinSet ? setPick('__owner') : asOwner())} className="w-full mt-3 h-12 rounded-lg bg-ink text-white text-[14px] flex items-center justify-center gap-2"><ShieldCheck size={16} className="text-gold" /> {t('gate.ownerBtn')}</button>
        </> : <>
          <PinPad title={u.name} sub={t('gate.enterPin')} onSubmit={async p => { const ok = await sellerLogin(u, p); if (ok) onDone?.(); return ok }} />
          <button className="text-[13px] text-umber mt-4 block mx-auto" onClick={() => setPick(null)}>{t('gate.back')}</button>
        </>}
      </div>
    </div>
  )
}

/* ───────── صفحات صاحب المحل والصلاحيات ───────── */

export function OwnerOnly({ children }: { children: ReactNode }) {
  useLang()
  const isOwner = useIsOwner()
  const l = useLock()
  if (isOwner) return <>{children}</>
  return (
    <div className="max-w-sm mx-auto card p-6 mt-6">
      <div className="text-center mb-2"><ShieldCheck className="mx-auto text-gold mb-2" /></div>
      {l.sellerDevice
        ? <div className="text-center"><div className="font-semibold">{t('gate.restricted')}</div><div className="text-[13px] text-umber mt-1">{t('gate.askManager')}</div></div>
        : <PinPad title={t('gate.ownerBtn')} sub={t('gate.enterPin')} onSubmit={ownerLogin} />}
    </div>
  )
}

export function PermOnly({ perm, children }: { perm: PermissionKey; children: ReactNode }) {
  useLang()
  const allowed = useHasPerm(perm)
  if (allowed) return <>{children}</>
  return (
    <div className="max-w-sm mx-auto card p-6 mt-6 text-center">
      <Lock className="mx-auto text-gold mb-2" />
      <div className="font-semibold">{t('gate.restricted')}</div>
      <div className="text-[13px] text-umber mt-1">{t('gate.askManager')}</div>
    </div>
  )
}

/* ───────── أول تشغيل ───────── */

export function Welcome({ onDone }: { onDone: () => void }) {
  const [busy, setBusy] = useState(false)
  const demo = async () => { setBusy(true); await seedDemo(true); onDone() }
  const empty = async () => { await db.kv.put({ key: 'seeded', value: true }); onDone() }
  return (
    <div className="min-h-screen bg-ink-side text-white grid place-items-center p-5">
      <div className="w-full max-w-lg text-center">
        <div className="w-16 h-16 rounded-2xl bg-white grid place-items-center mx-auto mb-4 text-ink"><Store /></div>
        <h1 className="text-[28px] font-semibold">مرحباً بك في ModePro</h1>
        <p className="text-white/60 mt-1">نقطة بيع ومخزون بالمقاسات والألوان لمحلات الملابس والأحذية. يعمل دون إنترنت.</p>
        <div className="grid sm:grid-cols-2 gap-3 mt-8 text-start">
          <button disabled={busy} onClick={empty} className="rounded-xl bg-white text-ink p-5 hover:shadow-lift">
            <Store className="text-gold mb-2" /><div className="font-semibold">ابدأ بمحلي</div><div className="text-[13px] text-umber mt-1">تطبيق فارغ، تضيف سلعك ومقاساتها.</div></button>
          <button disabled={busy} onClick={demo} className="rounded-xl bg-white/10 p-5 hover:bg-white/15">
            <Sparkles className="text-gold mb-2" /><div className="font-semibold">جرّب ببيانات تجريبية</div><div className="text-[13px] text-white/60 mt-1">8 قطع وزبائن ومبيعات أسبوع. تُمسح لاحقاً من الإعدادات.</div></button>
        </div>
        <p className="text-white/40 text-[12px] mt-6">لربط هذا الهاتف بالحاسوب الرئيسي اختر «ابدأ بمحلي» ثم الإعدادات ← الربط بالحاسوب.</p>
      </div>
    </div>
  )
}