import { useQuery } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'
import { fmtDate, fmtDateTime } from '../lib/dates'

// Admin only, read-only: what one employee currently has on their plate (packing, inquiries, follow-ups, jobs, claims, day log).
const inr = (n: any) => '₹' + Number(n ?? 0).toLocaleString('en-IN')
function Box({ title, n, children }: { title: string; n?: number; children: React.ReactNode }) {
  return <div className="card" style={{ margin: 0 }}><b>{title}{n !== undefined ? ` (${n})` : ''}</b><div style={{ display: 'grid', gap: 8, marginTop: 6 }}>{children}</div></div>
}
export default function EmployeeWork({ emp, onClose }: { emp: any; onClose: () => void }) {
  const q = useQuery({ queryKey: ['emp-work', emp.id], refetchInterval: 30000, queryFn: async () => { const { data, error } = await supabase.rpc('admin_employee_work', { emp: emp.id }); if (error) throw error; return data as any } })
  const d = q.data, att = d?.attendance
  const live = att && !att.clock_out
  const list = (a: any[]) => a ?? []
  return <div className="modal" onClick={onClose}><div className="card" onClick={(e) => e.stopPropagation()} style={{ maxHeight: '88vh', overflowY: 'auto', display: 'grid', gap: 10 }}>
    <div className="row"><h3 style={{ margin: 0 }}>{emp.employee_name}: work</h3><button className="link" onClick={onClose}>Close</button></div>
    <div className="muted">Read-only. Refreshes every 30 seconds. {d?.employee ? (d.employee.trainee_kind ? `${d.employee.trainee_kind} trainee` : d.employee.role) : ''}</div>
    {q.isLoading && <p className="empty">Loading…</p>}
    {q.error && <p className="msg">{(q.error as any).message}</p>}
    {d && <>
      <Box title="Today">
        <div>{live ? <b style={{ color: '#3f6b4a' }}>● Clocked in since {fmtDateTime(att.clock_in)}</b> : att ? <span className="muted">Last clocked in {fmtDateTime(att.clock_in)}{att.clock_out ? `, out ${fmtDateTime(att.clock_out)}` : ''}</span> : <span className="muted">No attendance yet</span>}</div>
        {att?.last_seen && <div className="muted">Last seen in the app {fmtDateTime(att.last_seen)}</div>}
        <div className="muted">{d.unread} unread notification{d.unread === 1 ? '' : 's'}</div>
      </Box>
      {list(d.packing).length > 0 && <Box title="Packing given to them" n={d.packing.length}>
        {d.packing.map((p: any, i: number) => <div key={i}><b>Packing no. {p.packing_no ?? '—'}</b> · {p.customer_name}{p.city ? `, ${p.city}` : ''}{p.two_packers ? ' · with a second packer' : ''}
          <div className="muted">{p.items}</div>
          <div style={{ color: p.packed_at ? '#3f6b4a' : '#9b3b30', fontWeight: 600 }}>{p.packed_at ? `Packed ${fmtDateTime(p.packed_at)}` : `Not packed yet${p.packer_assigned_at ? ` · given ${fmtDateTime(p.packer_assigned_at)}` : ''}`}</div></div>)}
      </Box>}
      {(list(d.installations).length + list(d.tickets).length + list(d.repairs).length) > 0 && <Box title="Open jobs" n={list(d.installations).length + list(d.tickets).length + list(d.repairs).length}>
        {d.installations.map((j: any, i: number) => <div key={'i' + i}><b>Installation</b> · {j.site_name}{j.city ? `, ${j.city}` : ''}<div className="muted">{j.what} · {j.status}</div></div>)}
        {d.tickets.map((j: any, i: number) => <div key={'t' + i}><b>Ticket S-{String(j.seq).padStart(3, '0')}</b> · {j.site_name}<div className="muted">{j.title} · {j.priority} · {j.status} · opened {fmtDate(j.opened_at)}</div></div>)}
        {d.repairs.map((j: any, i: number) => <div key={'r' + i}><b>Repair box {j.box_no}</b> · {j.customer_name}{j.city ? `, ${j.city}` : ''}<div className="muted">{j.status} · received {fmtDate(j.received_on)}</div></div>)}
      </Box>}
      {Object.keys(d.stages ?? {}).length > 0 && <Box title="Their inquiries by stage">
        <div className="muted">{Object.entries(d.stages).map(([s, n]) => `${s}: ${n}`).join(' · ')}</div>
      </Box>}
      {list(d.followups).length > 0 && <Box title="Follow-ups due or overdue" n={d.followups.length}>
        {d.followups.map((f: any, i: number) => <div key={i}><b>{f.customer_name ?? 'Customer'}</b> · {f.inquiry_number}<div style={{ color: new Date(f.scheduled_at) < new Date() ? '#9b3b30' : undefined }} className="muted">{f.followup_type} · {fmtDateTime(f.scheduled_at)}{new Date(f.scheduled_at) < new Date() ? ' · overdue' : ''}</div></div>)}
      </Box>}
      {list(d.inquiries).length > 0 && <Box title="Latest inquiries given to them" n={d.inquiries.length}>
        {d.inquiries.map((x: any, i: number) => <div key={i}><b>{x.customer_name ?? 'Customer'}</b>{x.city ? ` · ${x.city}` : ''} · {x.inquiry_number}<div className="muted">{x.sales_stage}{x.next_followup_at ? ` · next follow-up ${fmtDate(x.next_followup_at)}` : ''} · updated {fmtDate(x.updated_at)}</div></div>)}
      </Box>}
      {list(d.claims).length > 0 && <Box title="Latest conveyance and expense claims">
        {d.claims.map((c: any, i: number) => <div key={i} className="row"><span>{fmtDate(c.claim_date)} · {c.label}</span><span><b>{inr(c.amount)}</b> <span className="muted">{c.status}</span></span></div>)}
      </Box>}
      {list(d.logs).length > 0 && <Box title="Daily log (last 3 days)">
        {d.logs.map((l: any, i: number) => <div key={i}><b>{fmtDate(l.log_date)}</b><div className="muted"><b>Done:</b> {l.done_today}</div><div className="muted"><b>Next:</b> {l.next_up}</div></div>)}
      </Box>}
      {!list(d.packing).length && !list(d.installations).length && !list(d.tickets).length && !list(d.repairs).length && !list(d.inquiries).length && !list(d.followups).length && !list(d.logs).length && <p className="empty">Nothing is assigned to them right now.</p>}
    </>}
  </div></div>
}
