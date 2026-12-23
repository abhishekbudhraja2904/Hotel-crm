import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'
import { fmtDateTime } from '../lib/dates'
import InquiryBar, { useMoney } from './Progress'
import Dispatch from './Dispatch'
import { fullySent } from '../lib/dispatched'

const one = (x: any) => (Array.isArray(x) ? x[0] : x)
const n = (x: any) => Number(x ?? 0).toLocaleString('en-IN')

// Read-only view for sales: where each confirmed order of theirs is in packing and dispatch. Tap a card for the full Dispatch window.
export default function SalesPacking({ me }: { me: any }) {
  const money = useMoney(), [open, setOpen] = useState<any>(null), [q, setQ] = useState('')
  const rows = useQuery({ queryKey: ['inquiries', 'sales-packing'], refetchInterval: 30000, queryFn: async () => {
    const { data, error } = await supabase.from('inquiries')
      .select('id,inquiry_number,sales_stage,dispatched_at,packing_no,packer_id,packer2_id,packed_at,packer_assigned_at,customers(customer_name,city,phone_number),inquiry_items(product_name_snapshot,quantity,unit),dispatch_parts(status,sent_at,dispatch_part_items(product_name,quantity))')
      .eq('sales_stage', 'Order Confirmed').is('dispatched_at', null).is('archived_at', null).order('created_at', { ascending: false }).limit(200)
    if (error) throw error; return (data as any[]).filter((r) => !fullySent(r)) } })
  const emps = useQuery({ queryKey: ['employees', 'names'], queryFn: async () => new Map<string, string>(((await supabase.from('employees').select('id,employee_name')).data ?? []).map((e: any) => [e.id, e.employee_name] as [string, string])) })
  const state = (r: any) => {
    const parts = r.dispatch_parts ?? [], sent = parts.filter((p: any) => p.status === 'dispatched').length, ready = parts.filter((p: any) => p.status === 'ready').length
    if (!r.packer_id) return { k: 'wait', t: 'Packing not assigned yet', c: '#9b3b30' }
    if (!r.packed_at) return { k: 'pack', t: `Being packed by ${emps.data?.get(r.packer_id) ?? 'the packer'}${r.packer2_id ? ' and ' + (emps.data?.get(r.packer2_id) ?? 'a second packer') : ''}`, c: '#8A6F52' }
    if (ready) return { k: 'ready', t: 'Packed. Ready, the store is collecting', c: '#3f6b4a' }
    if (sent) return { k: 'part', t: `Packed. ${sent} part${sent > 1 ? 's' : ''} dispatched, more to send`, c: '#3f6b4a' }
    return { k: 'packed', t: 'Packed. Waiting to be dispatched', c: '#3f6b4a' }
  }
  const list = (rows.data ?? []).filter((r) => !q || JSON.stringify([r.inquiry_number, one(r.customers)?.customer_name, one(r.customers)?.city, r.packing_no]).toLowerCase().includes(q.toLowerCase()))
  return <section>
    <h3>Packing ({list.length})</h3>
    <div className="muted">Your confirmed orders that are not fully dispatched yet. Tap an order to open its dispatch window.</div>
    <input placeholder="Search customer, city, inquiry or packing number" value={q} onChange={(e) => setQ(e.target.value)} />
    {rows.isLoading && <p className="empty">Loading…</p>}
    {rows.data && !list.length && <p className="empty">Nothing waiting to be packed or dispatched.</p>}
    {list.map((r) => { const c = one(r.customers), s = state(r); return (
      <div key={r.id} className="card" style={{ borderLeftColor: s.c, cursor: 'pointer' }} onClick={() => setOpen(r)}>
        <div className="row"><b>{r.inquiry_number}</b><span className="muted">Packing no. <b>{r.packing_no ?? '—'}</b></span></div>
        <div><b>{c?.customer_name}</b>{c?.city ? ` · ${c.city}` : ''}</div>
        {(r.inquiry_items ?? []).map((i: any, x: number) => <div key={x}>{n(i.quantity)}{i.unit ? ` ${i.unit}` : ''} × {i.product_name_snapshot}</div>)}
        <div style={{ color: s.c, fontWeight: 600 }}>{s.t}{r.packed_at ? <span className="muted" style={{ fontWeight: 400 }}> · {fmtDateTime(r.packed_at)}</span> : null}</div>
        <InquiryBar r={r} stages={[]} money={money.data} />
      </div>) })}
    {open && <Dispatch me={me} inquiry={open} onClose={() => setOpen(null)} />}
  </section>
}
