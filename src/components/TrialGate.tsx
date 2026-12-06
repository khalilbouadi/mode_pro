import type { ReactNode } from 'react'
import { FULL_DAYS, useLimited, useTrialMode } from '../lib/trial'

const goLicense = () => { location.hash = '#/license' }

/** يقفل الميزة في الوضع المحدود من التجربة (بعد الأيام الكاملة) */
export function TrialGate({ title, children, onLicense = goLicense, when = true }: { title?: string; children: ReactNode; onLicense?: () => void; when?: boolean }) {
  const limited = useLimited()
  if (!limited || !when) return <>{children}</>
  return (
    <div dir="rtl" className="max-w-md mx-auto my-10 px-4">
      <div className="rounded-2xl border border-amber-200 bg-white p-6 text-center shadow-sm">
        <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-full bg-amber-50 text-amber-600">
          <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="4" y="11" width="16" height="10" rx="2" /><path d="M8 11V7a4 4 0 0 1 8 0v4" /></svg>
        </div>
        {title && <div className="text-lg font-bold text-slate-800">{title}</div>}
        <p className="mt-2 text-[15px] leading-7 text-slate-600">
          هذه الميزة متاحة في النسخة المفعّلة. انتهت الأيام {FULL_DAYS} الكاملة من التجربة، ويبقى التطبيق يعمل بوضع محدود حتى نهاية الفترة التجريبية.
        </p>
        <button onClick={onLicense} className="mt-4 rounded-xl bg-amber-600 px-5 py-2.5 font-bold text-white active:scale-95">تفعيل الترخيص</button>
      </div>
    </div>
  )
}

/** شريط يظهر في الوضع المحدود فقط */
export function TrialBanner({ onLicense = goLicense }: { onLicense?: () => void }) {
  const { limited, left: daysLeft } = useTrialMode()
  if (!limited) return null
  return (
    <button dir="rtl" onClick={onLicense} className="block w-full bg-amber-50 border-b border-amber-200 px-3 py-1.5 text-center text-[13px] leading-6 text-amber-800 print:hidden">
      <b>نسخة تجريبية محدودة</b>
      {daysLeft > 0 && <> • بقي {daysLeft} يوماً قبل القفل</>}
      {' '}• الوثائق تحمل علامة «نسخة تجريبية» — <u>فعّل الترخيص</u>
    </button>
  )
}
