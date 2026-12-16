import { useMemo, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import Sel from './Sel'
import { supabase } from '../lib/supabase'
import { saveSetting } from '../lib/settings'
import { inr, num } from '../lib/quotePdf'
import { useQuoteTemplate } from '../lib/quoteTemplate'
import { makePartsPdf } from '../lib/partsPdf'
import { fmtDate, isoDate } from '../lib/dates'
import { defaultParts, normParts, type Part } from '../lib/partsDefaults'

export function useParts() {
  return useQuery({ queryKey: ['parts-list'], queryFn: async () => {
    const { data } = await supabase.from('org_settings').select('value').eq('key', 'partsList').maybeSingle()
    return normParts(data?.value) } })
}

const stepBtn: React.CSSProperties = { width: 40, height: 40, padding: 0, fontSize: 20, lineHeight: 1 }

// A very simple estimate of spare-parts cost: tap + on the parts that are needed, see the total. Nothing is saved.
export default function PartsEstimate({ me }: { me: any }) {
  const q = useParts(), [edit, setEdit] = useState(false)
  if (q.isLoading) return <p className="empty">Loading…</p>
  const parts = q.data ?? defaultParts()
  return <div>
    {me.role === 'admin' && <div className="bar" style={{ marginBottom: 8 }}><button className={!edit ? 'primary' : ''} onClick={() => setEdit(false)}>Make an estimate</button><button className={edit ? 'primary' : ''} onClick={() => setEdit(true)}>Parts price list</button></div>}
    {edit && me.role === 'admin' ? <PartsList me={me} parts={parts} /> : <Estimate parts={parts} />}
  </div>
}

function Estimate({ parts }: { parts: Part[] }) {
  const [qty, setQty] = useState<Record<string, number>>({}), [room, setRoom] = useState<Record<string, string>>({}), [typed, setTyped] = useState<Record<string, string>>({}), [find, setFind] = useState('')
  // customers come through inquiries (every role that can open this page can see its inquiries), one entry per customer
  const cust = useQuery({ queryKey: ['parts-customers'], queryFn: async () => {
    const { data, error } = await supabase.from('inquiries').select('customer_id,customers(customer_name,phone_number,city)').order('created_at', { ascending: false }).limit(1500)
    if (error) throw error
    const seen = new Map<string, any>()
    for (const r of (data ?? []) as any[]) { const c = Array.isArray(r.customers) ? r.customers[0] : r.customers; if (r.customer_id && c?.customer_name && !seen.has(r.customer_id)) seen.set(r.customer_id, { id: r.customer_id, customer_name: c.customer_name, phone: c.phone_number, city: c.city }) }
    return [...seen.values()].sort((x, y) => x.customer_name.localeCompare(y.customer_name))
  } })
  const [pick, setPick] = useState(''), [who, setWho] = useState(''), [phone, setPhone] = useState(''), [city, setCity] = useState(''), [extraName, setExtraName] = useState(''), [extra, setExtra] = useState(''), [msg, setMsg] = useState('')
  const price = (p: Part) => (typed[p.id] !== undefined ? num(typed[p.id]) : p.price ?? 0)
  const set = (id: string, n: number) => setQty((x) => ({ ...x, [id]: Math.max(0, Math.min(999, n)) }))
  const lines = useMemo(() => parts.filter((p) => (qty[p.id] ?? 0) > 0).map((p) => ({ p, n: qty[p.id], amt: price(p) * qty[p.id] })), [parts, qty, typed]) // eslint-disable-line
  const extraAmt = num(extra)
  const tpl = useQuoteTemplate(), rate = num(tpl.data?.gstRate ?? '18') || 0
  const sub = lines.reduce((s, l) => s + l.amt, 0) + extraAmt, gst = Math.round(sub * rate) / 100, total = sub + gst
  const shown = parts.filter((p) => p.name.toLowerCase().includes(find.trim().toLowerCase()))
  const text = () => {
    const out = ['Spare parts estimate']
    if (who.trim()) out.push(`For: ${[who.trim(), phone.trim() && `Ph: ${phone.trim()}`, city.trim()].filter(Boolean).join(', ')}`)
    out.push('', ...lines.map((l) => `${l.p.name} (Room ${(room[l.p.id] ?? '').trim()}) - ${l.n} x ${inr(price(l.p))} = Rs ${inr(l.amt)}`))
    if (extraAmt > 0) out.push(`${extraName.trim() || 'Other charges'} = Rs ${inr(extraAmt)}`)
    out.push('', `Total: Rs ${inr(sub)}`, `GST ${rate}%: Rs ${inr(gst)}`, `Estimated total (with GST): Rs ${inr(total)}`, '(Estimate only)')
    return out.join('\n')
  }
  const [busy, setBusy] = useState(false)
  async function build() {
    const r = await fetch('/quote/letterhead.png'), lh = r.ok ? new Uint8Array(await r.arrayBuffer()) : undefined
    const bytes = await makePartsPdf({ date: fmtDate(isoDate()), who, phone, city, lines: lines.map((l) => ({ name: l.p.name, room: (room[l.p.id] ?? '').trim(), qty: l.n, rate: price(l.p), amount: l.amt })), extraName, extra: extraAmt, sub, rate, gst, total }, lh)
    const name = `Spare-parts-estimate${who.trim() ? '_' + who.trim().replace(/[^\w-]+/g, '_') : ''}.pdf`
    return { blob: new Blob([bytes as BlobPart], { type: 'application/pdf' }), name }
  }
  const noPrice = lines.filter((l) => !(price(l.p) > 0))
  const noRoom = lines.filter((l) => !(room[l.p.id] ?? '').trim())
  const missing = () => noRoom.length ? `Type the room number for ${noRoom.map((l) => l.p.name).join(', ')}.` : noPrice.length ? `Type the price for ${noPrice.map((l) => l.p.name).join(', ')}. It is not in the total yet.` : (!who.trim() ? 'Please enter the customer name.' : !phone.trim() ? 'Please enter the customer phone number.' : !city.trim() ? 'Please enter the city.' : '')
  const qc = useQueryClient()
  async function record() {
    const rm = (l: { p: Part }) => (room[l.p.id] ?? '').trim()
    const details = { date: fmtDate(isoDate()), who, phone, city, extraName, extra: extraAmt, sub, rate, gst, total, lines: lines.map((l) => ({ pid: l.p.id, name: l.p.name, room: rm(l), qty: l.n, rate: price(l.p), amount: l.amt })) }
    const summary = lines.map((l) => `${l.p.name} × ${l.n} (Room ${rm(l)})`).join('; ') + (extraAmt > 0 ? `; ${extraName.trim() || 'Other charges'}` : '')
    const { error } = await supabase.rpc('save_parts_estimate', { p_customer: who.trim(), p_phone: phone.trim(), p_city: city.trim(), p_total: total, p_summary: summary, p_details: details })
    if (!error) qc.invalidateQueries({ queryKey: ['parts-history'] })
  }
  async function download() {
    const m = missing(); if (m) return setMsg(m)
    setBusy(true); setMsg('')
    try { const f = await build(); const a = document.createElement('a'); a.href = URL.createObjectURL(f.blob); a.download = f.name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); record(); setTyped({}); setMsg(`Downloaded ${f.name}. Look in your Downloads folder. Prices are back to the list prices.`) } catch (x: any) { setMsg('Could not make the PDF: ' + (x?.message ?? x)) }
    setBusy(false)
  }
  async function share() {
    const m = missing(); if (m) return setMsg(m)
    setMsg('')
    try {
      const f = await build(), file = new File([f.blob], f.name, { type: 'application/pdf' })
      if ((navigator as any).canShare?.({ files: [file] })) { await (navigator as any).share({ files: [file], title: f.name }); record(); setTyped({}); return }
      if ((navigator as any).share) { await (navigator as any).share({ text: text() }); record(); setTyped({}); return }
    } catch (x: any) { if (x?.name === 'AbortError') return }
    try { await navigator.clipboard.writeText(text()); record(); setMsg('Copied. Paste it in WhatsApp.') } catch { setMsg('Could not share from here. Use Download PDF.') }
  }
  const clear = () => { setQty({}); setRoom({}); setTyped({}); setExtra(''); setExtraName(''); setWho(''); setPhone(''); setCity(''); setPick(''); setMsg('') }
  return <div style={{ display: 'grid', gap: 10 }}>
    <div className="card"><b>Spare parts estimate</b><span className="muted">Tap + on each part that is needed. The total is only an estimate. Type the room number for every part you choose; it is kept in the history below.</span>
      <label>Find a customer (type to search){cust.isError && <span className="msg">Could not load the customer list. Type the name below.</span>}<Sel value={pick} onChange={(e) => { const c = (cust.data ?? []).find((x) => x.id === e.target.value); setPick(e.target.value); setWho(c?.customer_name ?? ''); setPhone(c?.phone ?? ''); setCity(c?.city ?? '') }}><option value="">Not chosen</option>{(cust.data ?? []).map((c) => <option key={c.id} value={c.id}>{c.customer_name}{c.city ? ` · ${c.city}` : ''}</option>)}</Sel></label>
      <label>Customer name *<input value={who} onChange={(e) => { setWho(e.target.value); setPick('') }} placeholder="Or type a name" /></label>
      <label>Phone number *<input inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} /></label>
      <label>City *<input value={city} onChange={(e) => setCity(e.target.value)} /></label>
      <input value={find} onChange={(e) => setFind(e.target.value)} placeholder="Search a part…" />
    </div>
    {shown.map((p) => { const n = qty[p.id] ?? 0, unset = p.price == null; return <div className="card" key={p.id} style={{ borderColor: n > 0 ? 'var(--accent)' : undefined }}>
      <div className="row" style={{ alignItems: 'center', gap: 8 }}>
        <div style={{ minWidth: 0, flex: 1 }}><b>{p.name}</b><div className="muted">{unset && typed[p.id] === undefined ? 'Price varies' : `₹${inr(price(p))} each`}</div></div>
        <button type="button" style={stepBtn} aria-label={`Less ${p.name}`} onClick={() => set(p.id, n - 1)} disabled={n === 0}>−</button>
        <input inputMode="numeric" aria-label={`Quantity of ${p.name}`} style={{ width: 52, textAlign: 'center', padding: '8px 2px' }} value={n || ''} placeholder="0" onChange={(e) => set(p.id, parseInt(e.target.value.replace(/\D/g, '')) || 0)} />
        <button type="button" className="primary" style={stepBtn} aria-label={`More ${p.name}`} onClick={() => set(p.id, n + 1)}>+</button>
      </div>
      {n > 0 && <label style={{ fontSize: 18, textTransform: 'none', letterSpacing: 0 }}>Room number(s) *<input value={room[p.id] ?? ''} onChange={(e) => setRoom((x) => ({ ...x, [p.id]: e.target.value }))} placeholder="e.g. 101, 102, 205" style={{ width: '100%', boxSizing: 'border-box', fontSize: 34, fontWeight: 700, padding: '12px 10px', textAlign: 'center', borderRadius: 14, borderColor: (room[p.id] ?? '').trim() ? undefined : '#c0392b' }} /></label>}
      {n > 0 && <label>Price of one (₹){!unset && <span className="muted"> · from list, you can change it</span>}<input inputMode="decimal" value={typed[p.id] ?? (p.price == null ? '' : String(p.price))} onChange={(e) => setTyped((x) => ({ ...x, [p.id]: e.target.value }))} placeholder="Type the price" /></label>}
      {n > 0 && <div className="muted">{n} × ₹{inr(price(p))} = <b>₹{inr(price(p) * n)}</b></div>}
    </div> })}
    {!shown.length && <p className="empty">No part with that name.</p>}
    <div className="card"><b>Anything else (optional)</b>
      <label>What for<input value={extraName} onChange={(e) => setExtraName(e.target.value)} placeholder="e.g. Courier, visit charge" /></label>
      <label>Amount (₹)<input inputMode="decimal" value={extra} onChange={(e) => setExtra(e.target.value)} placeholder="0" /></label>
    </div>
    <div className="card" style={{ position: 'sticky', bottom: 8, zIndex: 3, gap: 6 }}>
      <div className="row"><span className="muted">Parts{lines.length ? ` (${lines.length})` : ''}{extraAmt > 0 ? ' + other' : ''}</span><span>₹{inr(sub)}</span></div>
      <div className="row"><span className="muted">GST {rate}%</span><span>₹{inr(gst)}</span></div>
      <div className="row"><b>Estimated total (with GST)</b><b style={{ fontSize: 20 }}>₹{inr(total)}</b></div>
      {noRoom.length > 0 && <p className="msg" style={{ margin: 0 }}>Type the room number for {noRoom.map((l) => l.p.name).join(', ')}.</p>}
      {noPrice.length > 0 && <p className="msg" style={{ margin: 0 }}>Type the price for {noPrice.map((l) => l.p.name).join(', ')}. It is not in the total yet.</p>}
      {msg && <p className="msg" style={{ margin: 0 }}>{msg}</p>}
      <div className="bar"><button className="primary" disabled={busy || noRoom.length > 0 || (!lines.length && !extraAmt)} onClick={download}>{busy ? 'Making PDF…' : 'Download PDF'}</button><button disabled={busy || noRoom.length > 0 || (!lines.length && !extraAmt)} onClick={share}>Share</button><button onClick={clear} disabled={!lines.length && !extraAmt && !who}>Clear</button></div>
    </div>
    <History onAgain={(h) => {
      const q: Record<string, number> = {}, r: Record<string, string> = {}, t: Record<string, string> = {}
      for (const l of h.details?.lines ?? []) { const pt = parts.find((x) => x.id === l.pid) ?? parts.find((x) => x.name === l.name); if (pt) { q[pt.id] = l.qty; r[pt.id] = l.room ?? ''; t[pt.id] = String(l.rate) } }
      setQty(q); setRoom(r); setTyped(t); setWho(h.customer_name ?? ''); setPhone(h.phone ?? ''); setCity(h.city ?? ''); setPick(''); setExtraName(h.details?.extraName ?? ''); setExtra(h.details?.extra ? String(h.details.extra) : '')
      setMsg('Filled from the earlier estimate. Check the room numbers and prices, then download.'); window.scrollTo({ top: 0, behavior: 'smooth' })
    }} />
  </div>
}

function History({ onAgain }: { onAgain: (h: any) => void }) {
  const q = useQuery({ queryKey: ['parts-history'], queryFn: async () => {
    const { data, error } = await supabase.from('parts_estimate_history').select('id,created_at,customer_name,phone,city,total,summary,details,creator:created_by(employee_name)').order('created_at', { ascending: false }).limit(200)
    if (error) throw error; return data as any[]
  } })
  const [busy, setBusy] = useState('')
  async function again(h: any) {
    setBusy(h.id)
    try {
      const r = await fetch('/quote/letterhead.png'), lh = r.ok ? new Uint8Array(await r.arrayBuffer()) : undefined, d = h.details
      const bytes = await makePartsPdf({ date: d.date, who: d.who ?? '', phone: d.phone ?? '', city: d.city ?? '', lines: d.lines, extraName: d.extraName ?? '', extra: d.extra ?? 0, sub: d.sub, rate: d.rate, gst: d.gst, total: d.total }, lh)
      const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([bytes as BlobPart], { type: 'application/pdf' })); a.download = `Spare-parts-estimate${h.customer_name ? '_' + h.customer_name.replace(/[^\w-]+/g, '_') : ''}.pdf`; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000)
    } catch { /* ignore */ }
    setBusy('')
  }
  const one = (x: any) => (Array.isArray(x) ? x[0] : x)
  return <div style={{ display: 'grid', gap: 8, marginTop: 14 }}>
    <h4 style={{ margin: 0 }}>History</h4>
    {q.isLoading && <p className="empty">Loading…</p>}
    {q.error && <p className="msg">{(q.error as any).message}</p>}
    {q.data && !q.data.length && <p className="empty">No estimate made yet. Each estimate you download or share is kept here.</p>}
    {(q.data ?? []).map((h) => <div className="card" key={h.id}>
      <div className="row"><b>{h.customer_name || 'No name'}</b><b>₹{inr(Number(h.total) || 0)}</b></div>
      <div className="muted">{fmtDate(String(h.created_at).slice(0, 10))}{h.city ? ` · ${h.city}` : ''}{h.phone ? ` · ${h.phone}` : ''} · by {one(h.creator)?.employee_name ?? '—'}</div>
      <div className="muted">{h.summary}</div>
      <div className="bar"><button type="button" disabled={busy === h.id} onClick={() => again(h)}>{busy === h.id ? 'Making PDF…' : 'Download PDF again'}</button><button type="button" className="link" onClick={() => onAgain(h)}>Make another like this</button></div>
    </div>)}
  </div>
}

// Admin only: change the parts and prices everyone sees.
function PartsList({ me, parts }: { me: any; parts: Part[] }) {
  const qc = useQueryClient(), [list, setList] = useState<{ id: string; name: string; price: string }[]>(() => parts.map((p) => ({ id: p.id, name: p.name, price: p.price == null ? '' : String(p.price) }))), [msg, setMsg] = useState(''), [busy, setBusy] = useState(false)
  const up = (id: string, p: Partial<{ name: string; price: string }>) => setList((x) => x.map((r) => (r.id === id ? { ...r, ...p } : r)))
  async function save() {
    setBusy(true); setMsg('')
    const clean = list.filter((r) => r.name.trim()).map((r) => ({ id: r.id, name: r.name.trim(), price: r.price.trim() === '' ? null : num(r.price) }))
    const e = await saveSetting('partsList', clean, me.id)
    setBusy(false); setMsg(e ?? 'Saved. Everyone now sees these parts and prices.'); if (!e) qc.invalidateQueries({ queryKey: ['parts-list'] })
  }
  return <div style={{ display: 'grid', gap: 10 }}>
    <div className="card"><b>Parts price list</b><span className="muted">Change a name or price, or add a part. Leave the price empty if it varies (the technician types it).</span></div>
    {list.map((r) => <div className="card" key={r.id}>
      <label>Part<input value={r.name} onChange={(e) => up(r.id, { name: e.target.value })} /></label>
      <label>Price of one (₹)<input inputMode="decimal" value={r.price} onChange={(e) => up(r.id, { price: e.target.value })} placeholder="Varies" /></label>
      <button type="button" className="link" onClick={() => setList((x) => x.filter((y) => y.id !== r.id))}>Remove</button>
    </div>)}
    <button type="button" className="link" onClick={() => setList((x) => [...x, { id: 'p' + Date.now(), name: '', price: '' }])}>+ Add a part</button>
    <div className="card" style={{ position: 'sticky', bottom: 8, zIndex: 3, gap: 6 }}>
      {msg && <p className="msg" style={{ margin: 0 }}>{msg}</p>}
      <button className="primary" disabled={busy} onClick={save}>{busy ? 'Saving…' : 'Save for everyone'}</button>
      <button type="button" className="link" onClick={() => { if (confirm('Go back to the standard price list?')) setList(defaultParts().map((p) => ({ id: p.id, name: p.name, price: p.price == null ? '' : String(p.price) }))) }}>Reset to standard list</button>
    </div>
  </div>
}
