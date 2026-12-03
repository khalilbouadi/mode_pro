import { useEffect, useRef, useState } from 'react'
import { BrowserMultiFormatReader, type IScannerControls } from '@zxing/browser'
import { Modal } from './ui'

/** مسح الباركود أو رمز QR بكاميرا الهاتف */
export default function Scanner({ open, onClose, onResult, title = 'امسح الباركود' }: { open: boolean; onClose: () => void; onResult: (text: string) => void; title?: string }) {
  const video = useRef<HTMLVideoElement>(null)
  const [err, setErr] = useState('')
  useEffect(() => {
    if (!open) return
    let controls: IScannerControls | null = null
    let done = false
    setErr('')
    const reader = new BrowserMultiFormatReader()
    reader.decodeFromConstraints({ video: { facingMode: 'environment' } }, video.current!, (res) => {
      if (res && !done) {
        done = true
        try { navigator.vibrate?.(60) } catch { /* */ }
        controls?.stop()
        onResult(res.getText())
      }
    }).then(c => { controls = c; if (done) c.stop() }).catch(() => setErr('تعذّر فتح الكاميرا. اسمح للتطبيق باستعمال الكاميرا من إعدادات الهاتف.'))
    return () => { done = true; controls?.stop() }
  }, [open, onResult])
  return (
    <Modal open={open} onClose={onClose} title={title}>
      {err ? <div className="text-out-fg text-[14px] text-center py-8">{err}</div> : (
        <div className="relative rounded-lg overflow-hidden bg-black aspect-[3/4] sm:aspect-video">
          <video ref={video} className="w-full h-full object-cover" muted playsInline />
          <div className="absolute inset-x-8 top-1/2 -translate-y-1/2 h-1/3 border-2 border-gold rounded-lg shadow-[0_0_0_9999px_rgba(0,0,0,0.35)]" />
        </div>
      )}
    </Modal>
  )
}
