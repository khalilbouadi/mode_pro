import { useEffect, useMemo, useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import {
  Plus, Search, Pencil, Tag, Boxes, Wallet, TriangleAlert, Shirt, Minus, Camera, X, Archive, History, Printer,
} from 'lucide-react'
import { db, money, num, nextBarcode, nextSku, SIZE_PRESETS, COLOR_PRESETS, DEFAULT_CATEGORIES, dateOf, timeOf, type Product, type Color, type Variant, type Move } from '../lib/db'
import { useCatalog, productStock, levelOf, saveProduct, setVariantQty, addStock, barcodeTaken, type Catalog, findByCode } from '../lib/shop'
import Scanner from '../components/Scanner'
import { ScanBarcode } from 'lucide-react'
import { useScanner, normCode } from '../lib/scanner'
import { beep } from '../lib/sound'
import { printLabels, barcodeSvg } from '../lib/print'
import { Modal, ProductImage, StockPill, Stat, toast, resizeImage, Empty, ask } from '../components/ui'
import { SuggestInput, rank, score } from '../components/Suggest'
import { useIsOwner } from '../lib/lock'

type Filter = 'all' | 'ok' | 'low' | 'out'

/* ───────── خلية المقاس ───────── */

function Cell({ v, q, min, onClick }: { v: Variant; q: number; min: number; onClick: () => void }) {
  const lv = levelOf(q, min)
  const cls = lv === 'out' ? 'bg-out-bg text-out-fg' : lv === 'low' ? 'bg-low-bg text-low-fg' : 'bg-white text-ink'
  return (
    <button onClick={onClick} className={`w-[60px] shrink-0 rounded border border-stone-line px-1.5 py-1.5 text-center hover:border-gold hover:shadow-[0_0_0_1.5px_#0284C7] transition ${cls}`}>
      <div className={`text-[14px] font-semibold num ${lv === 'out' ? 'line-through opacity-70' : ''}`}>{v.size}</div>
      <div className="text-[11px] num">{lv === 'out' ? 'نفد' : `${q} ق`}</div>
    </button>
  )
}

/* ───────── تعديل كمية مقاس ───────── */

const REASONS = [
  { key: 'purchase', label: 'استلام سلعة' },
  { key: 'adjust', label: 'جرد / تصحيح' },
  { key: 'damage', label: 'تلف أو ضياع' },
] as const

function QuickAdjust({ c, v, onClose }: { c: Catalog; v: Variant | null; onClose: () => void }) {
  const [delta, setDelta] = useState(0)
  const [reason, setReason] = useState<(typeof REASONS)[number]['key']>('purchase')
  useEffect(() => { setDelta(0); setReason('purchase') }, [v?.id])
  if (!v) return null
  const p = c.prodById.get(v.productId)!
  const cur = c.stock.get(v.id!) || 0
  const next = cur + delta
  const save = async () => {
    if (!delta) return onClose()
    if (reason === 'adjust') await setVariantQty(v.id!, p.id!, next)
    else await addStock(v.id!, p.id!, delta, reason)
    toast(`${p.name} ${v.size}: ${cur} ← ${next}`)
    onClose()
  }
  return (
    <Modal open onClose={onClose} title="تعديل سريع للكمية">
      <div className="flex items-center gap-3 mb-4">
        <ProductImage p={p} className="w-14 h-16 rounded" />
        <div><div className="font-semibold">{p.name}</div><div className="text-[13px] text-umber">مقاس <b className="num text-ink">{v.size}</b>{v.color && ` · ${v.color}`} · <span className="num">{v.barcode}</span></div></div>
      </div>
      <div className="flex items-center justify-center gap-4 my-6">
        <button className="w-14 h-14 rounded-full bg-sc-low grid place-items-center hover:bg-sc" onClick={() => setDelta(d => (cur + d > 0 ? d - 1 : d))}><Minus /></button>
        <div className="text-center w-32">
          <div className="text-[44px] font-semibold num leading-none">{next}</div>
          <div className={`text-[13px] mt-1 num ${delta > 0 ? 'text-ok-fg' : delta < 0 ? 'text-out-fg' : 'text-umber'}`}>{delta ? `${delta > 0 ? '+' : ''}${delta} (كان ${cur})` : 'الكمية الحالية'}</div>
        </div>
        <button className="w-14 h-14 rounded-full bg-ink text-white grid place-items-center" onClick={() => setDelta(d => d + 1)}><Plus /></button>
      </div>
      <div className="grid grid-cols-3 gap-2 mb-3">
        {REASONS.map(r => <button key={r.key} onClick={() => setReason(r.key)} className={`h-11 rounded text-[13px] border ${reason === r.key ? 'bg-ink text-white border-ink' : 'border-stone-line'}`}>{r.label}</button>)}
      </div>
      <div className="flex gap-2"><button className="btn-dark flex-1" onClick={save}>حفظ</button><button className="btn-line" onClick={onClose}>إلغاء</button></div>
    </Modal>
  )
}

/* ───────── محرّر المنتج ───────── */

export function Editor({ c, product, onClose, initialBarcode, onSaved }: { c: Catalog; product: Product | 'new'; onClose: () => void; initialBarcode?: string; onSaved?: (pid: string, isNew: boolean) => void }) {
  const isNew = product === 'new'
  const p0 = isNew ? null : product
  const [f, setF] = useState({
    name: p0?.name || '', category: p0?.category || '', material: p0?.material || '',
    price: p0 ? String(p0.price) : '', cost: p0 ? String(p0.cost) : '', minStock: String(p0?.minStock ?? 1), image: p0?.image,
  })
  const [sizes, setSizes] = useState<string[]>(p0?.sizes || (initialBarcode ? ['موحّد'] : []))
  const [colors, setColors] = useState<Color[]>(p0?.colors || [])
  // الكمية لكل (مقاس|لون): للقطعة الموجودة تبدأ بالمخزون الحالي
  const [qty, setQty] = useState<Record<string, string>>(() => {
    const o: Record<string, string> = {}
    if (p0) for (const v of c.byProduct.get(p0.id!) || []) o[`${v.size}|${v.color}`] = String(Math.max(0, c.stock.get(v.id!) || 0))
    return o
  })
  const [presets, setPresets] = useState(false)
  // الباركود لكل (مقاس|لون): للقطعة الموجودة يبدأ بباركودها، وللجديدة بالباركود الممسوح
  const [bc, setBc] = useState<Record<string, string>>(() => {
    const o: Record<string, string> = {}
    if (p0) for (const v of c.byProduct.get(p0.id!) || []) o[`${v.size}|${v.color}`] = v.barcode
    else if (initialBarcode) o['موحّد|'] = initialBarcode
    return o
  })
  const [alts, setAlts] = useState<Record<string, string>>(() => {
    const o: Record<string, string> = {}
    if (p0) for (const v of c.byProduct.get(p0.id!) || []) if (v.alt?.length) o[`${v.size}|${v.color}`] = v.alt.join(', ')
    return o
  })
  const [altOpen, setAltOpen] = useState<Record<string, boolean>>({})
  const [sku, setSku] = useState(p0?.sku || '')
  const keyRows = sizes.flatMap(s => (colors.length ? colors.map(x => x.name) : ['']).map(cn => ({ s, cn, k: `${s}|${cn}` })))
  const keys = keyRows.map(r => r.k)
  const ensureSku = async () => { if (sku) return sku; const n = await nextSku(); setSku(n); return n }
  const ascii = (t: string, i: number) => (/^[A-Za-z0-9.]+$/.test(t) ? t : String(i + 1))
  const skuCode = (base: string, k: string) => {
    const [s, cn] = k.split('|')
    const si = sizes.indexOf(s), ci = colorNames.indexOf(cn)
    return `${base.replace(/[^A-Za-z0-9]/g, '')}-${ascii(s, si)}${cn ? '-' + (ci + 1) : ''}`
  }
  const genEan = async (k: string) => { const code = await nextBarcode(); setBc(b => ({ ...b, [k]: code })) }
  const genSku = async (k: string) => { const base = await ensureSku(); setBc(b => ({ ...b, [k]: skuCode(base, k) })) }
  const genAllEan = async () => { const out: Record<string, string> = {}; for (const k of keys) if (!bc[k]) out[k] = await nextBarcode(); setBc(b => ({ ...b, ...out })) }
  const genAllSku = async () => { const base = await ensureSku(); setBc(b => ({ ...b, ...Object.fromEntries(keys.filter(k => !b[k]).map(k => [k, skuCode(base, k)])) })) }
  const [scanKey, setScanKey] = useState<string | null>(null)
  // الباركود الممسوح يبقى مع أول مقاس حتى بعد تغيير المقاسات
  useEffect(() => {
    if (!initialBarcode) return
    const keys = sizes.flatMap(s => (colors.length ? colors.map(x => x.name) : ['']).map(cn => `${s}|${cn}`))
    if (!keys.length || keys.some(k => bc[k] === initialBarcode)) return
    setBc(b => {
      const n: Record<string, string> = {}
      for (const [k, v] of Object.entries(b)) if (v !== initialBarcode) n[k] = v
      n[keys[0]] = initialBarcode
      return n
    })
  }, [sizes, colors, initialBarcode])
  const stockOf = (size: string) => (p0 ? (c.byProduct.get(p0.id!) || []).filter(v => v.size === size).reduce((a, v) => a + Math.max(0, c.stock.get(v.id!) || 0), 0) : 0)
  const applyPreset = (list: string[]) => {
    // المقاسات التي فيها مخزون تبقى، حتى لا تختفي سلع موجودة
    const keep = sizes.filter(s => !list.includes(s) && stockOf(s) > 0)
    setSizes([...list, ...keep])
    setPresets(false)
    if (keep.length) toast(`أُبقيت المقاسات التي فيها مخزون: ${keep.join('، ')}`)
  }
  const removeSize = (s: string) => {
    if (stockOf(s) > 0) return toast(`المقاس ${s} فيه ${stockOf(s)} قطعة؛ اجعل كميته 0 أولاً`, 'err')
    setSizes(sizes.filter(x => x !== s))
  }
  const [newSize, setNewSize] = useState('')
  const [custom, setCustom] = useState({ name: '', hex: '#7a6a58' })
  const cats = useMemo(() => [...new Set([...DEFAULT_CATEGORIES, ...c.products.map(p => p.category)])], [c])
  const colorNames = colors.length ? colors.map(x => x.name) : ['']

  const toggleColor = (col: Color) => setColors(cs => (cs.some(x => x.name === col.name) ? cs.filter(x => x.name !== col.name) : [...cs, col]))
  const addSize = () => { const s = newSize.trim(); if (s && !sizes.includes(s)) setSizes([...sizes, s]); setNewSize('') }
  const pickFile = async (file?: File) => { if (file) setF({ ...f, image: await resizeImage(file) }) }

  const save = async () => {
    if (!f.name.trim()) return toast('اكتب اسم القطعة', 'err')
    // الباركود: لا تكرار داخل القطعة ولا مع قطعة أخرى
    const keys = sizes.flatMap(s => colorNames.map(cn => `${s}|${cn}`))
    const used = new Map<string, string>()
    for (const k of keys) {
      const code = bc[k]?.trim()
      if (!code) continue
      if (used.has(code)) return toast(`الباركود ${code} مكرر في المقاسين ${used.get(code)} و${k.replace('|', ' ')}`, 'err')
      used.set(code, k.replace('|', ' '))
      const mine = p0 && (c.byProduct.get(p0.id!) || []).find(v => `${v.size}|${v.color}` === k)
      const other = await barcodeTaken(code, mine?.id)
      if (other) return toast(`الباركود ${code} مستعمل لـ «${other}»`, 'err')
    }
    if (!sizes.length) return toast('أضف مقاساً واحداً على الأقل', 'err')
    if (!(Number(f.price) > 0)) return toast('سعر البيع مطلوب', 'err')
    for (const k of keys) for (const code of (alts[k] || '').split(/[,،\s]+/).map(x => x.trim()).filter(Boolean)) {
      if (used.has(code)) return toast(`الباركود ${code} مكرر`, 'err')
      used.set(code, k)
      const mine = p0 && (c.byProduct.get(p0.id!) || []).find(v => `${v.size}|${v.color}` === k)
      const other = await barcodeTaken(code, mine?.id)
      if (other) return toast(`الباركود ${code} مستعمل لـ «${other}»`, 'err')
    }
    const ref = sku.trim()
    if (!isNew && !ref) return toast('اكتب مرجع القطعة', 'err')
    if (ref) {
      const dup = c.products.find(x => x.id !== p0?.id && (x.sku || '').toLowerCase() === ref.toLowerCase())
      if (dup) return toast(`المرجع ${ref} مستعمل لـ «${dup.name}»`, 'err')
    }
    const pid = await saveProduct({
      id: p0?.id, name: f.name.trim(), category: f.category.trim() || 'أخرى', material: f.material.trim(),
      price: Number(f.price), cost: Number(f.cost) || 0, minStock: Number(f.minStock) || 0, image: f.image,
      sizes, colors,
      barcodes: Object.fromEntries(Object.entries(bc).filter(([, v]) => v.trim())),
      alts: Object.fromEntries(keys.map(k => [k, (alts[k] || '').split(/[,،\s]+/).map(x => x.trim()).filter(Boolean)])),
      sku: ref || undefined,
      qty: Object.fromEntries(Object.entries(qty).filter(([, v]) => v !== '').map(([k, v]) => [k, Number(v) || 0])),
    })
    toast(isNew ? 'أُضيفت القطعة بمقاساتها' : 'حُفظت التعديلات')
    onClose()
    onSaved?.(pid, isNew)
  }
  const archive = async () => {
    if (!p0 || !(await ask(`أرشفة «${p0.name}»؟ تختفي من البيع والمخزون وتبقى في الفواتير القديمة.`))) return
    await db.products.update(p0.id!, { archived: true })
    toast('أُرشفت القطعة'); onClose()
  }
  const margin = Number(f.price) && Number(f.cost) ? Math.round(((Number(f.price) - Number(f.cost)) / Number(f.price)) * 100) : null

  return (
    <Modal open onClose={onClose} wide title={isNew ? 'إضافة قطعة جديدة بمقاساتها' : 'تعديل القطعة'}
      footer={<>{!isNew && <button className="btn-line me-auto text-out-fg" onClick={archive}><Archive size={16} /> أرشفة</button>}
        <button className="btn-line" onClick={onClose}>إلغاء</button><button className="btn-dark min-w-32" onClick={save}>حفظ</button></>}>
      <div className="grid md:grid-cols-[180px_1fr] gap-5">
        <label className="relative block w-full aspect-square md:w-[180px] rounded-lg overflow-hidden border border-dashed border-stone-mid cursor-pointer bg-stone-photo group">
          {f.image ? <img src={f.image} className="w-full h-full object-cover" /> : <div className="w-full h-full grid place-items-center text-umber text-center text-[12px]"><div><Camera className="mx-auto mb-1" strokeWidth={1.4} />صورة القطعة<br />(اختياري)</div></div>}
          <input type="file" accept="image/*" className="hidden" onChange={e => pickFile(e.target.files?.[0])} />
          {f.image && <button type="button" onClick={e => { e.preventDefault(); setF({ ...f, image: undefined }) }} className="absolute top-2 end-2 w-7 h-7 rounded-full bg-white/90 grid place-items-center"><X size={14} /></button>}
        </label>
        <div className="grid grid-cols-2 gap-3 content-start">
          <div className="col-span-2"><label className="label">اسم القطعة</label><input className="field" value={f.name} onChange={e => setF({ ...f, name: e.target.value })} placeholder="مثال: حذاء كعب جلد إيطالي" /></div>
          <div><label className="label">المرجع (Référence)</label><input className="field num" dir="ltr" value={sku} onChange={e => setSku(e.target.value.replace(/\s+/g, ' ').trimStart())} placeholder={isNew ? 'يُولَّد تلقائياً إن تُرك فارغاً' : ''} /></div>
          <div><label className="label">الصنف</label><input className="field" list="cats" value={f.category} onChange={e => setF({ ...f, category: e.target.value })} /><datalist id="cats">{cats.map(x => <option key={x} value={x} />)}</datalist></div>
          <div><label className="label">الخامة (اختياري)</label><input className="field" value={f.material} onChange={e => setF({ ...f, material: e.target.value })} placeholder="جلد، قطن، حرير…" /></div>
          <div><label className="label">سعر البيع (دج)</label><input className="field num" inputMode="numeric" value={f.price} onChange={e => setF({ ...f, price: e.target.value.replace(/[^\d.]/g, '') })} /></div>
          <div><label className="label">سعر الشراء (دج) {margin !== null && <span className={margin > 0 ? 'text-ok-fg' : 'text-out-fg'}>· هامش {margin}%</span>}</label><input className="field num" inputMode="numeric" value={f.cost} onChange={e => setF({ ...f, cost: e.target.value.replace(/[^\d.]/g, '') })} /></div>
          <div><label className="label">التنبيه عند بقاء (قطعة لكل مقاس)</label><input className="field num" inputMode="numeric" value={f.minStock} onChange={e => setF({ ...f, minStock: e.target.value.replace(/[^\d]/g, '') })} /></div>
        </div>
      </div>

      <div className="mt-6">
        <div className="flex items-center justify-between mb-2"><div className="font-semibold text-ink">المقاسات</div>
          <button type="button" onClick={() => setPresets(!presets)} className={`h-9 rounded px-3 text-[13px] border ${presets ? 'bg-ink text-white border-ink' : 'bg-sc-low border-transparent'}`}>قائمة جاهزة</button></div>
        {presets && (
          <div className="grid sm:grid-cols-2 gap-2 mb-3">
            {SIZE_PRESETS.map(ps => (
              <button type="button" key={ps.key} onClick={() => applyPreset(ps.sizes)} className="text-start rounded-lg border border-stone-line px-3 py-2 hover:border-gold">
                <div className="text-[13px] font-medium">{ps.label}</div>
                <div className="text-[11px] text-umber num">{ps.sizes.join(' · ')}</div>
              </button>
            ))}
          </div>
        )}
        <div className="flex flex-wrap gap-2 items-center">
          {sizes.map(s => <span key={s} className="chip-off ps-3 pe-1.5 py-1 num">{s}<button type="button" onClick={() => removeSize(s)} className="w-5 h-5 rounded-full hover:bg-sc grid place-items-center"><X size={12} /></button></span>)}
          <form onSubmit={e => { e.preventDefault(); addSize() }} className="flex gap-1"><input className="h-9 w-24 rounded bg-sc-low px-2 text-[13px] outline-none focus:bg-white focus:shadow-[0_0_0_1.5px_#0284C7]" placeholder="مقاس آخر" value={newSize} onChange={e => setNewSize(e.target.value)} /><button className="h-9 w-9 rounded bg-sc grid place-items-center"><Plus size={15} /></button></form>
        </div>
      </div>

      <div className="mt-5">
        <div className="font-semibold text-ink mb-2">الألوان <span className="text-[12px] text-umber font-normal">(اتركها فارغة إن كان للقطعة لون واحد)</span></div>
        <div className="flex flex-wrap gap-2">
          {[...COLOR_PRESETS, ...colors.filter(x => !COLOR_PRESETS.some(y => y.name === x.name))].map(col => {
            const on = colors.some(x => x.name === col.name)
            return <button key={col.name} onClick={() => toggleColor(col)} className={`chip ${on ? 'border-ink bg-ink text-white' : 'border-stone-line bg-white'}`}><span className="w-3.5 h-3.5 rounded-full ring-1 ring-black/10" style={{ background: col.hex }} />{col.name}</button>
          })}
          <span className="flex items-center gap-1">
            <input type="color" value={custom.hex} onChange={e => setCustom({ ...custom, hex: e.target.value })} className="w-9 h-9 rounded border-0 bg-transparent" />
            <input className="h-9 w-24 rounded bg-sc-low px-2 text-[13px] outline-none" placeholder="لون آخر" value={custom.name} onChange={e => setCustom({ ...custom, name: e.target.value })} />
            <button className="h-9 w-9 rounded bg-sc grid place-items-center" onClick={() => { if (custom.name.trim()) { toggleColor({ name: custom.name.trim(), hex: custom.hex }); setCustom({ ...custom, name: '' }) } }}><Plus size={15} /></button>
          </span>
        </div>
      </div>

      {sizes.length > 0 && (
        <div className="mt-6">
          <div className="font-semibold text-ink mb-2">{isNew ? 'الكمية الأولية لكل مقاس' : 'الكمية في المخزون لكل مقاس'}</div>
          <div className="overflow-x-auto rounded-lg border border-stone-line">
            <table className="w-full text-[13px]">
              <thead className="bg-sc-low"><tr><th className="p-2 text-start font-medium text-muted">اللون</th>{sizes.map(s => <th key={s} className="p-2 font-medium num">{s}</th>)}</tr></thead>
              <tbody>{colorNames.map(cn => (
                <tr key={cn} className="border-t border-stone-line"><td className="p-2 whitespace-nowrap">{cn || '—'}</td>
                  {sizes.map(s => <td key={s} className="p-1"><input className="w-full min-w-12 h-9 rounded bg-sc-low text-center num outline-none focus:bg-white focus:shadow-[0_0_0_1.5px_#0284C7]" inputMode="numeric" placeholder="0"
                    value={qty[`${s}|${cn}`] ?? ''} onChange={e => setQty({ ...qty, [`${s}|${cn}`]: e.target.value.replace(/[^\d]/g, '') })} /></td>)}</tr>))}</tbody>
            </table>
          </div>
          <div className="text-[12px] text-umber mt-1.5">{isNew ? 'المقاس دون باركود مصنع يأخذ باركوداً داخلياً تلقائياً لطباعة الملصقات.' : 'تغيير رقم هنا يُسجَّل حركة جرد بالفرق. المقاس المحذوف يختفي من البيع ويبقى في الفواتير القديمة.'}</div>
        </div>
      )}

      {sizes.length > 0 && (
        <div className="mt-6">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
            <div className="font-semibold text-ink flex items-center gap-2"><ScanBarcode size={18} /> الباركود</div>
            <div className="flex flex-wrap gap-1.5">
              <button type="button" onClick={genAllEan} className="h-9 rounded-lg px-3 text-[13px] bg-sc-low hover:bg-sc">توليد EAN-13 للكل</button>
              <button type="button" onClick={genAllSku} className="h-9 rounded-lg px-3 text-[13px] bg-sc-low hover:bg-sc">توليد من المرجع للكل</button>
              <button type="button" onClick={() => setBc(b => Object.fromEntries(Object.entries(b).filter(([k]) => !keys.includes(k))))} className="h-9 rounded-lg px-3 text-[13px] text-out-fg hover:bg-out-bg">مسح</button>
            </div>
          </div>
          <div className="text-[12px] text-umber mb-2">لكل مقاس: امسح باركود المصنع بالقارئ أو الكاميرا، أو اكتبه، أو ولّده. الخانة الفارغة تأخذ باركوداً داخلياً EAN-13 تلقائياً عند الحفظ.</div>
          <div className="rounded-lg border border-stone-line divide-y divide-stone-line">
            {keyRows.map(({ s, cn, k }, i) => (
              <div key={k} className="p-2.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="w-20 shrink-0 text-[14px]"><b className="num">{s}</b>{cn && <span className="text-umber text-[12px]"> · {cn}</span>}</span>
                  <input data-bc={i} className="field h-10 num flex-1 min-w-[150px]" dir="ltr" placeholder="امسح أو اكتب — فارغ = تلقائي"
                    value={bc[k] ?? ''} onChange={e => setBc({ ...bc, [k]: normCode(e.target.value) })}
                    onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); (document.querySelector(`[data-bc="${Math.min(i + 1, keyRows.length - 1)}"]`) as HTMLInputElement | null)?.focus() } }} />
                  <div className="flex gap-1">
                    {<button type="button" title="بالكاميرا" onClick={() => setScanKey(k)} className="w-10 h-10 rounded-lg bg-sc-low grid place-items-center"><Camera size={17} /></button>}
                    <button type="button" title="توليد EAN-13" onClick={() => genEan(k)} className="h-10 px-2.5 rounded-lg bg-sc-low text-[12px] hover:bg-sc">EAN-13</button>
                    <button type="button" title="توليد من المرجع" onClick={() => genSku(k)} className="h-10 px-2.5 rounded-lg bg-sc-low text-[12px] hover:bg-sc">SKU</button>
                    <button type="button" title="باركود إضافي" onClick={() => setAltOpen(o => ({ ...o, [k]: !o[k] }))} className={`w-10 h-10 rounded-lg grid place-items-center ${altOpen[k] || alts[k] ? 'bg-gold-tint text-gold-text' : 'bg-sc-low'}`}><Plus size={16} /></button>
                  </div>
                </div>
                {bc[k] && <div className="mt-2 flex justify-center bg-white rounded border border-stone-line py-1.5 [&_svg]:h-12 [&_svg]:max-w-full" dangerouslySetInnerHTML={{ __html: barcodeSvg(bc[k], 'auto', 40) }} />}
                {(altOpen[k] || alts[k]) && (
                  <input className="field h-9 num mt-2 text-[13px]" dir="ltr" placeholder="باركود إضافي لنفس المقاس (افصل بفاصلة)"
                    value={alts[k] ?? ''} onChange={e => setAlts({ ...alts, [k]: e.target.value })} />
                )}
              </div>
            ))}
          </div>
          <div className="text-[12px] text-umber mt-1.5">بقارئ الباركود: اضغط على أول خانة وامسح المقاسات بالترتيب، ينتقل المؤشر وحده إلى الخانة التالية. في الكاشير: <b className="num">3*الباركود</b> يضيف 3 قطع.</div>
        </div>
      )}
      <Scanner open={!!scanKey} onClose={() => setScanKey(null)} onResult={t => { if (scanKey) setBc(b => ({ ...b, [scanKey]: t.trim() })); setScanKey(null) }} hint="وجّه الكاميرا إلى باركود هذا المقاس" />
    </Modal>
  )
}

/* ───────── الملصقات ───────── */

function Labels({ c, p, onClose }: { c: Catalog; p: Product; onClose: () => void }) {
  const vs = (c.byProduct.get(p.id!) || []).filter(v => p.sizes.includes(v.size))
  const [copies, setCopies] = useState<Record<string, number>>(() => Object.fromEntries(vs.map(v => [v.id!, Math.max(0, c.stock.get(v.id!) || 0)])))
  const total = Object.values(copies).reduce((a, b) => a + b, 0)
  return (
    <Modal open onClose={onClose} title={`ملصقات الباركود — ${p.name}`}
      footer={<><button className="btn-line" onClick={onClose}>إغلاق</button><button className="btn-dark" disabled={!total} onClick={() => printLabels(vs.filter(v => copies[v.id!]).map(v => ({ product: p, variant: v, copies: copies[v.id!] })))}><Printer size={16} /> طباعة {total} ملصق</button></>}>
      <div className="text-[12px] text-umber mb-3">ملصق 50×30 مم. العدد المقترح = الكمية في المخزون.</div>
      {vs.map(v => (
        <div key={v.id} className="flex items-center gap-3 py-2 border-b border-stone-line last:border-0">
          <span className="pill bg-sc text-ink num">{v.size}</span><span className="text-[13px]">{v.color || '—'}</span>
          <span className="text-[12px] text-umber num ms-auto">{v.barcode}</span>
          <input className="w-16 h-9 rounded bg-sc-low text-center num" inputMode="numeric" value={copies[v.id!] || ''} placeholder="0" onChange={e => setCopies({ ...copies, [v.id!]: Number(e.target.value.replace(/[^\d]/g, '')) })} />
        </div>
      ))}
    </Modal>
  )
}

/* ───────── سجل الحركات ───────── */

const KIND_AR: Record<Move['kind'], string> = { init: 'كمية أولية', purchase: 'استلام', adjust: 'جرد', sale: 'بيع', return: 'إرجاع', void: 'إلغاء', damage: 'تلف', supreturn: 'إرجاع للمورّد' }
function Moves({ c, p, onClose }: { c: Catalog; p: Product; onClose: () => void }) {
  const list = useLiveQuery(() => db.moves.where('productId').equals(p.id!).reverse().limit(150).toArray(), [p.id]) || []
  return (
    <Modal open onClose={onClose} title={`حركات المخزون — ${p.name}`}>
      {list.map(m => { const v = c.byId.get(m.variantId); return (
        <div key={m.id} className="flex items-center gap-3 py-2 border-b border-stone-line last:border-0 text-[13px]">
          <span className={`w-12 text-center font-semibold num ${m.qty > 0 ? 'text-ok-fg' : 'text-out-fg'}`}>{m.qty > 0 ? '+' : ''}{m.qty}</span>
          <div className="flex-1"><div>{KIND_AR[m.kind]} {m.ref && <span className="text-umber num">· {m.ref}</span>}</div><div className="text-[11px] text-umber">مقاس {v?.size}{v?.color && ` · ${v.color}`}</div></div>
          <span className="text-[11px] text-umber num">{dateOf(m.at)} {timeOf(m.at)}</span>
        </div>) })}
    </Modal>
  )
}

/* ───────── الصفحة ───────── */

export default function Stock() {
  const c = useCatalog()
  const owner = useIsOwner()
  const [q, setQ] = useState(() => sessionStorage.getItem('mp_q') || '')
  const [cat, setCat] = useState('')
  const [filter, setFilter] = useState<Filter>('all')
  const [edit, setEdit] = useState<Product | 'new' | null>(null)
  const [newBc, setNewBc] = useState<string | undefined>(undefined)
  const [bcOpen, setBcOpen] = useState(false)
  const [bcCam, setBcCam] = useState(false)
  const [bcText, setBcText] = useState('')
  useEffect(() => {
    const code = sessionStorage.getItem('mp_newbc')
    if (code) { sessionStorage.removeItem('mp_newbc'); setNewBc(code); setEdit('new') }
  }, [])
  const [adj, setAdj] = useState<Variant | null>(null)
  const [labels, setLabels] = useState<Product | null>(null)
  const [labelsPid, setLabelsPid] = useState<string | null>(null)
  useEffect(() => { if (labelsPid && c?.prodById.has(labelsPid)) { setLabels(c.prodById.get(labelsPid)!); setLabelsPid(null) } }, [labelsPid, c])
  const [moves, setMoves] = useState<Product | null>(null)
  // قارئ الباركود في أي مكان من الصفحة: يفتح القطعة (لإضافة كمية) أو قطعة جديدة بالرمز
  const onScanRef = useRef<(code: string) => void>(() => {})
  useScanner(code => onScanRef.current(code), !edit && !adj && !labels && !moves && !bcOpen && !bcCam)
  useEffect(() => {
    sessionStorage.removeItem('mp_q')
    const h = () => { setQ(sessionStorage.getItem('mp_q') || ''); sessionStorage.removeItem('mp_q') }
    window.addEventListener('mp-q', h)
    return () => window.removeEventListener('mp-q', h)
  }, [])

  const stats = useMemo(() => {
    if (!c) return null
    let pieces = 0, value = 0, retail = 0, low = 0, out = 0
    for (const p of c.products) for (const v of c.byProduct.get(p.id!) || []) {
      if (!p.sizes.includes(v.size)) continue
      const qn = Math.max(0, c.stock.get(v.id!) || 0)
      pieces += qn; value += qn * p.cost; retail += qn * p.price
      const lv = levelOf(qn, p.minStock); if (lv === 'low') low++; if (lv === 'out') out++
    }
    return { pieces, value, retail, low, out }
  }, [c])

  if (!c || !stats) return null
  const onBarcode = (raw: string) => {
    const code = normCode(raw)
    if (!code) return
    setBcOpen(false)
    const v = findByCode(c, code)
    if (v && c.prodById.has(v.productId)) {
      beep.ok()
      toast(`موجودة: ${c.prodById.get(v.productId)!.name} — ${v.size}. أضف الكمية`)
      setAdj(v)
      return
    }
    beep.bad()
    setNewBc(code)
    setEdit('new')
  }
  onScanRef.current = onBarcode

  const cats = [...new Set(c.products.map(p => p.category))]
  const term = q.trim().toLowerCase()
  const variantsOf = (p: Product) => (c.byProduct.get(p.id!) || []).filter(v => p.sizes.includes(v.size))
  const shown = c.products.filter(p => {
    if (cat && p.category !== cat) return false
    if (term && !(score(term, [{ text: p.name }, { text: p.sku }, { text: p.category }, { text: p.material }]) >= 0 || variantsOf(p).some(v => v.barcode.toLowerCase() === term || !!v.alt?.some(a => a.toLowerCase() === term)))) return false
    if (filter === 'all') return true
    const lvs = variantsOf(p).map(v => levelOf(c.stock.get(v.id!) || 0, p.minStock))
    return filter === 'ok' ? lvs.every(l => l === 'ok') : lvs.includes(filter)
  })

  return (
    <div className="flex flex-col gap-5">
      <div className="grid grid-cols-2 xl:grid-cols-4 gap-3">
        <Stat icon={<Boxes size={18} />} label="إجمالي القطع" value={<>{num(stats.pieces)} <span className="text-[14px] font-normal">قطعة</span></>} foot={`${c.products.length} موديل`} />
        {owner ? <Stat icon={<Wallet size={18} />} label="قيمة المخزون (بسعر الشراء)" value={money(stats.value)} foot={`بسعر البيع: ${money(stats.retail)}`} />
          : <Stat icon={<Wallet size={18} />} label="قيمة المخزون (بسعر البيع)" value={money(stats.retail)} />}
        <Stat icon={<TriangleAlert size={18} />} label="مقاسات قاربت النفاد" value={<span className="text-low-fg">{stats.low}</span>} foot="عند حد التنبيه أو أقل" />
        <Stat icon={<Shirt size={18} />} label="مقاسات نفدت" value={<span className="text-out-fg">{stats.out}</span>} foot="تحتاج إعادة تزويد" />
      </div>

      <div className="flex flex-wrap items-end justify-between gap-3">
        <div><h1 className="h-title">المخزون ومصفوفة المقاسات</h1><p className="text-[13px] text-umber mt-1">اضغط على أي مقاس لتعديل كميته فوراً</p></div>
        {owner && <div className="flex gap-2">
          <button className="btn-line" onClick={() => { setBcText(''); setBcOpen(true) }}><ScanBarcode size={18} /> إضافة بالباركود</button>
          <button className="btn-dark" onClick={() => { setNewBc(undefined); setEdit('new') }}><Plus size={18} /> إضافة قطعة بمقاساتها</button>
        </div>}
      </div>

      <div className="card p-3 flex flex-col gap-3">
        <div className="flex flex-wrap gap-2 items-center">
          <div className="relative flex-1 min-w-[220px]">
            <Search size={17} className="absolute start-3 top-1/2 -translate-y-1/2 text-umber" />
            <SuggestInput className="field ps-10" placeholder="ابحث بالاسم أو المرجع، أو امسح الباركود" value={q} onChange={setQ}
              options={rank(c.products, q, p => [{ text: p.name }, { text: p.sku, code: true }, { text: p.category }, { text: p.material }], p => p.name)
                .map(p => ({ key: p.id!, title: p.name, sub: `${p.sku} · ${p.category}`, lead: <ProductImage p={p} className="w-9 h-10 rounded shrink-0" /> }))}
              onPick={id => setQ(c.prodById.get(id)?.sku || '')} />
          </div>
          <div className="flex bg-sc-low rounded p-1 text-[13px]">
            {([['all', 'الكل'], ['ok', 'متوفر'], ['low', 'منخفض'], ['out', 'نفد']] as [Filter, string][]).map(([k, l]) => (
              <button key={k} onClick={() => setFilter(k)} className={`px-3 h-9 rounded ${filter === k ? 'bg-white shadow-card font-medium' : 'text-muted'} ${k === 'low' ? 'text-low-fg' : k === 'out' ? 'text-out-fg' : ''}`}>{l}</button>
            ))}
          </div>
        </div>
        <div className="flex gap-2 overflow-x-auto no-scrollbar">
          <button onClick={() => setCat('')} className={!cat ? 'chip-on' : 'chip-off'}>الكل ({c.products.length})</button>
          {cats.map(k => <button key={k} onClick={() => setCat(k)} className={cat === k ? 'chip-on' : 'chip-off'}>{k} ({c.products.filter(p => p.category === k).length})</button>)}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-4 text-[12px] text-muted px-1">
        <span>دليل المصفوفة:</span>
        <span className="flex items-center gap-1.5"><span className="w-3 h-3 rounded-sm bg-white border border-stone-line" />متوفر</span>
        <span className="flex items-center gap-1.5"><span className="w-3 h-3 rounded-sm bg-low-bg border border-low/40" />منخفض</span>
        <span className="flex items-center gap-1.5"><span className="w-3 h-3 rounded-sm bg-out-bg border border-out/40" />نفد</span>
      </div>

      {shown.length === 0 ? <Empty icon={<Boxes size={22} />} title="لا قطع هنا" hint="غيّر التصفية أو أضف قطعة جديدة" /> : (
        <div className="flex flex-col gap-3">
          {shown.map(p => {
            const total = productStock(c, p.id!)
            const lvs = variantsOf(p).map(v => levelOf(c.stock.get(v.id!) || 0, p.minStock))
            const colors = p.colors.length ? p.colors : [{ name: '', hex: '' }]
            return (
              <div key={p.id} className="card p-4 grid gap-4 lg:grid-cols-[minmax(240px,1fr)_2fr_auto] items-start">
                <div className="flex gap-3">
                  <ProductImage p={p} className="w-20 h-24 rounded-lg shrink-0" />
                  <div className="min-w-0">
                    <div className="text-[11px] text-gold-deep font-medium">{p.category}</div>
                    <div className="text-[16px] font-semibold text-ink leading-snug">{p.name}</div>
                    <div className="text-[11px] text-umber num mt-0.5">المرجع: {p.sku}{p.material && ` · ${p.material}`}</div>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      <span className="pill bg-sc text-ink num">المجموع: {total}</span>
                      {lvs.includes('out') ? <StockPill level="out">مقاس نافد</StockPill> : lvs.includes('low') ? <StockPill level="low">مقاس منخفض</StockPill> : <StockPill level="ok">متوفر بالكامل</StockPill>}
                    </div>
                  </div>
                </div>
                <div className="flex flex-col gap-2 min-w-0">
                  {colors.map(col => (
                    <div key={col.name} className="flex items-center gap-2">
                      {col.name && <span className="w-16 shrink-0 flex items-center gap-1.5 text-[12px] text-muted"><span className="w-3 h-3 rounded-full ring-1 ring-black/10" style={{ background: col.hex }} />{col.name}</span>}
                      <div className="flex gap-1.5 overflow-x-auto no-scrollbar flex-1">
                        {p.sizes.map(s => { const v = (c.byProduct.get(p.id!) || []).find(x => x.size === s && x.color === col.name); return v ? <Cell key={s} v={v} q={c.stock.get(v.id!) || 0} min={p.minStock} onClick={() => owner ? setAdj(v) : toast(`${p.name} ${v.size}: ${c.stock.get(v.id!) || 0} قطعة`)} /> : null })}
                      </div>
                    </div>
                  ))}
                </div>
                <div className="flex lg:flex-col items-center lg:items-end justify-between gap-2">
                  <div className="lg:text-end"><div className="text-[20px] font-semibold num">{money(p.price)}</div>{owner && <div className="text-[11px] text-umber num">الشراء: {money(p.cost)}</div>}</div>
                  <div className="flex gap-1.5">
                    <button title="الحركات" onClick={() => setMoves(p)} className="w-10 h-10 rounded bg-sc-low grid place-items-center hover:bg-sc"><History size={17} /></button>
                    <button title="الملصقات" onClick={() => setLabels(p)} className="w-10 h-10 rounded bg-sc-low grid place-items-center hover:bg-sc"><Tag size={17} /></button>
                    {owner && <button onClick={() => setEdit(p)} className="btn-dark h-10"><Pencil size={15} /> تعديل</button>}
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      )}

      {edit && <Editor c={c} product={edit} initialBarcode={edit === 'new' ? newBc : undefined} onClose={() => { setEdit(null); setNewBc(undefined) }}
        onSaved={async (pid, isNew) => { if (isNew && await ask('طباعة ملصقات الباركود لهذه القطعة الآن؟')) setLabelsPid(pid) }} />}
      <Modal open={bcOpen} onClose={() => setBcOpen(false)} title="إضافة قطعة بالباركود">
        <form onSubmit={e => { e.preventDefault(); onBarcode(bcText) }} className="space-y-3">
          <div className="text-[13px] text-umber">امسح باركود القطعة بالقارئ أو بالكاميرا. إن كانت موجودة تُضاف كمية لها، وإلا تُنشأ قطعة جديدة بهذا الباركود.</div>
          <div className="flex gap-2">
            <input autoFocus className="field num text-[16px] h-12" dir="ltr" placeholder="الباركود" value={bcText} onChange={e => setBcText(normCode(e.target.value))} />
            {<button type="button" onClick={() => setBcCam(true)} className="btn-soft h-12 w-12 px-0 shrink-0"><Camera size={19} /></button>}
          </div>
          <button className="btn-dark w-full" disabled={!bcText}>متابعة</button>
        </form>
      </Modal>
      <Scanner open={bcCam} onClose={() => setBcCam(false)} onResult={t => { setBcCam(false); onBarcode(t) }} />
      <QuickAdjust c={c} v={adj} onClose={() => setAdj(null)} />
      {labels && <Labels c={c} p={labels} onClose={() => setLabels(null)} />}
      {moves && <Moves c={c} p={moves} onClose={() => setMoves(null)} />}
    </div>
  )
}
