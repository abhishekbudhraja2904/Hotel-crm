import { useState } from 'react'
import Sel from './Sel'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'
import { inr } from '../lib/money'
import { fmtDate, isoDate } from '../lib/dates'
import { one } from '../lib/quotes'

// Conveyance (travel) claims. Technicians claim inside a work update; here they see the status of what they claimed.
// The admin approves or rejects each claim, then marks approved ones as paid.
const pill = (s: string) => (s === 'Paid' ? 'Low' : s === 'Approved' ? 'Medium' : s === 'Rejected' ? 'Urgent' : 'High')
export default function Conveyance({ me }: { me: any }) {
  const qc = useQueryClient(), isAdmin = me.role === 'admin'
  const [st, setSt] = useState(isAdmin ? 'Pending' : ''), [tech, setTech] = useState(''), [month, setMonth] = useState(isoDate().slice(0, 7))
  const [amt, setAmt] = useState<Record<string, string>>({}), [why, setWhy] = useState<Record<string, string>>({}), [pick, setPick] = useState<string[]>([]), [msg, setMsg] = useState(''), [busy, setBusy] = useState(false)
  const { data, isLoading, error } = useQuery({ queryKey: ['conveyance'], queryFn: async () => {
    const { data, error } = await supabase.from('conveyance_claims').select('id,kind,category,reason,claim_date,job_label,from_place,to_place,mode,amount,claimed_amount,status,admin_note,paid_at,created_at,employee_id,tech:employee_id(employee_name)').order('claim_date', { ascending: false }).order('created_at', { ascending: false }).limit(1000)
    if (error) throw error; return data as any[] } })
  const [adding, setAdding] = useState(false), [cat, setCat] = useState('Spare part / material'), [rsn, setRsn] = useState(''), [eamt, setEamt] = useState(''), [eday, setEday] = useState(isoDate())
  async function addOther(e: React.FormEvent) {
    e.preventDefault(); setMsg(''); setBusy(true)
    const { error } = await supabase.rpc('add_other_expense', { p_date: eday, p_category: cat, p_reason: rsn, p_amount: Number(eamt) })
    setBusy(false); if (error) return setMsg(error.message)
    setAdding(false); setRsn(''); setEamt(''); setMsg('Sent to the admin for approval.'); refresh()
  }
  const refresh = () => qc.invalidateQueries({ queryKey: ['conveyance'] })
  const techs = [...new Map((data ?? []).map((r) => [r.employee_id, one(r.tech)?.employee_name])).entries()]
  const inMonth = (data ?? []).filter((r) => !month || String(r.claim_date).startsWith(month) && (!tech || r.employee_id === tech))
  const rows = inMonth.filter((r) => !st || r.status === st)
  const sum = (s?: string) => inMonth.filter((r) => !s || r.status === s).reduce((a, r) => a + Number(r.amount), 0)

  async function decide(id: string, approve: boolean) {
    setMsg(''); setBusy(true)
    const { error } = await supabase.rpc('decide_conveyance', { p_id: id, p_approve: approve, p_amount: approve && amt[id] ? Number(amt[id]) : null, p_note: why[id] || null })
    setBusy(false); if (error) return setMsg(error.message); refresh()
  }
  async function pay() {
    if (!pick.length) return
    setBusy(true); setMsg('')
    const { error } = await supabase.rpc('pay_conveyance', { p_ids: pick })
    setBusy(false); if (error) return setMsg(error.message); setPick([]); refresh()
  }
  const byTech = [...new Map(inMonth.map((r) => [r.employee_id, one(r.tech)?.employee_name])).entries()].map(([id, n]) => ({ id, n, total: inMonth.filter((r) => r.employee_id === id && r.status !== 'Rejected').reduce((a, r) => a + Number(r.amount), 0), due: inMonth.filter((r) => r.employee_id === id && r.status === 'Approved').reduce((a, r) => a + Number(r.amount), 0) }))

  return <section>
    <h3>{isAdmin ? 'Conveyance and expense claims' : 'My conveyance and expenses'}</h3>
    {!isAdmin && <p className="muted" style={{ margin: 0 }}>Conveyance is claimed while you update a job: after you write what work was done, add where you travelled and the amount. This list shows what happened to each claim.</p>}
    {!isAdmin && (adding
      ? <form className="card" onSubmit={addOther}><b>Other expense (not for a job)</b>
          <label>Date<input type="date" value={eday} max={isoDate()} onChange={(e) => setEday(e.target.value)} /></label>
          <label>Type<Sel value={cat} onChange={(e) => setCat(e.target.value)}>{['Spare part / material', 'Courier / parcel', 'Tools', 'Food / stay', 'Other'].map((m) => <option key={m}>{m}</option>)}</Sel></label>
          <label>What was it spent on? (needed)<textarea required rows={2} value={rsn} onChange={(e) => setRsn(e.target.value)} placeholder="Example: bought a 5A fuse at Jhansi for the Siddhivinayak job" /></label>
          <label>Amount (₹)<input required inputMode="decimal" value={eamt} onChange={(e) => setEamt(e.target.value)} /></label>
          <button className="primary" disabled={busy}>Send for approval</button><button type="button" className="link" onClick={() => setAdding(false)}>Cancel</button></form>
      : <button className="primary" onClick={() => setAdding(true)}>+ Other expense (not for a job)</button>)}
    <div className="bar">
      <input type="month" value={month} onChange={(e) => setMonth(e.target.value)} aria-label="Month" />
      {isAdmin && techs.length > 1 && <Sel value={tech} onChange={(e) => setTech(e.target.value)}><option value="">All technicians</option>{techs.map(([id, n]) => <option key={id as string} value={id as string}>{n as string}</option>)}</Sel>}
      <Sel value={st} onChange={(e) => setSt(e.target.value)}><option value="">All</option>{['Pending', 'Approved', 'Paid', 'Rejected'].map((s) => <option key={s}>{s}</option>)}</Sel>
    </div>
    <div className="card" style={{ margin: 0 }}>
      <div className="row"><span>Waiting for approval</span><b>{inr(sum('Pending'))}</b></div>
      <div className="row"><span>Approved, to be paid</span><b>{inr(sum('Approved'))}</b></div>
      <div className="row"><span>Paid</span><b>{inr(sum('Paid'))}</b></div>
    </div>
    {isAdmin && byTech.length > 0 && <div className="card" style={{ margin: 0 }}><b>Per technician this month</b>{byTech.map((b) => <div className="row" key={b.id as string}><span>{b.n}</span><span>{inr(b.total)} claimed{b.due ? ` · ${inr(b.due)} to pay` : ''}</span></div>)}</div>}
    {msg && <p className="msg">{msg}</p>}
    {isLoading && <p className="empty">Loading…</p>}
    {error && <p className="msg">{(error as any).message.includes('conveyance_claims') ? 'Run the Conveyance SQL in Supabase first.' : (error as any).message}</p>}
    {data && !rows.length && <p className="empty">No claims here.</p>}
    {isAdmin && st === 'Approved' && rows.length > 0 && <div className="bar"><button onClick={() => setPick(pick.length === rows.length ? [] : rows.map((r) => r.id))}>{pick.length === rows.length ? 'Clear' : 'Select all'}</button><button className="primary" disabled={!pick.length || busy} onClick={pay}>Mark {pick.length || ''} paid</button></div>}
    {rows.map((r) => <div className="card" key={r.id}>
      <div className="row"><b>{inr(r.amount)}{Number(r.claimed_amount) !== Number(r.amount) && r.claimed_amount ? <span className="muted"> (claimed {inr(r.claimed_amount)})</span> : null}</b><span className={`pill ${pill(r.status)}`}>{r.status}</span></div>
      <div>{isAdmin && <b>{one(r.tech)?.employee_name} · </b>}{r.kind === 'Other' ? <><b>{r.category}</b> · {r.reason}</> : <>{r.from_place} → {r.to_place}{r.mode ? ` · ${r.mode}` : ''}</>}</div>
      <div className="muted">{fmtDate(r.claim_date)}{r.kind === 'Other' ? ' · not for a job' : ` · ${r.job_label}`}</div>
      {r.admin_note && <div className="muted">Admin: {r.admin_note}</div>}
      {isAdmin && st === 'Approved' && <label style={{ display: 'flex', flexDirection: 'row', alignItems: 'center', gap: 8, textTransform: 'none', letterSpacing: 0, fontFamily: 'inherit', fontSize: 14, color: 'inherit' }}><input type="checkbox" style={{ width: 18, height: 18, padding: 0 }} checked={pick.includes(r.id)} onChange={(e) => setPick(e.target.checked ? [...pick, r.id] : pick.filter((x) => x !== r.id))} />Select to pay</label>}
      {isAdmin && r.status === 'Pending' && <>
        <div className="bar"><input inputMode="decimal" placeholder={`Amount (${r.amount})`} value={amt[r.id] ?? ''} onChange={(e) => setAmt({ ...amt, [r.id]: e.target.value })} /><input placeholder="Reason (needed to reject)" value={why[r.id] ?? ''} onChange={(e) => setWhy({ ...why, [r.id]: e.target.value })} /></div>
        <div className="bar"><button className="primary" disabled={busy} onClick={() => decide(r.id, true)}>Approve</button><button disabled={busy} onClick={() => decide(r.id, false)}>Reject</button></div>
      </>}
    </div>)}
  </section>
}
