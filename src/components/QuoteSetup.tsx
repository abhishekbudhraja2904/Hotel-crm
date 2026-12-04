import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { saveSetting } from '../lib/settings'
import { standardTemplate, termsFor, type QTemplate } from '../lib/quoteTemplate'
import type { QItem, QRow } from '../lib/quotePdf'

// Admin only: the wording that goes on every quotation. Everyone else only picks products, quantities and prices.
const chk: React.CSSProperties = { display: 'flex', flexDirection: 'row', alignItems: 'center', gap: 8, textTransform: 'none', letterSpacing: 0, fontFamily: 'inherit', fontSize: 14, color: 'inherit' }
export default function QuoteSetup({ me, tpl }: { me: any; tpl: QTemplate }) {
  const qc = useQueryClient()
  const [t, setT] = useState<QTemplate>(() => JSON.parse(JSON.stringify(tpl))), [msg, setMsg] = useState(''), [busy, setBusy] = useState(false)
  const item = (id: string, p: Partial<QItem>) => setT((x) => ({ ...x, items: x.items.map((i) => (i.id === id ? { ...i, ...p } : i)) }))
  const row = (k: 'install' | 'freight', id: string, p: Partial<QRow>) => setT((x) => ({ ...x, [k]: x[k].map((r) => (r.id === id ? { ...r, ...p } : r)) }))
  async function save() {
    setBusy(true); setMsg('')
    const clean = { ...t, payTerms: termsFor(t.advancePct), items: t.items.map(({ list, special, ...r }) => r), notes: t.notes.map((n) => n.trim()).filter(Boolean), remarks: t.remarks.map((n) => n.trim()).filter(Boolean) }
    const e = await saveSetting('quoteTemplate', clean, me.id)
    setBusy(false); setMsg(e ?? 'Saved. Everyone now makes quotations with this wording.'); if (!e) qc.invalidateQueries({ queryKey: ['quote-template'] })
  }
  const rows = (k: 'install' | 'freight', title: string) => <>
    <h4 style={{ margin: '14px 0 0' }}>{title}</h4>
    {t[k].map((r) => <div className="card" key={r.id}>
      <label>Name<input value={r.label} onChange={(e) => row(k, r.id, { label: e.target.value })} /></label>
      <label>Details under it (one per line)<textarea rows={3} value={r.lines.join('\n')} onChange={(e) => row(k, r.id, { lines: e.target.value.split('\n') })} /></label>
      <label>Shown against it (people can change this per quotation)<input value={r.value} onChange={(e) => row(k, r.id, { value: e.target.value })} /></label>
      <label style={chk}><input type="checkbox" style={{ width: 18, height: 18, padding: 0 }} checked={r.on} onChange={(e) => row(k, r.id, { on: e.target.checked })} />Included by default</label>
      <button type="button" className="link" onClick={() => setT((x) => ({ ...x, [k]: x[k].filter((y) => y.id !== r.id) }))}>Remove</button>
    </div>)}
    <button type="button" className="link" onClick={() => setT((x) => ({ ...x, [k]: [...x[k], { id: 'r' + Date.now(), on: true, label: '', lines: [], value: '' }] }))}>+ Add</button>
  </>
  return <section>
    <h3>Quotation setup</h3>
    <p className="muted" style={{ margin: 0 }}>You set the wording once here. Everyone else only picks products, types quantities and prices, and ticks the extras.</p>
    <h4 style={{ margin: '14px 0 0' }}>Products</h4>
    {t.items.map((i) => <div className="card" key={i.id}>
      <label>Product name<input value={i.name} onChange={(e) => item(i.id, { name: e.target.value })} /></label>
      <label>Description lines (one per line)<textarea rows={6} value={i.lines.join('\n')} onChange={(e) => item(i.id, { lines: e.target.value.split('\n') })} /></label>
      <label>HSN code<input value={i.hsn} onChange={(e) => item(i.id, { hsn: e.target.value })} /></label>
      <label>Small note under the price<input value={i.note} onChange={(e) => item(i.id, { note: e.target.value })} /></label>
      <label>Usual quantity (people can change it)<input inputMode="decimal" value={i.qty} onChange={(e) => item(i.id, { qty: e.target.value })} /></label>
      <label style={chk}><input type="checkbox" style={{ width: 18, height: 18, padding: 0 }} checked={i.free} onChange={(e) => item(i.id, { free: e.target.checked })} />Free by default (shows FREE)</label>
      <label style={chk}><input type="checkbox" style={{ width: 18, height: 18, padding: 0 }} checked={i.on} onChange={(e) => item(i.id, { on: e.target.checked })} />Included by default</label>
      <button type="button" className="link" onClick={() => setT((x) => ({ ...x, items: x.items.filter((y) => y.id !== i.id) }))}>Remove this product</button>
    </div>)}
    <button type="button" className="link" onClick={() => setT((x) => ({ ...x, items: [...x.items, { id: 'p' + Date.now(), on: true, name: '', lines: [], hsn: '', note: '', qty: '', list: '', special: '', free: false }] }))}>+ Add a product</button>
    <p className="muted" style={{ margin: '14px 0 0' }}>Extras are optional on every quotation. “Included by default” decides whether they start ticked.</p>
    {rows('install', 'Extras: installation')}
    {rows('freight', 'Extras: freight')}
    <h4 style={{ margin: '14px 0 0' }}>Notes, GST and terms</h4>
    <div className="card">
      <label>Notes (one per line)<textarea rows={6} value={t.notes.join('\n')} onChange={(e) => setT({ ...t, notes: e.target.value.split('\n') })} /></label>
      <label>Remarks (one per line)<textarea rows={3} value={t.remarks.join('\n')} onChange={(e) => setT({ ...t, remarks: e.target.value.split('\n') })} /></label>
      <label>GST %<input inputMode="decimal" value={t.gstRate} onChange={(e) => setT({ ...t, gstRate: e.target.value })} /></label>
      <label>Advance payment (%) asked before delivery<input inputMode="decimal" value={t.advancePct} onChange={(e) => setT({ ...t, advancePct: e.target.value })} /></label>
      <p className="muted" style={{ margin: 0 }}>Prints as “{termsFor(t.advancePct)}” under Payment Terms, and in the declaration at the bottom.</p>
    </div>
    {msg && <p className="msg">{msg}</p>}
    <div className="card" style={{ position: 'sticky', bottom: 8, zIndex: 3, gap: 6 }}>
      <button className="primary" disabled={busy} onClick={save}>{busy ? 'Saving…' : 'Save for everyone'}</button>
      <button type="button" className="link" onClick={() => { if (confirm('Go back to the standard OFORT wording? Nothing is saved until you press Save.')) setT(standardTemplate()) }}>Reset to the standard OFORT wording</button>
    </div>
  </section>
}
