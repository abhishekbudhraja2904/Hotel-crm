import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'
// Inventory: for whom is this product blocked? Confirmed orders not yet fully dispatched, with how many each still needs.
const one = (x: any) => (Array.isArray(x) ? x[0] : x)
const n = (v: any) => String(Math.round(Number(v ?? 0) * 100) / 100)
export default function BlockedFor({ ids, hand }: { ids: string[]; hand: Map<string, string> }) {
  const qc = useQueryClient(), [open, setOpen] = useState<string | null>(null), [vals, setVals] = useState<Record<string, string>>({}), [msg, setMsg] = useState(''), [busy, setBusy] = useState(false)
  const done = (m = '') => { setMsg(m); setOpen(null); qc.invalidateQueries({ queryKey: ['inventory'] }); qc.invalidateQueries({ queryKey: ['inquiries'] }); qc.invalidateQueries({ queryKey: ['dispatch'] }) }
  async function saveQty(o: any) {
    setBusy(true); setMsg('')
    for (const it of o.items) { const raw = vals[o.inq.id + '|' + it.product_id]; if (raw === undefined || raw === '' || Number(raw) === it.left) continue
      const { error } = await supabase.rpc('set_blocked_qty', { p_inq: o.inq.id, p_product: it.product_id, p_blocked: Number(raw) }); if (error) { setBusy(false); return setMsg(error.message) } }
    setBusy(false); done()
  }
  async function markSent(o: any) {
    if (!confirm('Mark ' + (one(o.inq.customers)?.customer_name ?? 'this order') + ' as dispatched? All its items stop being blocked. Store stock count is NOT changed (use Fix total count if needed).')) return
    setBusy(true); const { error } = await supabase.rpc('admin_mark_dispatched', { p_inq: o.inq.id }); setBusy(false); error ? setMsg(error.message) : done()
  }
  const q = useQuery({ queryKey: ['inventory', 'blocked-for', ids.join(',')], queryFn: async () => {
    const [it, sent, rel] = await Promise.all([
      supabase.from('inquiry_items').select('inquiry_id,product_id,product_name_snapshot,quantity,inquiries!inner(id,inquiry_number,packing_no,sales_stage,dispatched_at,archived_at,customers(customer_name,city),assigned:employees!assigned_to(employee_name))')
        .in('product_id', ids).eq('inquiries.sales_stage', 'Order Confirmed').is('inquiries.dispatched_at', null).is('inquiries.archived_at', null),
      supabase.from('dispatch_part_items').select('product_id,quantity,dispatch_parts!inner(inquiry_id,status)').in('product_id', ids).eq('dispatch_parts.status', 'dispatched'),
      supabase.from('stock_release').select('inquiry_id,product_id,qty').in('product_id', ids),
    ])
    if (it.error) throw it.error
    const gone = new Map<string, number>()
    for (const s of (sent.data ?? []) as any[]) { const k = one(s.dispatch_parts).inquiry_id + '|' + s.product_id; gone.set(k, (gone.get(k) ?? 0) + Number(s.quantity)) }
    const rl = new Map<string, number>(); for (const x of (rel.data ?? []) as any[]) rl.set(x.inquiry_id + '|' + x.product_id, Number(x.qty))
    const byOrder = new Map<string, any>()
    for (const r of it.data as any[]) {
      const k = r.inquiry_id + '|' + r.product_id
      const base = Number(r.quantity) - (gone.get(k) ?? 0); if (base <= 0) continue
      gone.set(k, Math.max(0, (gone.get(k) ?? 0) - Number(r.quantity)))
      const left = Math.max(0, base - (rl.get(k) ?? 0)); if (left <= 0) continue
      const o = byOrder.get(r.inquiry_id) ?? { inq: one(r.inquiries), total: 0, parts: new Map<string, number>(), items: [] as any[] }
      o.items.push({ product_id: r.product_id, name: r.product_name_snapshot, left, base })
      o.total += left; const h = hand.get(r.product_id) ?? ''; o.parts.set(h, (o.parts.get(h) ?? 0) + left); byOrder.set(r.inquiry_id, o)
    }
    return [...byOrder.values()].sort((a, b) => b.total - a.total)
  } })
  return <div onClick={(e) => e.stopPropagation()} style={{ borderTop: '1px solid var(--line)', marginTop: 8, paddingTop: 8, display: 'grid', gap: 6 }}>
    <b>Blocked for</b>
    {q.isLoading && <div className="muted">Loading…</div>}
    {q.error && <div className="msg">{(q.error as any).message}</div>}
    {q.data && !q.data.length && <div className="muted">No open orders found.</div>}
    {msg && <div className="msg">{msg}</div>}
    {q.data?.map((o: any) => { const c = one(o.inq.customers), lr = [...o.parts.entries()].filter(([h]: any) => h), isOpen = open === o.inq.id
      return <div key={o.inq.id}><div className="row" style={{ alignItems: 'flex-start', cursor: 'pointer' }} onClick={() => { setOpen(isOpen ? null : o.inq.id); setMsg('') }}>
        <div style={{ minWidth: 0 }}><b>{c?.customer_name ?? 'Customer'}</b>{c?.city ? ` · ${c.city}` : ''}
          <div className="muted">{o.inq.inquiry_number}{o.inq.packing_no ? ` · packing no. ${o.inq.packing_no}` : ''}{one(o.inq.assigned)?.employee_name ? ` · Sales: ${one(o.inq.assigned).employee_name}` : ''}</div></div>
        <div style={{ textAlign: 'right', whiteSpace: 'nowrap' }}><b>{n(o.total)}</b>{lr.length > 0 && <div className="muted">{lr.map(([h, v]: any) => `${n(v)} ${h}`).join(' · ')}</div>}</div>
      </div>
      {isOpen && <div style={{ background: 'var(--paper, #fff)', border: '1px solid var(--line)', borderRadius: 10, padding: 10, marginTop: 6, display: 'grid', gap: 8 }}>
        <b>Change what this client blocks</b>
        {o.items.map((it: any) => { const k = o.inq.id + '|' + it.product_id
          return <label key={k} style={{ display: 'grid', gap: 4 }}><span>{it.name}{hand.get(it.product_id) && !String(it.name).includes(hand.get(it.product_id)!) ? ` (${hand.get(it.product_id)})` : ''} <span className="muted">· order still needs {n(it.base)}</span></span>
            <input type="number" min={0} max={it.base} inputMode="decimal" value={vals[k] ?? String(it.left)} onChange={(e) => setVals({ ...vals, [k]: e.target.value })} style={{ fontSize: 20 }} /></label> })}
        <div className="muted" style={{ fontSize: 13 }}>Type 0 to stop blocking that item.</div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button className="primary" disabled={busy} onClick={() => saveQty(o)}>Save quantity</button>
          <button disabled={busy} onClick={() => markSent(o)}>✓ Mark as dispatched</button>
          <button disabled={busy} onClick={() => setOpen(null)}>Close</button></div>
      </div>}</div> })}
  </div>
}
