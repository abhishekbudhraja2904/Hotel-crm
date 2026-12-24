import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'
import { isoDate, fmtDate, fmtDateTime } from '../lib/dates'
import DateField from './DateField'


// The trainee's screen: two boxes, "Done today" and "Next", both filled and saved each day.
export default function TraineeLog({ me }: { me: any }) {
  const qc = useQueryClient(), today = isoDate(), [day, setDayRaw] = useState(isoDate())
  const logs = useQuery({ queryKey: ['trainee-logs', me.id], queryFn: async () => { const { data, error } = await supabase.from('trainee_logs').select('id,log_date,done_today,next_up,updated_at').eq('employee_id', me.id).order('log_date', { ascending: false }).limit(90); if (error) throw error; return data ?? [] } })
  const mine = (logs.data ?? []).find((l: any) => l.log_date === day)
  const setDay = (d: string) => { if (!d) return; setDayRaw(d); setDone(null); setNext(null); setErr('') }
  const [done, setDone] = useState<string | null>(null), [next, setNext] = useState<string | null>(null), [busy, setBusy] = useState(false), [err, setErr] = useState('')
  const vDone = done ?? mine?.done_today ?? '', vNext = next ?? mine?.next_up ?? ''
  async function save(e: React.FormEvent) {
    e.preventDefault(); setErr('')
    if (!vDone.trim() || !vNext.trim()) return setErr('Fill both boxes.')
    if (day > today) return setErr('You cannot save a day that has not come yet.')
    setBusy(true)
    const { error } = await supabase.rpc('save_trainee_log', { p_done: vDone, p_next: vNext, p_date: day })
    setBusy(false); if (error) return setErr(error.message)
    qc.invalidateQueries({ queryKey: ['trainee-logs'] })
  }
  const same = !!mine && vDone === mine.done_today && vNext === mine.next_up
  return <section>
    <form className="card" onSubmit={save}>
      <label>Day<DateField value={day} onChange={setDay} ariaLabel="Day" /></label>
      {day !== today && <p className="muted">Saving for an earlier day ({fmtDate(day)}). The time you save it is recorded.</p>}
      <label>{day === today ? 'Done today' : 'Done that day'}<textarea rows={6} value={vDone} onChange={(e) => setDone(e.target.value)} /></label>
      <label>Next<textarea rows={6} value={vNext} onChange={(e) => setNext(e.target.value)} /></label>
      {err && <p className="msg">{err}</p>}
      <button className="primary" disabled={busy}>{busy ? 'Saving…' : same ? 'Saved ✓' : 'Save'}</button>
      {mine && <p className="muted">Saved {fmtDateTime(mine.updated_at)}</p>}
    </form>
    {(logs.data ?? []).filter((l: any) => l.log_date !== day).map((l: any) => <div className="card" key={l.id}><b>{fmtDate(l.log_date)}</b>
      <div className="muted"><b>Done today:</b> {l.done_today}</div><div className="muted"><b>Next:</b> {l.next_up}</div>
      <div className="muted">Saved {fmtDateTime(l.updated_at)}</div>
      <button type="button" className="link" onClick={() => { setDay(l.log_date); window.scrollTo({ top: 0, behavior: 'smooth' }) }}>Edit</button></div>)}
  </section>
}

// Admin: every trainee's two boxes for a chosen day.
export function TraineeLogs() {
  const [day, setDay] = useState(isoDate())
  const q = useQuery({ queryKey: ['trainee-logs-admin', day], queryFn: async () => {
    const [emps, logs] = await Promise.all([
      supabase.from('employees').select('id,employee_name,trainee_kind').not('trainee_kind', 'is', null).eq('active', true).order('employee_name'),
      supabase.from('trainee_logs').select('id,employee_id,done_today,next_up,updated_at').eq('log_date', day)])
    if (emps.error) throw emps.error; if (logs.error) throw logs.error
    return { emps: emps.data ?? [], logs: logs.data ?? [] } } })
  return <section>
    <h3>Trainee daily logs</h3>
    <label>Day<DateField value={day} onChange={setDay} ariaLabel="Day" /></label>
    {q.isLoading && <p className="empty">Loading…</p>}
    {q.data && !q.data.emps.length && <p className="empty">No trainees yet. In Team, add an employee and choose Service trainee or Sales trainee (or use Change role).</p>}
    {q.data?.emps.map((e: any) => { const l: any = q.data.logs.find((x: any) => x.employee_id === e.id)
      return <div className={l ? 'card' : 'warnbox'} key={e.id}>
        <div className="row"><b>{e.employee_name}{e.trainee_kind ? <span className="muted"> · {e.trainee_kind} trainee</span> : null}</b><span className={`pill${l ? '' : ' Medium'}`}>{l ? 'Filled' : 'Not filled'}</span></div>
        {l ? <><div className="muted"><b>Done today:</b> {l.done_today}</div><div className="muted"><b>Next:</b> {l.next_up}</div><div className="muted">Saved {fmtDateTime(l.updated_at)}</div></> : <div className="muted">Nothing saved for {fmtDate(day)}.</div>}
      </div> })}
  </section>
}

