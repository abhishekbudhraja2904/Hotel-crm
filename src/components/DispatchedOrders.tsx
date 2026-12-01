import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'
import { fmtDate } from '../lib/dates'
import { fullySent, lastSent } from '../lib/dispatched'
import InquiryBar, { useMoney } from './Progress'
import Dispatch from './Dispatch'

const one = (x: any) => (Array.isArray(x) ? x[0] : x)
const n = (x: any) => Number(x ?? 0).toLocaleString('en-IN')

// Confirmed orders that have been fully dispatched. They move here from the board once the last part goes out.
export default function DispatchedOrders({ me }: { me: any }) {
  const money = useMoney(), [open, setOpen] = useState<any>(null), [q, setQ] = useState('')
  const rows = useQuery({ queryKey: ['inquiries', 'dispatched-orders'], refetchInterval: 60000, queryFn: async () => {
    const { data, error } = await supabase.from('inquiries')
      .select('id,inquiry_number,sales_stage,dispatched_at,packing_no,customers(customer_name,city,phone_number),assigned:employees!assigned_to(employee_name),inquiry_items(product_name_snapshot,quantity,unit),dispatch_parts(part_no,status,sent_at,courier_name,docket_no,dispatch_part_items(product_name,quantity))')
      .eq('sales_stage', 'Order Confirmed').is('archived_at', null).order('updated_at', { ascending: false }).limit(1000)
    if (error) throw error; return (data as any[]).filter(fullySent).sort((a, b) => lastSent(b).localeCompare(lastSent(a))) } })
  const s = q.trim().toLowerCase()
  const list = (rows.data ?? []).filter((r) => !s || JSON.stringify([r.inquiry_number, one(r.customers)?.customer_name, one(r.customers)?.city, r.packing_no, (r.dispatch_parts ?? []).map((p: any) => [p.courier_name, p.docket_no])]).toLowerCase().includes(s))
  return <section style={{ display: 'grid', gap: 8 }}>
    <h3 style={{ margin: 0 }}>Dispatched orders ({list.length})</h3>
    <div className="muted">Confirmed orders that have been fully dispatched, newest first. Tap an order to open its dispatch window.</div>
    <input placeholder="Search customer, city, inquiry, packing number, courier or docket" value={q} onChange={(e) => setQ(e.target.value)} />
    {rows.isLoading && <p className="empty">Loading…</p>}
    {rows.error && <p className="msg">{(rows.error as any).message}</p>}
    {rows.data && !list.length && <p className="empty">No dispatched orders yet.</p>}
    {list.map((r) => { const c = one(r.customers), ps = [...(r.dispatch_parts ?? [])].filter((p: any) => p.status === 'dispatched').sort((a: any, b: any) => a.part_no - b.part_no), last = lastSent(r)
      return <div key={r.id} className="card" style={{ borderLeftColor: '#3f6b4a', cursor: 'pointer' }} onClick={() => setOpen(r)}>
        <div className="row"><b>{r.inquiry_number}</b><span className="muted">Packing no. <b>{r.packing_no ?? '—'}</b></span></div>
        <div><b>{c?.customer_name}</b>{c?.city ? ` · ${c.city}` : ''}</div>
        {(r.inquiry_items ?? []).map((i: any, x: number) => <div key={x}>{n(i.quantity)}{i.unit ? ` ${i.unit}` : ''} × {i.product_name_snapshot}</div>)}
        <div style={{ color: '#3f6b4a', fontWeight: 600 }}>✓ Dispatched{last ? ` ${fmtDate(String(last).slice(0, 10))}` : ''}</div>
        {ps.map((p: any) => <div key={p.part_no} className="muted">Part {p.part_no} · {p.sent_at ? fmtDate(String(p.sent_at).slice(0, 10)) : ''}{p.courier_name ? ` · ${p.courier_name}` : ''}{p.docket_no ? ` · ${p.docket_no}` : ''}</div>)}
        <InquiryBar r={r} stages={[]} money={money.data} />
      </div> })}
    {open && <Dispatch me={me} inquiry={open} onClose={() => setOpen(null)} />}
  </section>
}
