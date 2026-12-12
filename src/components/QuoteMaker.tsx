import { useEffect, useMemo, useState } from 'react'
import Sel from './Sel'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'
import { fmtDate, isoDate } from '../lib/dates'
import { one } from '../lib/quotes'
import { makeQuotePdf, emptyInv, totals, inr, num, lineAmount, IMG_FILES, type QData, type QItem, type QRow } from '../lib/quotePdf'
import { useQuoteTemplate, type QTemplate } from '../lib/quoteTemplate'
import QuoteSetup from './QuoteSetup'
import PartsEstimate from './PartsEstimate'

// Quote maker: type the customer and the prices, get the OFORT quotation as a PDF. Prices are never saved anywhere;
// only "which quotation was made, for whom, and what was in it" is kept as history.
const dmy = (iso: string) => fmtDate(iso)
const keep = (k: string, d: string) => { try { return localStorage.getItem('qm-' + k) ?? d } catch { return d } }
const remember = (k: string, v: string) => { try { localStorage.setItem('qm-' + k, v) } catch { /* ignore */ } }

// Everyone makes quotations; only the admin can open "Quotation setup" to change the wording, extras, notes, GST and payment terms.
// Service staff get a simple spare-parts estimate; sales and the admin get both the quotation maker and the parts estimate.
export default function QuoteMaker({ me }: { me: any }) {
  const [which, setWhich] = useState<'quote' | 'parts'>('quote')
  if (me.role === 'service' || me.role === 'service_admin') return <PartsEstimate me={me} />
  return <>
    <div className="bar" style={{ marginBottom: 8 }}><button className={which === 'quote' ? 'primary' : ''} onClick={() => setWhich('quote')}>Quotation (sales)</button><button className={which === 'parts' ? 'primary' : ''} onClick={() => setWhich('parts')}>Spare parts estimate</button></div>
    {which === 'quote' ? <SalesQuoteMaker me={me} /> : <PartsEstimate me={me} />}
  </>
}
function SalesQuoteMaker({ me }: { me: any }) {
  const tpl = useQuoteTemplate(), [mode, setMode] = useState<'make' | 'setup'>('make')
  if (tpl.isLoading || !tpl.data) return <section><h3>Quote maker</h3><p className="empty">Loading…</p></section>
  return <>
    {me.role === 'admin' && <div className="bar" style={{ marginBottom: 8 }}><button className={mode === 'make' ? 'primary' : ''} onClick={() => setMode('make')}>Make a quotation</button><button className={mode === 'setup' ? 'primary' : ''} onClick={() => setMode('setup')}>Quotation setup</button></div>}
    {mode === 'setup' && me.role === 'admin' ? <QuoteSetup me={me} tpl={tpl.data} /> : <Maker me={me} tpl={tpl.data} />}
  </>
}

function Maker({ me, tpl }: { me: any; tpl: QTemplate }) {
  const qc = useQueryClient(), isAdmin = me.role === 'admin', [showList, setShowList] = useState(false)
  const [d, setD] = useState<QData & { dateIso: string; inquiry: string }>(() => ({
    piNo: '', date: '', dateIso: isoDate(), inquiry: '', property: '', city: '', custName: '', address: '', gstn: '', contact: '', email: '',
    attendedBy: me.employee_name ?? '', attendedPhone: keep('phone', ''), payTerms: tpl.payTerms,
    items: tpl.items.map((i) => ({ ...i })), install: tpl.install.map((r) => ({ ...r })), freight: tpl.freight.map((r) => ({ ...r })), notes: [...tpl.notes], remarks: [...tpl.remarks], gstRate: tpl.gstRate, format: 'quotation', doc: 'quotation', heading: '', inv: emptyInv(),
  }))
  const [open, setOpen] = useState<string>(''), [more, setMore] = useState(false), [busy, setBusy] = useState(false), [msg, setMsg] = useState('')
  const set = (p: Partial<typeof d>) => setD((x) => ({ ...x, ...p }))

  const hist = useQuery({ queryKey: ['quote-maker-history'], queryFn: async () => {
    const { data, error } = await supabase.from('quote_maker_history').select('id,pi_no,quote_date,customer_name,property_name,city,summary,details,created_at,creator:created_by(employee_name),inquiries(inquiry_number)').order('created_at', { ascending: false }).limit(200)
    if (error) throw error; return data as any[] } })
  const inqs = useQuery({ queryKey: ['quote-maker-inquiries'], queryFn: async () => {
    const { data } = await supabase.from('inquiries').select('id,inquiry_number,sales_stage,customers(customer_name,phone_number,city)').order('created_at', { ascending: false }).limit(300)
    return (data ?? []) as any[] } })

  // next number = last one of this kind (Quotation QT/M..., Proforma Invoice PI/M...) + 1
  const prefixOf = (doc: string) => (doc === 'pi' ? 'PI/M' : 'QT/M')
  const nextNo = (doc: string) => {
    const pre = prefixOf(doc)
    const nums = (hist.data ?? []).filter((r) => (r.pi_no ?? '').startsWith(pre)).map((r) => /^(.*?)(\d+)\s*$/.exec(r.pi_no ?? '')).filter(Boolean) as RegExpExecArray[]
    const best = nums.sort((a, b) => Number(b[2]) - Number(a[2]))[0]
    return best ? best[1] + String(Number(best[2]) + 1) : pre
  }
  useEffect(() => {
    if (d.piNo || !hist.data) return
    set({ piNo: nextNo(d.doc ?? 'quotation') })
  }, [hist.data]) // eslint-disable-line
  function pickDoc(doc: 'quotation' | 'pi') {
    const old = d.doc ?? 'quotation'
    // swap the number only if it is still the automatic one (nobody typed over it)
    const untouched = !d.piNo || d.piNo === nextNo(old) || d.piNo === prefixOf(old)
    set({ doc, ...(untouched ? { piNo: nextNo(doc) } : {}) })
  }
  const isPi = d.doc === 'pi'

  const t = useMemo(() => totals(d), [d])
  const upItem = (id: string, p: Partial<QItem>) => setD((x) => ({ ...x, items: x.items.map((i) => (i.id === id ? { ...i, ...p } : i)) }))
  const upRow = (k: 'install' | 'freight', id: string, p: Partial<QRow>) => setD((x) => ({ ...x, [k]: x[k].map((r) => (r.id === id ? { ...r, ...p } : r)) }))

  // Choosing an inquiry fills the customer AND the products and quantities that customer asked for; only the prices are left to type.
  async function pickInquiry(id: string) {
    const r = (inqs.data ?? []).find((x) => x.id === id), c = one(r?.customers)
    const cust = c ? { custName: c.customer_name ?? d.custName, contact: c.phone_number ?? d.contact, address: c.city ?? d.address } : {}
    if (!id) return set({ inquiry: '', items: tpl.items.map((i) => ({ ...i })) })
    set({ inquiry: id, ...cust })
    const { data } = await supabase.from('inquiry_items').select('product_name_snapshot,quantity').eq('inquiry_id', id)
    const wanted = ((data ?? []) as any[]).filter((x) => x.product_name_snapshot && Number(x.quantity) > 0)
    if (!wanted.length) { setMsg('That inquiry has no products listed. Tick the products and type the quantities.'); return }
    const toks = (t: string) => String(t).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().split(' ').filter((w) => w.length > 1).map((w) => w.replace(/s$/, ''))
    const used = new Set<string>()
    const fromInq: QItem[] = wanted.map((w, n) => {
      const want = toks(w.product_name_snapshot)
      let m: QItem | undefined, best = 0.6 - 1e-9
      for (const t of tpl.items) {
        if (used.has(t.id) || !want.length) continue
        const hay = new Set(toks(t.name + ' ' + t.lines.join(' ')))
        const score = want.filter((x) => hay.has(x)).length / want.length
        if (score > best) { best = score; m = t }
      }
      if (m) used.add(m.id)
      const qty = String(Number(w.quantity))
      return m ? { ...m, on: true, qty, list: '', special: '', free: m.free } : { id: 'q' + n + Date.now(), on: true, name: w.product_name_snapshot, lines: [], hsn: '', note: '', qty, list: '', special: '', free: false }
    })
    // the rest of the standard products stay available, switched off
    const rest = tpl.items.filter((t) => !used.has(t.id)).map((t) => ({ ...t, on: false }))
    setD((x) => ({ ...x, items: [...fromInq, ...rest] })); setMsg(`Filled ${fromInq.length} product${fromInq.length > 1 ? 's' : ''} from the inquiry. Just type the prices.`)
  }
  function again(r: any) {
    const x = r.details ?? {}
    setD((cur) => ({ ...cur, inquiry: '', piNo: '', custName: x.custName ?? '', address: x.address ?? '', gstn: x.gstn ?? '', contact: x.contact ?? '', email: x.email ?? '', property: x.property ?? '', city: x.city ?? '',
      items: Array.isArray(x.items) && x.items.length ? x.items.map((i: any) => ({ ...i, list: '', special: '' })) : cur.items }))
    setMsg('Filled from an earlier quotation. Type the prices again, then download.'); window.scrollTo({ top: 0, behavior: 'smooth' })
    qc.invalidateQueries({ queryKey: ['quote-maker-history'] })
  }

  function check(): string {
    if (!d.piNo.trim()) return isPi ? 'Type the P.I. number.' : 'Type the quotation number.'
    if (!d.custName.trim()) return 'Type the customer name.'
    const on = d.items.filter((i) => i.on)
    if (!on.length) return 'Switch on at least one item.'
    for (const i of on) { if (!i.name.trim()) return 'An item has no name.'; if (!(num(i.qty) > 0)) return `Type the quantity for "${i.name}".`; if (!i.free && !(num(i.special) > 0)) return `Type the price for "${i.name}", or tick Free.` }
    return ''
  }
  async function build(): Promise<{ blob: Blob; name: string } | null> {
    const e = check(); if (e) { setMsg(e); return null }
    setBusy(true); setMsg('')
    try {
      const imgs: Record<string, Uint8Array> = {}
      for (const k of Object.keys(IMG_FILES)) { const r = await fetch('/quote/' + IMG_FILES[k]); if (r.ok) imgs[k] = new Uint8Array(await r.arrayBuffer()) }
      const bytes = await makeQuotePdf({ ...d, date: dmy(d.dateIso) }, imgs)
      const name = `${d.piNo.replace(/[^\w-]+/g, '_')}_${d.custName.replace(/[^\w-]+/g, '_')}.pdf`
      remember('phone', d.attendedPhone)
      return { blob: new Blob([bytes as BlobPart], { type: 'application/pdf' }), name }
    } catch (x: any) { setMsg(x?.message ?? 'Could not make the file.'); return null } finally { setBusy(false) }
  }
  async function record() {
    const on = d.items.filter((i) => i.on)
    const summary = on.map((i) => `${num(i.qty)} × ${i.name}`).join(', ')
    const details = { doc: d.doc ?? 'quotation', custName: d.custName, address: d.address, gstn: d.gstn, contact: d.contact, email: d.email, property: d.property, city: d.city, items: d.items.map(({ list, special, ...rest }) => rest) }
    const { error } = await supabase.rpc('save_quote_history', { p_pi: d.piNo, p_date: d.dateIso, p_customer: d.custName, p_property: d.property || null, p_city: d.city || null, p_inquiry: d.inquiry || null, p_summary: summary, p_details: details })
    if (error) setMsg('The quotation was made, but it could not be added to the history: ' + error.message); else qc.invalidateQueries({ queryKey: ['quote-maker-history'] })
  }
  async function download() {
    const f = await build(); if (!f) return
    const a = document.createElement('a'); a.href = URL.createObjectURL(f.blob); a.download = f.name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000)
    await record(); setMsg((m) => m || `Downloaded ${f.name}. Look in your Downloads folder.`)
  }
  async function share() {
    const f = await build(); if (!f) return
    const file = new File([f.blob], f.name, { type: 'application/pdf' })
    try { await (navigator as any).share({ files: [file], title: f.name }); await record(); setMsg('Shared.') } catch (x: any) { if (x?.name !== 'AbortError') setMsg('Sharing is not available here. Use Download instead.') }
  }
  const canShare = typeof navigator !== 'undefined' && !!(navigator as any).canShare && (() => { try { return (navigator as any).canShare({ files: [new File(['x'], 'a.pdf', { type: 'application/pdf' })] }) } catch { return false } })()

  const field = (label: string, key: keyof typeof d, ph = '', type = 'text') => <label>{label}<input type={type} placeholder={ph} value={String(d[key] ?? '')} onChange={(e) => set({ [key]: e.target.value } as any)} /></label>
  const rows = (k: 'install' | 'freight', title: string) => <div className="card"><b>{title}</b>
    {d[k].map((r) => <div key={r.id} style={{ display: 'grid', gap: 6 }}>
      <label style={{ display: 'flex', flexDirection: 'row', alignItems: 'center', gap: 8, textTransform: 'none', letterSpacing: 0, fontFamily: 'inherit', fontSize: 14, color: 'inherit' }}><input type="checkbox" style={{ width: 18, height: 18, padding: 0 }} checked={r.on} onChange={(e) => upRow(k, r.id, { on: e.target.checked })} />{r.label}</label>
      {r.on && <label>Amount (₹), added to the total<input inputMode="decimal" value={r.amount ?? ''} onChange={(e) => upRow(k, r.id, { amount: e.target.value })} placeholder="Leave empty if not charged" /></label>}
      {r.on && !num(r.amount ?? '') && <label>Or what to show instead (e.g. FOC)<input value={r.value} onChange={(e) => upRow(k, r.id, { value: e.target.value })} /></label>}
    </div>)}</div>

  return (
    <section>
      <h3>Quote maker</h3>
      <div className="bar" style={{ marginTop: 4, marginBottom: 8 }}>
        <button type="button" className={!isPi ? 'primary' : ''} onClick={() => pickDoc('quotation')}>Quotation</button>
        <button type="button" className={isPi ? 'primary' : ''} onClick={() => pickDoc('pi')}>Proforma Invoice (P.I.)</button>
      </div>
      <div className="bar" style={{ marginTop: 0, marginBottom: 8 }}>
        <button type="button" className={d.format !== 'invoice' ? 'primary' : ''} onClick={() => set({ format: 'quotation' })}>Quotation Pvt Ltd</button>
        <button type="button" className={d.format === 'invoice' ? 'primary' : ''} onClick={() => set({ format: 'invoice' })}>Quotation Prop.</button>
      </div>
      <p className="muted" style={{ margin: 0 }}>Fill this in, type the prices, and download the OFORT quotation as a PDF. Prices are not saved anywhere; only the history of which quotation was made is kept.</p>

      <div className="card"><b>Customer</b>
        <label>For which inquiry (optional, fills the customer)<Sel value={d.inquiry} onChange={(e) => pickInquiry(e.target.value)}><option value="">Not linked to an inquiry</option>{(inqs.data ?? []).map((r) => <option key={r.id} value={r.id}>{r.inquiry_number} · {one(r.customers)?.customer_name} · {r.sales_stage}</option>)}</Sel></label>
        {field('Customer name', 'custName', 'e.g. Mr. Deepak Mehra')}
        {field('Hotel / property name', 'property', 'e.g. Hotel Siddhivinayak')}
        {field('City', 'city', 'e.g. Jhansi')}
        {field('Address (optional)', 'address', 'Shown under the customer name')}
        {field("Customer's phone number", 'contact', '98xxx xxxxx', 'tel')}
        {more && <>{field('Email', 'email')}{field('Customer GSTN (optional)', 'gstn')}</>}
        {!more && <button type="button" className="link" onClick={() => setMore(true)}>+ Email / GSTN</button>}
      </div>

      <div className="card"><b>{isPi ? 'Proforma Invoice' : 'Quotation'} · {d.format === 'invoice' ? 'Prop.' : 'Pvt Ltd'}</b>
        {field(isPi ? 'P.I. number' : 'Quotation number', 'piNo', isPi ? 'PI/M9203' : 'QT/M9203')}
        <label>Heading of the document (blank = standard)<input value={d.heading ?? ''} onChange={(e) => set({ heading: e.target.value })} placeholder={isPi ? 'Proforma Invoice' : d.format === 'invoice' ? 'Quotation' : 'Hotel Lock Offer'} /></label>
        <label>Date<input type="date" value={d.dateIso} onChange={(e) => set({ dateIso: e.target.value })} /></label>
        {d.format === 'invoice' && <>
          <label>Invoice No. (blank = the number above)<input value={d.inv?.invoiceNo ?? ''} onChange={(e) => set({ inv: { ...(d.inv ?? emptyInv()), invoiceNo: e.target.value } })} placeholder="OF/2026-27/3266" /></label>
          <label>Pur Order No.<input value={d.inv?.poNo ?? ''} onChange={(e) => set({ inv: { ...(d.inv ?? emptyInv()), poNo: e.target.value } })} placeholder="e.g. Telephonic" /></label>
          <label>Eway Bill No.<input value={d.inv?.eway ?? ''} onChange={(e) => set({ inv: { ...(d.inv ?? emptyInv()), eway: e.target.value } })} /></label>
          <label>Shipment date<input value={d.inv?.shipDate ?? ''} onChange={(e) => set({ inv: { ...(d.inv ?? emptyInv()), shipDate: e.target.value } })} placeholder="12/11/2026" /></label>
          <label>Sent through<input value={d.inv?.through ?? ''} onChange={(e) => set({ inv: { ...(d.inv ?? emptyInv()), through: e.target.value } })} placeholder="e.g. DTDC" /></label>
        </>}
        {field('Inquiry attended by', 'attendedBy')}
        {field('My phone number', 'attendedPhone', '', 'tel')}
      </div>

      <div className="row" style={{ marginTop: 14 }}><h4 style={{ margin: 0 }}>Products</h4><button type="button" className="link" onClick={() => setShowList(!showList)}>{showList ? 'Hide list price' : '+ List price'}</button></div>
      {d.items.map((i, n) => <div className="card" key={i.id} style={{ opacity: i.on ? 1 : 0.55 }}>
        <label style={{ display: 'flex', flexDirection: 'row', alignItems: 'center', gap: 8, textTransform: 'none', letterSpacing: 0, fontFamily: 'inherit', fontSize: 15, color: 'inherit', fontWeight: 600 }}>
          <input type="checkbox" style={{ width: 20, height: 20, padding: 0 }} checked={i.on} onChange={(e) => upItem(i.id, { on: e.target.checked })} />{i.name || 'New item'}</label>
        {i.on && <>
          <div style={{ display: 'grid', gridTemplateColumns: `repeat(${showList ? 3 : 2}, minmax(0, 1fr))`, gap: 8 }}>
            <label>Qty<input style={{ minWidth: 0, width: '100%' }} inputMode="decimal" value={i.qty} onChange={(e) => upItem(i.id, { qty: e.target.value })} /></label>
            {showList && <label>List price per piece<input style={{ minWidth: 0, width: '100%' }} inputMode="decimal" value={i.list} onChange={(e) => upItem(i.id, { list: e.target.value })} /></label>}
            <label>Price per piece (₹)<input style={{ minWidth: 0, width: '100%' }} inputMode="decimal" value={i.special} onChange={(e) => upItem(i.id, { special: e.target.value })} /></label>
          </div>
          <label style={{ display: 'flex', flexDirection: 'row', alignItems: 'center', gap: 8, textTransform: 'none', letterSpacing: 0, fontFamily: 'inherit', fontSize: 13, color: 'inherit' }}><input type="checkbox" style={{ width: 18, height: 18, padding: 0 }} checked={i.free} onChange={(e) => upItem(i.id, { free: e.target.checked })} />Free (amount shows FREE)</label>
          <div className="row"><span className="muted">{i.free ? 'Amount: FREE' : num(i.qty) > 0 && num(i.special) > 0 ? `${num(i.qty)} × ${inr(num(i.special))} = ${inr(lineAmount(i))}` : 'Type the price of one piece'}</span><button type="button" className="link" onClick={() => setOpen(open === i.id ? '' : i.id)}>{open === i.id ? 'Close' : 'Edit name / HSN / note'}</button></div>
          <label>Wording on the quotation (one line per row, you can change it)<textarea rows={Math.min(10, Math.max(3, i.lines.length + 1))} value={i.lines.join('\n')} onChange={(e) => upItem(i.id, { lines: e.target.value.split('\n') })} /></label>
          {!isAdmin && open !== i.id && !tpl.items.some((x) => x.id === i.id) && <><label>Product name<input value={i.name} onChange={(e) => upItem(i.id, { name: e.target.value })} placeholder="What is it?" /></label><button type="button" className="link" onClick={() => setD((x) => ({ ...x, items: x.items.filter((y) => y.id !== i.id) }))}>Remove this product</button></>}
          {open === i.id && <>
            <label>Item name<input value={i.name} onChange={(e) => upItem(i.id, { name: e.target.value })} /></label>
            <label>HSN code<input value={i.hsn} onChange={(e) => upItem(i.id, { hsn: e.target.value })} /></label>
            <label>Small note under the price<input value={i.note} onChange={(e) => upItem(i.id, { note: e.target.value })} /></label>
            {!tpl.items.some((x) => x.id === i.id) && <button type="button" className="link" onClick={() => setD((x) => ({ ...x, items: x.items.filter((y) => y.id !== i.id) }))}>Remove this item</button>}
          </>}
        </>}
        <span style={{ display: 'none' }}>{n}</span>
      </div>)}
      <button type="button" className="link" onClick={() => { const id = 'x' + Date.now(); setD((x) => ({ ...x, items: [...x.items, { id, on: true, name: '', lines: [], hsn: '', note: '', qty: '', list: '', special: '', free: false }] })); setOpen(isAdmin ? id : '') }}>+ Add another product</button>

      {rows('install', 'Installation / commissioning (optional)')}
      {rows('freight', 'Freight (optional)')}

      <div className="card" style={{ position: 'sticky', bottom: 8, zIndex: 3, gap: 6 }}>
        <div className="row"><span>Grand total</span><b>{inr(t.grand)}</b></div>
        <div className="muted" style={{ marginTop: -4 }}>Products {inr(t.a)}{t.b > 0 ? ` + Installation ${inr(t.b)}` : ''}{t.c > 0 ? ` + Freight ${inr(t.c)}` : ''} + GST {t.rate}% {inr(t.gst)}</div>
        {msg && <p className="msg" style={{ margin: 0 }}>{msg}</p>}
        <button className="primary" disabled={busy} onClick={download}>{busy ? 'Making the PDF…' : 'Download PDF'}</button>
        {canShare && <button disabled={busy} onClick={share}>Share (WhatsApp etc.)</button>}
      </div>

      <h4 style={{ margin: '18px 0 0' }}>History</h4>
      {hist.isLoading && <p className="empty">Loading…</p>}
      {hist.error && <p className="msg">{(hist.error as any).message.includes('quote_maker_history') ? 'Run the Quote maker SQL in Supabase first (the history needs it).' : (hist.error as any).message}</p>}
      {hist.data && !hist.data.length && <p className="empty">No quotation made yet.</p>}
      {(hist.data ?? []).map((r) => <div className="card" key={r.id}>
        <div className="row"><b>{r.customer_name}{r.property_name ? ` · ${r.property_name}` : ''}</b><span className="muted">{r.pi_no}</span></div>
        <div className="muted">{fmtDate(r.quote_date)}{r.city ? ` · ${r.city}` : ''}{one(r.inquiries)?.inquiry_number ? ` · ${one(r.inquiries).inquiry_number}` : ''} · by {one(r.creator)?.employee_name ?? '—'}</div>
        <div className="muted">{r.summary}</div>
        <button type="button" className="link" onClick={() => again(r)}>Make another like this</button>
      </div>)}
    </section>
  )
}
