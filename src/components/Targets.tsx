import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'
import { inr } from '../lib/money'
import { isoDate } from '../lib/dates'

// Monthly sales targets. The admin sets them per person; progress is worked out from the live data; everyone sees the team board.
export const METRICS: { key: string; label: string; money: boolean }[] = [
  { key: 'order_value', label: 'Orders confirmed (₹)', money: true },
  { key: 'orders', label: 'Orders confirmed (number)', money: false },
  { key: 'payments', label: 'Payments collected (₹)', money: true },
  { key: 'quotations', label: 'Quotations made', money: false },
  { key: 'followups', label: 'Follow-ups completed', money: false },
]
const fmtN = (m: string, n: number) => (METRICS.find((x) => x.key === m)?.money ? inr(n) : String(Math.round(n)))
const first = (ym: string) => ym + '-01'
function useProgress(ym: string) {
  return useQuery({ queryKey: ['targets', ym], queryFn: async () => {
    const { data, error } = await supabase.rpc('sales_target_progress', { p_month: first(ym) }); if (error) throw error; return (data ?? []) as any[] } })
}
const daysLeft = (ym: string) => { const n = new Date(), [y, m] = ym.split('-').map(Number); if (n.getFullYear() !== y || n.getMonth() + 1 !== m) return 0; return new Date(y, m, 0).getDate() - n.getDate() + 1 }
function Bar({ pct }: { pct: number }) {
  return <div style={{ background: 'var(--line)', borderRadius: 6, height: 10, overflow: 'hidden' }}><div style={{ width: Math.min(100, pct) + '%', height: '100%', background: pct >= 100 ? 'var(--sage)' : 'var(--gold, #c9922b)' }} /></div>
}
function Lines({ rows, ym }: { rows: any[]; ym: string }) {
  const left = daysLeft(ym)
  return <>{rows.map((r) => {
    const pct = (Number(r.actual) / Number(r.target)) * 100, need = Number(r.target) - Number(r.actual)
    return <div key={r.metric} style={{ display: 'grid', gap: 3 }}>
      <div className="row"><span>{METRICS.find((m) => m.key === r.metric)?.label}</span><b>{fmtN(r.metric, Number(r.actual))} / {fmtN(r.metric, Number(r.target))} · {Math.round(pct)}%</b></div>
      <Bar pct={pct} />
      {left > 0 && need > 0 && <div className="muted">{left} day{left > 1 ? 's' : ''} left · about {fmtN(r.metric, Math.ceil(need / left))} a day to reach it</div>}
      {need <= 0 && <div className="muted">Target reached ✓</div>}
    </div>
  })}</>
}
const avg = (rows: any[]) => (rows.length ? rows.reduce((a, r) => a + Math.min(150, (Number(r.actual) / Number(r.target)) * 100), 0) / rows.length : 0)

// small card for the salesperson's own dashboard
export function TargetsCard({ me, go }: { me: any; go: () => void }) {
  const ym = isoDate().slice(0, 7), q = useProgress(ym)
  const mine = (q.data ?? []).filter((r) => r.employee_id === me.id)
  if (!mine.length) return null
  return <div className="card" onClick={go} style={{ cursor: 'pointer' }}><b>My targets this month</b><Lines rows={mine} ym={ym} /><span className="muted">Tap to see the team</span></div>
}

export default function Targets({ me }: { me: any }) {
  const qc = useQueryClient(), isAdmin = me.role === 'admin'
  const [ym, setYm] = useState(isoDate().slice(0, 7)), [edit, setEdit] = useState<string | null>(null), [vals, setVals] = useState<Record<string, string>>({}), [msg, setMsg] = useState(''), [busy, setBusy] = useState(false)
  const q = useProgress(ym)
  const people = useQuery({ queryKey: ['sales-people'], enabled: isAdmin, queryFn: async () => ((await supabase.from('employees').select('id,employee_name').eq('role', 'sales').eq('active', true).order('employee_name')).data ?? []) as any[] })
  const rows = q.data ?? []
  const by = [...new Map(rows.map((r) => [r.employee_id, r.employee_name])).entries()].map(([id, name]) => ({ id: id as string, name: name as string, rows: rows.filter((r) => r.employee_id === id) })).sort((a, b) => avg(b.rows) - avg(a.rows))
  function startEdit(id: string) {
    const v: Record<string, string> = {}; for (const r of rows.filter((x) => x.employee_id === id)) v[r.metric] = String(Number(r.target)); setVals(v); setEdit(id); setMsg('')
  }
  async function save() {
    if (!edit) return; setBusy(true); setMsg('')
    for (const m of METRICS) {
      const { error } = await supabase.rpc('set_sales_target', { p_emp: edit, p_month: first(ym), p_metric: m.key, p_target: Number(vals[m.key]) > 0 ? Number(vals[m.key]) : 0 })
      if (error) { setBusy(false); return setMsg(error.message) }
    }
    setBusy(false); setEdit(null); qc.invalidateQueries({ queryKey: ['targets'] })
  }
  async function copyPrev() {
    setBusy(true); setMsg('')
    const d = new Date(first(ym) + 'T00:00:00'); d.setMonth(d.getMonth() - 1)
    const pm = isoDate(d).slice(0, 7)
    const { data, error } = await supabase.rpc('sales_target_progress', { p_month: first(pm) })
    if (error) { setBusy(false); return setMsg(error.message) }
    for (const r of data as any[]) { const { error: e2 } = await supabase.rpc('set_sales_target', { p_emp: r.employee_id, p_month: first(ym), p_metric: r.metric, p_target: Number(r.target) }); if (e2) { setBusy(false); return setMsg(e2.message) } }
    setBusy(false); setMsg(`Copied ${(data as any[]).length} targets from last month.`); qc.invalidateQueries({ queryKey: ['targets'] })
  }

  return <section>
    <h3>Sales targets</h3>
    <div className="bar"><input type="month" value={ym} onChange={(e) => setYm(e.target.value)} aria-label="Month" />{isAdmin && <button disabled={busy} onClick={copyPrev}>Copy last month's targets</button>}</div>
    {msg && <p className="msg">{msg}</p>}
    {q.isLoading && <p className="empty">Loading…</p>}
    {q.error && <p className="msg">{(q.error as any).message.includes('sales_target_progress') ? 'Run the Sales targets SQL in Supabase first.' : (q.error as any).message}</p>}
    {q.data && !by.length && <p className="empty">{isAdmin ? 'No targets set for this month yet. Press "Set targets" under a salesperson below.' : 'No targets set for this month yet.'}</p>}
    {by.map((p, i) => <div className="card" key={p.id}>
      <div className="row"><b>{i + 1}. {p.name}{p.id === me.id ? ' (you)' : ''}</b><span className="muted">{Math.round(avg(p.rows))}% overall</span></div>
      <Lines rows={p.rows} ym={ym} />
      {isAdmin && <button className="link" onClick={() => startEdit(p.id)}>Edit targets</button>}
    </div>)}
    {isAdmin && <>
      <h4 style={{ margin: '14px 0 0' }}>Set targets for {ym}</h4>
      {(people.data ?? []).filter((x) => !by.some((b) => b.id === x.id)).map((x) => <div className="card" key={x.id}><div className="row"><b>{x.employee_name}</b><button className="link" onClick={() => startEdit(x.id)}>Set targets</button></div></div>)}
    </>}
    {edit && <div className="modal"><div className="card"><h3 style={{ margin: 0 }}>Targets for {(people.data ?? []).find((x) => x.id === edit)?.employee_name ?? by.find((b) => b.id === edit)?.name} · {ym}</h3>
      <p className="muted" style={{ margin: 0 }}>Fill only the ones you want to track. Leave a box empty for no target.</p>
      {METRICS.map((m) => <label key={m.key}>{m.label}<input inputMode="decimal" value={vals[m.key] ?? ''} onChange={(e) => setVals({ ...vals, [m.key]: e.target.value })} /></label>)}
      {msg && <p className="msg">{msg}</p>}
      <button className="primary" disabled={busy} onClick={save}>{busy ? 'Saving…' : 'Save targets'}</button><button className="link" onClick={() => setEdit(null)}>Cancel</button></div></div>}
  </section>
}
