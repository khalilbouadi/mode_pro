import { ed25519 } from '@noble/curves/ed25519.js'

const PUB = 'e4ddf4193fef62471058dd9cc8e5f20f51c5773e0d158ddbb4d5cd7480a992e9'
const PREFIX = 'MP1'
const $ = (id: string) => document.getElementById(id) as HTMLInputElement
const toHex = (b: Uint8Array) => Array.from(b, x => x.toString(16).padStart(2, '0')).join('')
const fromHex = (h: string) => Uint8Array.from(h.match(/../g)!.map(x => parseInt(x, 16)))
const b64url = (b: Uint8Array) => btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')

/** يقبل المفتاح الخاص: hex (32 أو 64 بايت)، base64، أو PEM (PKCS8) */
function parseKey(raw: string): Uint8Array {
  let s = raw.trim()
  if (/^[0-9a-f]+$/i.test(s) && (s.length === 64 || s.length === 128)) return fromHex(s).slice(0, 32)
  s = s.replace(/-----[^-]+-----/g, '').replace(/\s+/g, '')
  const bin = Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0))
  if (bin.length === 32 || bin.length === 64) return bin.slice(0, 32)
  if (bin.length >= 48) return bin.slice(bin.length - 32) // PKCS8 DER
  throw new Error('صيغة المفتاح غير معروفة')
}

function keyStatus() {
  const box = document.getElementById('keystat')!
  try {
    const k = parseKey($('key').value)
    const pub = toHex(ed25519.getPublicKey(k))
    if (pub === PUB) { box.textContent = '✔ المفتاح الخاص يطابق المفتاح العام داخل التطبيق'; box.className = 'ok'; localStorage.setItem('mp_gen_key', $('key').value.trim()); return k }
    box.textContent = '✘ هذا المفتاح لا يطابق المفتاح العام للتطبيق (' + pub.slice(0, 12) + '…)'; box.className = 'err'
  } catch { box.textContent = $('key').value ? '✘ مفتاح غير صالح' : 'الصق المفتاح الخاص (يُحفظ في هذا المتصفح فقط)'; box.className = $('key').value ? 'err' : '' }
  return null
}

function issue() {
  const k = keyStatus()
  if (!k) return alert('المفتاح الخاص غير صالح')
  const name = $('name').value.trim()
  const devs = [$('d1').value, $('d2').value].map(x => x.trim().toUpperCase()).filter(Boolean)
  if (!name || !devs.length) return alert('الاسم ورقم جهاز واحد على الأقل')
  for (const d of devs) if (!/^[AWB]-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(d)) return alert('رقم الجهاز غير صحيح: ' + d)
  const payload = { n: name, d: devs, e: $('exp').value, i: new Date().toISOString().slice(0, 10) }
  const data = b64url(new TextEncoder().encode(JSON.stringify(payload)))
  const sig = ed25519.sign(new TextEncoder().encode(`${PREFIX}.${data}`), k)
  const code = `${PREFIX}.${data}.${b64url(sig)}`
  $('out').value = code
  const msg = `السلام عليكم ${name}،\nرمز تفعيل ModePro (صالح حتى ${payload.e}):\n\n${code}\n\nالتطبيق ← الإعدادات ← الترخيص ← الصق الرمز ← تفعيل.`
  $('msg').value = msg
  const phone = $('phone').value.replace(/\D/g, '').replace(/^0/, '213')
  ;(document.getElementById('wa') as HTMLAnchorElement).href = `https://wa.me/${phone}?text=${encodeURIComponent(msg)}`
  const log = JSON.parse(localStorage.getItem('mp_gen_log') || '[]')
  log.unshift({ ...payload, phone: $('phone').value, at: new Date().toLocaleString('fr-FR') })
  localStorage.setItem('mp_gen_log', JSON.stringify(log.slice(0, 500)))
  renderLog()
}

function renderLog() {
  const log = JSON.parse(localStorage.getItem('mp_gen_log') || '[]') as { n: string; d: string[]; e: string; at: string; phone?: string }[]
  document.getElementById('log')!.innerHTML = log.map(l => `<tr><td>${l.at}</td><td>${l.n.replace(/</g, '&lt;')}</td><td>${l.d.join('<br>')}</td><td>${l.e}</td><td>${(l.phone || '').replace(/</g, '&lt;')}</td></tr>`).join('') || '<tr><td colspan="5">لا تراخيص بعد</td></tr>'
}

const d = new Date(); d.setFullYear(d.getFullYear() + 1)
$('exp').value = d.toISOString().slice(0, 10)
$('key').value = localStorage.getItem('mp_gen_key') || ''
$('key').addEventListener('input', keyStatus)
document.getElementById('go')!.addEventListener('click', issue)
document.getElementById('copy')!.addEventListener('click', () => navigator.clipboard.writeText($('out').value))
document.getElementById('copym')!.addEventListener('click', () => navigator.clipboard.writeText($('msg').value))
keyStatus(); renderLog()
