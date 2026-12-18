import JsBarcode from 'jsbarcode'
import { db, isEan13, getSettings, money, dateOf, timeOf, type Sale, type Variant, type Product } from './db'
import { electron, isAndroid, sharePdf } from './native'
import { METHODS } from './shop'
import { markHtml, stampCanvas } from './trial'

/** الطباعة: ويندوز ← نافذة مخفية (مباشرة إلى الطابعة إن فُعّلت)، أندرويد ← PDF يُشارك، المتصفح ← نافذة الطباعة */
async function printHtml(html: string, name = 'ModePro.pdf', widthMm = 80) {
  html = markHtml(html)
  const n = electron()
  if (n) {
    const silent = !!(await db.kv.get('directPrint'))?.value
    await n.printHtml(html, silent)
    return
  }
  if (isAndroid()) return pdfFromHtml(html, name, widthMm)
  const f = document.createElement('iframe')
  f.style.cssText = 'position:fixed;width:0;height:0;border:0;left:-9999px'
  document.body.appendChild(f)
  const d = f.contentDocument!
  d.open()
  d.write(html)
  d.close()
  setTimeout(() => {
    try { f.contentWindow!.focus(); f.contentWindow!.print() } catch { /* */ }
    setTimeout(() => f.remove(), 2000)
  }, 350)
}

async function pdfFromHtml(html: string, name: string, widthMm: number) {
  const [{ default: html2canvas }, { jsPDF }] = await Promise.all([import('html2canvas'), import('jspdf')])
  const f = document.createElement('iframe')
  const px = Math.round(widthMm * 3.78)
  f.style.cssText = `position:fixed;top:0;left:-10000px;width:${px}px;height:2000px;border:0;background:#fff`
  document.body.appendChild(f)
  const d = f.contentDocument!
  d.open(); d.write(html.replace(/@page[^}]*}/g, '')); d.close()
  await new Promise(r => setTimeout(r, 400))
  const body = d.body
  body.style.margin = '0'; body.style.padding = '3mm'; body.style.width = 'auto'
  const canvas = stampCanvas(await html2canvas(body, { scale: 2, backgroundColor: '#ffffff', width: px, windowWidth: px }))
  f.remove()
  const hMm = (canvas.height / canvas.width) * widthMm
  const pdf = new jsPDF({ unit: 'mm', format: [widthMm, Math.max(hMm, 30)] })
  pdf.addImage(canvas.toDataURL('image/jpeg', 0.92), 'JPEG', 0, 0, widthMm, hMm)
  const b64 = pdf.output('datauristring').split(',')[1]
  await sharePdf(name, b64)
}

export function barcodeSvg(text: string, format: 'CODE128' | 'EAN13' | 'auto' = 'CODE128', height = 36) {
  if (format === 'auto') format = isEan13(text) ? 'EAN13' : 'CODE128'
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  try {
    JsBarcode(svg, text, { format, height, width: 1.6, fontSize: 12, margin: 0, displayValue: true })
  } catch {
    JsBarcode(svg, text, { format: 'CODE128', height, width: 1.6, fontSize: 12, margin: 0 })
  }
  return svg.outerHTML
}

const ORN = `<div style="text-align:center;line-height:1;margin:3px 0"><svg width='9' height='9' viewBox='0 0 24 24' style='vertical-align:middle'><path fill='#000' d='M12 1l2.6 4.7L19.8 4.2l-1.5 5.2L23 12l-4.7 2.6 1.5 5.2-5.2-1.5L12 23l-2.6-4.7-5.2 1.5 1.5-5.2L1 12l4.7-2.6L4.2 4.2l5.2 1.5z'/><circle cx='12' cy='12' r='3.2' fill='#fff'/></svg> <svg width='12' height='12' viewBox='0 0 24 24' style='vertical-align:middle'><path fill='#000' d='M12 1l2.6 4.7L19.8 4.2l-1.5 5.2L23 12l-4.7 2.6 1.5 5.2-5.2-1.5L12 23l-2.6-4.7-5.2 1.5 1.5-5.2L1 12l4.7-2.6L4.2 4.2l5.2 1.5z'/><circle cx='12' cy='12' r='3.2' fill='#fff'/></svg> <svg width='9' height='9' viewBox='0 0 24 24' style='vertical-align:middle'><path fill='#000' d='M12 1l2.6 4.7L19.8 4.2l-1.5 5.2L23 12l-4.7 2.6 1.5 5.2-5.2-1.5L12 23l-2.6-4.7-5.2 1.5 1.5-5.2L1 12l4.7-2.6L4.2 4.2l5.2 1.5z'/><circle cx='12' cy='12' r='3.2' fill='#fff'/></svg></div>`
const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)

const KIND_TITLE: Record<Sale['kind'], string> = { sale: 'تذكرة بيع', return: 'وصل إرجاع', exchange: 'وصل استبدال' }

export async function printReceipt(sale: Sale) {
  const s = await getSettings()
  const rows = sale.lines.map(l => `
    <tr><td colspan="3" class="nm">${esc(l.name)}${l.qty < 0 ? ' <b>(مرتجع)</b>' : ''}</td></tr>
    <tr class="sub"><td>${esc(l.size)}${l.color ? ' · ' + esc(l.color) : ''}</td><td>${l.qty} × ${money(l.price, false)}</td><td class="amt">${money(l.qty * l.price, false)}</td></tr>`).join('')
  const tvaPart = s.tva > 0 ? Math.round((sale.total - sale.total / (1 + s.tva / 100)) * 100) / 100 : 0
  const html = `<!doctype html><html dir="rtl" lang="ar"><head><meta charset="utf-8"><style>
    @page { size: 80mm auto; margin: 0 }
    body { width: 72mm; margin: 3mm auto; font-family: Amiri, Tahoma, Arial, sans-serif; font-size: 12px; color: #000 }
    .c { text-align: center } h1 { font-size: 17px; margin: 0; letter-spacing: .5px } .tag { font-size: 11px; margin: 2px 0 }
    .box { border: 1px dashed #000; padding: 4px; margin: 6px 0; text-align: center; font-weight: 700 }
    table { width: 100%; border-collapse: collapse } td { padding: 1px 0; vertical-align: top }
    .nm { font-weight: 600; padding-top: 4px } .sub td { font-size: 11px } .amt { text-align: left; white-space: nowrap }
    hr { border: 0; border-top: 1px dashed #000; margin: 6px 0 } .tot td { font-size: 15px; font-weight: 700 }
    .meta td:last-child { text-align: left } svg { max-width: 100% }
  </style></head><body>
    <div class="c">${s.logo ? `<img src="${s.logo}" style="max-width:45%;max-height:60px;object-fit:contain;filter:grayscale(1);mix-blend-mode:multiply;margin-bottom:2px">` : ''}<h1>${esc(s.shopName)}</h1>${ORN}<div class="tag">${esc(s.shopTag)}</div>
    ${s.address ? `<div class="tag">${esc(s.address)}</div>` : ''}${s.phone ? `<div class="tag">الهاتف: ${esc(s.phone)}</div>` : ''}
    ${s.rc || s.nif ? `<div class="tag">${s.rc ? 'RC: ' + esc(s.rc) : ''} ${s.nif ? 'NIF: ' + esc(s.nif) : ''}</div>` : ''}</div>
    <div class="box">${KIND_TITLE[sale.kind]} رقم ${esc(sale.no)}${sale.status === 'void' ? ' — ملغى' : ''}</div>
    <table class="meta">
      <tr><td>التاريخ</td><td>${dateOf(sale.at)} ${timeOf(sale.at)}</td></tr>
      ${sale.refNo ? `<tr><td>الفاتورة الأصلية</td><td>${esc(sale.refNo)}</td></tr>` : ''}
      ${sale.customerName ? `<tr><td>الزبون</td><td>${esc(sale.customerName)}</td></tr>` : ''}
      ${sale.cashier ? `<tr><td>البائع</td><td>${esc(sale.cashier)}</td></tr>` : ''}
    </table><hr><table>${rows}</table><hr><table>
      <tr><td>المجموع</td><td class="amt">${money(sale.subtotal)}</td></tr>
      ${sale.discount ? `<tr><td>التخفيض</td><td class="amt">-${money(sale.discount)}</td></tr>` : ''}
      <tr class="tot"><td>${sale.total < 0 ? 'المبلغ المُعاد' : 'الصافي'}</td><td class="amt">${money(Math.abs(sale.total))}</td></tr>
      ${tvaPart ? `<tr><td>منها TVA ${s.tva}%</td><td class="amt">${money(tvaPart)}</td></tr>` : ''}
      <tr><td>طريقة الدفع</td><td class="amt">${METHODS[sale.method]}</td></tr>
      ${sale.received && sale.received > sale.total ? `<tr><td>المسلَّم</td><td class="amt">${money(sale.received)}</td></tr><tr><td>الباقي</td><td class="amt">${money(sale.received - sale.total)}</td></tr>` : ''}
      ${sale.credit > 0 ? `<tr><td>المدفوع</td><td class="amt">${money(sale.paid)}</td></tr><tr><td><b>الباقي ديناً</b></td><td class="amt"><b>${money(sale.credit)}</b></td></tr>` : ''}
      ${sale.credit < 0 ? `<tr><td>خُصم من الدين</td><td class="amt">${money(-sale.credit)}</td></tr>` : ''}
    </table><hr>
    <div class="c">${barcodeSvg(sale.no)}</div>
    ${ORN}<div class="c" style="font-size:14px;font-weight:700;margin-top:2px">${esc(s.footer)}</div>
  </body></html>`
  await printHtml(html, `ticket-${sale.no}.pdf`)
}

/** ملصقات الباركود: لكل مقاس عدد نسخ */
export async function printLabels(items: { product: Product; variant: Variant; copies: number }[]) {
  const labels = items.flatMap(it => Array.from({ length: it.copies }, () => `
    <div class="lb"><div class="n">${esc(it.product.name)}</div>
    <div class="m">${esc(it.variant.size)}${it.variant.color ? ' · ' + esc(it.variant.color) : ''}</div>
    ${barcodeSvg(it.variant.barcode, 'auto', 30)}
    <div class="p">${money(it.product.price)}</div></div>`)).join('')
  printHtml(`<!doctype html><html dir="rtl"><head><meta charset="utf-8"><style>
    @page { size: 50mm 30mm; margin: 0 } body { margin: 0; font-family: Amiri, Tahoma, sans-serif }
    .lb { width: 50mm; height: 30mm; box-sizing: border-box; padding: 1.5mm 2mm; text-align: center; page-break-after: always; overflow: hidden }
    .n { font-size: 9px; font-weight: 700; white-space: nowrap; overflow: hidden; text-overflow: ellipsis }
    .m { font-size: 9px } .p { font-size: 12px; font-weight: 700 } svg { height: 13mm; max-width: 100% }
  </style></head><body>${labels}</body></html>`, 'labels.pdf', 50)
}

/** تقرير Z (إغلاق الصندوق) */
export async function printClosing(z: import('./db').Closing) {
  const s = await getSettings()
  const row = (l: string, v: number, b = false) => `<tr${b ? ' class="tot"' : ''}><td>${l}</td><td class="amt">${money(v)}</td></tr>`
  printHtml(`<!doctype html><html dir="rtl" lang="ar"><head><meta charset="utf-8"><style>
    @page { size: 80mm auto; margin: 0 } body { width: 72mm; margin: 3mm auto; font-family: Amiri, Tahoma, sans-serif; font-size: 12px }
    h1 { font-size: 16px; text-align: center; margin: 0 } .c { text-align: center } table { width: 100%; border-collapse: collapse } td { padding: 2px 0 }
    .amt { text-align: left; white-space: nowrap } hr { border: 0; border-top: 1px dashed #000; margin: 6px 0 } .tot td { font-weight: 700; font-size: 14px }
  </style></head><body>
    <h1>${esc(s.shopName)}</h1><div class="c">تقرير إغلاق الصندوق ${esc(z.no)}</div>
    <div class="c">${z.from ? dateOf(z.from) + ' ' + timeOf(z.from) : 'البداية'} ← ${dateOf(z.at)} ${timeOf(z.at)}</div>
    ${z.by ? `<div class="c">البائع: ${esc(z.by)}</div>` : ''}<hr><table>
    ${row('صافي المبيعات', z.sales, true)}
    <tr><td>عدد التذاكر / القطع</td><td class="amt">${z.tickets} / ${z.pieces}</td></tr>
    ${row('نقداً', z.cashSales)}${row('بطاقة', z.cardSales)}${row('بريدي موب', z.mobSales)}${row('كريدي جديد', z.creditSales)}
    </table><hr><table>
    ${row('رصيد البداية', z.opening)}${row('+ مبيعات نقداً', z.cashSales)}${row('+ دفعات الزبائن', z.custPays)}${row('+ إدخال نقود', z.cashIn)}
    ${row('− مبالغ مُعادة', z.refunds)}${row('− مصاريف', z.expenses)}${row('− دفعات المورّدين', z.supPays)}${row('− إخراج نقود', z.cashOut)}
    </table><hr><table>${row('المتوقع في الصندوق', z.expected, true)}${row('المعدود فعلاً', z.counted, true)}${row(z.diff >= 0 ? 'زيادة' : 'نقص', Math.abs(z.diff), true)}</table>
    ${z.note ? `<hr><div>${esc(z.note)}</div>` : ''}<hr><div class="c">${dateOf(Date.now())} ${timeOf(Date.now())}</div>
  </body></html>`, `Z-${z.no}.pdf`)
}
