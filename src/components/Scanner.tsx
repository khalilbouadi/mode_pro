import { useEffect, useRef, useState } from 'react'
import { Flashlight, FlashlightOff, CameraOff, ScanBarcode, Camera } from 'lucide-react'
import { Modal } from './ui'
import { isAndroid } from '../lib/native'

/* المسح بالكاميرا — منقول من CommercePro:
 * أندرويد: ماسح Google (ML Kit) الأصلي، الأدق والأسرع، ويُعاد فتحه تلقائياً في المسح المتتابع.
 * الحاسوب والمتصفح: القارئ المدمج في المتصفح (BarcodeDetector) إن وُجد، وإلا مكتبة ZXing. */

/** أنواع الباركود المقروءة: EAN-13/8، UPC المستورد، الكراتين ITF، Code 128/39/93، QR… */
const NATIVE_FORMATS = ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128', 'code_39', 'code_93', 'itf', 'codabar', 'qr_code', 'data_matrix']

type BD = { new (o: { formats: string[] }): { detect: (v: HTMLVideoElement) => Promise<{ rawValue: string }[]> }; getSupportedFormats?: () => Promise<string[]> }

function WebScanner({ onCode, className }: { onCode: (code: string) => void; className?: string }) {
  const video = useRef<HTMLVideoElement>(null)
  const cb = useRef(onCode)
  cb.current = onCode
  const [err, setErr] = useState('')
  const [torch, setTorch] = useState<null | boolean>(null) // null = الفلاش غير متاح
  const track = useRef<MediaStreamTrack | null>(null)
  useEffect(() => {
    let stop: (() => void) | undefined
    let cancelled = false
    let lastCode = '', lastAt = 0
    const emit = (code: string) => {
      const now = Date.now()
      if (!code || (code === lastCode && now - lastAt < 2500)) return
      lastCode = code; lastAt = now
      try { navigator.vibrate?.(60) } catch { /* */ }
      cb.current(code)
    }
    const tune = async (t: MediaStreamTrack | undefined) => {
      if (!t) return
      track.current = t
      const caps = (t.getCapabilities?.() ?? {}) as MediaTrackCapabilities & { focusMode?: string[]; torch?: boolean }
      if (caps.focusMode?.includes('continuous')) { try { await t.applyConstraints({ advanced: [{ focusMode: 'continuous' }] } as unknown as MediaTrackConstraints) } catch { /* */ } }
      if (caps.torch) setTorch(false)
    }
    const constraints: MediaStreamConstraints = { video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false }
    ;(async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error('no camera api')
        // 1) القارئ المدمج (كروم/أندرويد/Electron): يقرأ الباركود الصغير والمائل والضعيف الإضاءة أفضل
        const Det = (window as unknown as { BarcodeDetector?: BD }).BarcodeDetector
        const supported = Det?.getSupportedFormats ? await Det.getSupportedFormats().catch(() => [] as string[]) : []
        const formats = NATIVE_FORMATS.filter(f => supported.includes(f))
        if (Det && formats.includes('ean_13')) {
          const stream = await navigator.mediaDevices.getUserMedia(constraints)
          if (cancelled || !video.current) { stream.getTracks().forEach(t => t.stop()); return }
          video.current.srcObject = stream
          await video.current.play().catch(() => undefined)
          await tune(stream.getVideoTracks()[0])
          const det = new Det({ formats })
          let alive = true, timer = 0
          const loop = async () => {
            if (!alive || !video.current) return
            if (video.current.readyState >= 2) {
              try { const r = await det.detect(video.current); if (r[0]?.rawValue) emit(r[0].rawValue.trim()) } catch { /* */ }
            }
            timer = window.setTimeout(loop, 110)
          }
          loop()
          stop = () => { alive = false; clearTimeout(timer); stream.getTracks().forEach(t => t.stop()) }
          return
        }
        // 2) ZXing (كل المتصفحات)
        const [{ BrowserMultiFormatReader }, { DecodeHintType, BarcodeFormat }] = await Promise.all([import('@zxing/browser'), import('@zxing/library')])
        const hints = new Map()
        hints.set(DecodeHintType.POSSIBLE_FORMATS, [BarcodeFormat.EAN_13, BarcodeFormat.EAN_8, BarcodeFormat.UPC_A, BarcodeFormat.UPC_E, BarcodeFormat.CODE_128,
          BarcodeFormat.CODE_39, BarcodeFormat.CODE_93, BarcodeFormat.ITF, BarcodeFormat.CODABAR, BarcodeFormat.QR_CODE, BarcodeFormat.DATA_MATRIX])
        hints.set(DecodeHintType.TRY_HARDER, true)
        const reader = new BrowserMultiFormatReader(hints, { delayBetweenScanAttempts: 100 })
        if (cancelled || !video.current) return
        const controls = await reader.decodeFromConstraints(constraints, video.current, res => { if (res) emit(res.getText().trim()) })
        const st = video.current.srcObject as MediaStream | null
        await tune(st?.getVideoTracks()[0])
        if (cancelled) controls.stop(); else stop = () => controls.stop()
      } catch (e) {
        console.error(e)
        setErr('تعذّر تشغيل الكاميرا. تأكد أن الحاسوب أو الهاتف فيه كاميرا، وأن التطبيق مسموح له باستعمالها (إعدادات الخصوصية ← الكاميرا).')
      }
    })()
    return () => { cancelled = true; stop?.(); track.current = null }
  }, [])
  async function toggleTorch() {
    const t = track.current
    if (!t || torch === null) return
    try { await t.applyConstraints({ advanced: [{ torch: !torch }] } as unknown as MediaTrackConstraints); setTorch(!torch) } catch { /* */ }
  }
  return (
    <div className={`relative overflow-hidden rounded-xl bg-black ${className ?? ''}`}>
      <video ref={video} className="w-full h-full object-cover" muted playsInline />
      <div className="absolute inset-x-[10%] inset-y-[28%] border-2 border-white/70 rounded-lg pointer-events-none" />
      <div className="absolute bottom-2 inset-x-0 text-center text-[12px] text-white/85 pointer-events-none">قرّب الباركود حتى يملأ الإطار، وأبعده قليلاً إن كان ضبابياً</div>
      {torch !== null && (
        <button type="button" onClick={toggleTorch} aria-label="الفلاش" className={`absolute top-2 end-2 w-10 h-10 rounded-full grid place-items-center ${torch ? 'bg-amber-400 text-black' : 'bg-black/50 text-white'}`}>
          {torch ? <Flashlight size={18} /> : <FlashlightOff size={18} />}
        </button>
      )}
      {err && <div className="absolute inset-0 grid place-items-center text-white text-[14px] p-5 text-center bg-black/75"><div><CameraOff size={34} className="mx-auto mb-2" />{err}</div></div>}
    </div>
  )
}

/** الكاميرا: ماسح Google على أندرويد (مسح متتابع)، والكاميرا داخل التطبيق في غيره أو إن لم يتوفّر */
export function CameraScanner({ onCode, className }: { onCode: (code: string) => void; className?: string }) {
  const cb = useRef(onCode)
  cb.current = onCode
  const [mode, setMode] = useState<'google' | 'web'>(isAndroid() ? 'google' : 'web')
  const [msg, setMsg] = useState('يُفتح ماسح الباركود…')
  const [stopped, setStopped] = useState(false)
  const [run, setRun] = useState(0)
  useEffect(() => {
    if (mode !== 'google') return
    let alive = true
    ;(async () => {
      try {
        const { BarcodeScanner, BarcodeFormat } = await import('@capacitor-mlkit/barcode-scanning')
        const { available } = await BarcodeScanner.isGoogleBarcodeScannerModuleAvailable()
        if (!available) {
          setMsg('تنزيل ماسح Google لأول مرة… (يحتاج الإنترنت، مرة واحدة فقط)')
          await new Promise<void>((resolve, reject) => {
            let h: { remove: () => void } | undefined
            const t = window.setTimeout(() => { h?.remove(); reject(new Error('timeout')) }, 90000)
            BarcodeScanner.addListener('googleBarcodeScannerModuleInstallProgress', e => {
              if (e.progress != null) setMsg(`تنزيل ماسح Google… ${e.progress}%`)
              if (e.state === 4) { clearTimeout(t); h?.remove(); resolve() }
              if (e.state === 3 || e.state === 5) { clearTimeout(t); h?.remove(); reject(new Error('install failed')) }
            }).then(x => { h = x })
            BarcodeScanner.installGoogleBarcodeScannerModule().catch(reject)
          })
        }
        const formats = [BarcodeFormat.Ean13, BarcodeFormat.Ean8, BarcodeFormat.UpcA, BarcodeFormat.UpcE, BarcodeFormat.Code128, BarcodeFormat.Code39,
          BarcodeFormat.Code93, BarcodeFormat.Itf, BarcodeFormat.Codabar, BarcodeFormat.QrCode, BarcodeFormat.DataMatrix]
        while (alive) {
          setMsg('وجّه الكاميرا إلى الباركود')
          const { barcodes } = await BarcodeScanner.scan({ formats, autoZoom: true })
          const code = barcodes[0]?.rawValue?.trim()
          if (!alive) break
          if (!code) { setStopped(true); break }
          try { navigator.vibrate?.(60) } catch { /* */ }
          cb.current(code)
          await new Promise(r => setTimeout(r, 700))
        }
      } catch (e) {
        if (!alive) return
        const m = String((e as Error)?.message ?? e).toLowerCase()
        if (m.includes('cancel')) setStopped(true)
        else { console.error(e); setMode('web') }
      }
    })()
    return () => { alive = false }
  }, [mode, run])
  if (mode === 'web') return <WebScanner onCode={onCode} className={className} />
  return (
    <div className={`rounded-xl bg-sc-low border border-stone-line p-5 text-center grid place-items-center gap-3 ${className ?? ''}`}>
      <ScanBarcode size={42} className="text-ink" />
      <div className="text-[14px] text-muted">{stopped ? 'أُغلق الماسح' : msg}</div>
      {stopped && (
        <div className="flex flex-wrap gap-2 justify-center">
          <button type="button" onClick={() => { setStopped(false); setRun(x => x + 1) }} className="btn-dark h-10"><ScanBarcode size={16} /> مسح مرة أخرى</button>
          <button type="button" onClick={() => setMode('web')} className="btn-line h-10"><Camera size={16} /> الكاميرا داخل التطبيق</button>
        </div>
      )}
    </div>
  )
}

/**
 * نافذة المسح بالكاميرا. continuous: تبقى مفتوحة بعد كل قراءة (الكاشير)، وإلا تُغلق بعد أول رمز.
 */
export default function Scanner({ open, onClose, onResult, title = 'مسح الباركود بالكاميرا', continuous = false, hint }: {
  open: boolean; onClose: () => void; onResult: (text: string) => void; title?: string; continuous?: boolean; hint?: string
}) {
  return (
    <Modal open={open} onClose={onClose} title={title} footer={<button className="btn-line w-full" onClick={onClose}>إغلاق</button>}>
      {open && <CameraScanner className="h-72 sm:h-80" onCode={c => { onResult(c); if (!continuous) onClose() }} />}
      {hint && <div className="text-[12px] text-umber text-center mt-2">{hint}</div>}
    </Modal>
  )
}
