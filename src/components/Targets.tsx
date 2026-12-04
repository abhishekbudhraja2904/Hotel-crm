import { useState } from 'react'
import Sel from './Sel'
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
  { key: 'units', label: 'Pieces sold of one product', money: false },
  { key: 'custom', label: 'Something else (type it yourself)', money: false },
]
const nameOf = (r: { metric: string; category?: string | null }) => (r.metric === 'custom' ? r.category : r.metric === 'units' ? `${r.category} sold` : METRICS.find((m) => m.key === r.metric)?.label)
const fmtN = (m: string, n: number) => (METRICS.find((x) => x.key === m)?.money ? inr(n) : String(Math.round(n)))
const first = (ym: string) => ym + '-01'
function useProgress(ym: string) {
  return useQuery({ queryKey: ['targets', ym], queryFn: async () => {
    const { data, error } = await supabase.rpc('sales_target_progress', { p_month: first(ym) }); if (error) throw error; return (data ?? []) as any[] } })
}
const daysLeft = (ym: string) => { const n = new Date(), [y, m] = ym.split('-').map(Number); if (n.getFullYear() !== y || n.getMonth() + 1 !== m) return 0; return new Date(y, m, 0).getDate() - n.getDate() + 1 }
// Warm, positive words for wherever someone is: never a "behind" message.
const cheer = (pct: number) => (pct >= 100 ? 'Target reached. Fantastic work! 🎉' : pct >= 90 ? 'So close! Almost there 🔥' : pct >= 75 ? 'Looking great, nearly there 💪' : pct >= 50 ? 'Past halfway. Keep it going 👏' : pct >= 25 ? 'Good progress, building up nicely 🙂' : pct > 0 ? 'Off to a good start 🌱' : 'A fresh start. Every bit counts ✨')
function Bar({ pct }: { pct: number }) {
  return <div style={{ background: 'var(--line)', borderRadius: 6, height: 10, overflow: 'hidden' }}><div style={{ width: Math.min(100, pct) + '%', height: '100%', background: 'var(--sage)' }} /></div>
}
function Lines({ rows, ym, onLog }: { rows: any[]; ym: string; onLog?: (r: any) => void }) {
  const left = daysLeft(ym)
  return <>{rows.map((r) => {
    const pct = (Number(r.actual) / Number(r.target)) * 100, need = Number(r.target) - Number(r.actual)
    return <div key={r.metric + (r.category ?? '')} style={{ display: 'grid', gap: 3 }}>
      <div className="row"><span>{nameOf(r)}</span><b>{fmtN(r.metric, Number(r.actual))} of {fmtN(r.metric, Number(r.target))}</b></div>
      <Bar pct={pct} />
      {r.metric === 'custom' && onLog && <button type="button" className="link" onClick={() => onLog(r)}>+ Add progress</button>}
      <div className="muted">{cheer(pct)}{need > 0 && left > 0 ? ` · ${left} day${left > 1 ? 's' : ''} left` : ''}</div>
    </div>
  })}</>
}
function LogModal({ row, onClose, onDone }: { row: any; onClose: () => void; onDone: () => void }) {
  const [amt, setAmt] = useState('1'), [note, setNote] = useState(''), [err, setErr] = useState(''), [busy, setBusy] = useState(false)
  const hist = useQuery({ queryKey: ['target-log', row.id], queryFn: async () => ((await supabase.from('target_progress_log').select('id,amount,note,created_at').eq('target_id', row.id).order('created_at', { ascending: false }).limit(8)).data ?? []) as any[] })
  async function save(e: React.FormEvent) {
    e.preventDefault(); setErr(''); setBusy(true)
    const { error } = await supabase.rpc('log_target_progress', { p_target: row.id, p_amount: Number(amt), p_note: note || null })
    setBusy(false); if (error) return setErr(error.message); onDone(); onClose()
  }
  return <div className="modal"><form className="card" onSubmit={save}><h3 style={{ margin: 0 }}>{row.category}</h3>
    <div className="muted">{Number(row.actual)} of {Number(row.target)} so far</div>
    <label>How many to add? (use a minus number to correct)<input inputMode="decimal" value={amt} onChange={(e) => setAmt(e.target.value)} /></label>
    <label>What happened? (optional)<input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Example: helped close Hotel Siddhivinayak" /></label>
    {err && <p className="msg">{err}</p>}<button className="primary" disabled={busy}>{busy ? 'Saving…' : 'Add'}</button><button type="button" className="link" onClick={onClose}>Close</button>
    {(hist.data ?? []).length > 0 && <div style={{ display: 'grid', gap: 3 }}><b>Recent</b>{hist.data!.map((h) => <div key={h.id} className="muted">{new Date(h.created_at).toLocaleDateString('en-IN')} · {Number(h.amount) > 0 ? '+' : ''}{Number(h.amount)}{h.note ? ` · ${h.note}` : ''}</div>)}</div>}
  </form></div>
}
const avg = (rows: any[]) => (rows.length ? rows.reduce((a, r) => a + Math.min(150, (Number(r.actual) / Number(r.target)) * 100), 0) / rows.length : 0)

// small goals badge that sits on the right of the dashboard banner (the salesperson's own overall progress)
export function TargetsMini({ me, go }: { me: any; go: () => void }) {
  const ym = isoDate().slice(0, 7), q = useProgress(ym), mine = (q.data ?? []).filter((r) => r.employee_id === me.id)
  if (!mine.length) return null
  const pct = Math.round(avg(mine))
  return <button type="button" onClick={go} aria-label="My goals this month" style={{ marginLeft: 'auto', flex: '0 0 auto', width: 132, textAlign: 'left', background: '#ffffff1a', border: '1px solid #ffffff33', borderRadius: 10, padding: '8px 10px', color: 'inherit', display: 'grid', gap: 5, cursor: 'pointer' }}>
    <span style={{ fontSize: 11, letterSpacing: '.06em', textTransform: 'uppercase', opacity: .85 }}>🎯 My goals</span>
    <b style={{ fontSize: 22, lineHeight: 1 }}>{pct}%</b>
    <span style={{ display: 'block', height: 6, borderRadius: 4, background: '#ffffff33', overflow: 'hidden' }}><span style={{ display: 'block', width: Math.min(100, pct) + '%', height: '100%', background: 'var(--sage)' }} /></span>
  </button>
}

// small card for the salesperson's own dashboard
export function TargetsCard({ me, go }: { me: any; go: () => void }) {
  const ym = isoDate().slice(0, 7), q = useProgress(ym)
  const qc = useQueryClient(), [log, setLog] = useState<any>(null)
  const mine = (q.data ?? []).filter((r) => r.employee_id === me.id)
  if (!mine.length) return null
  return <><div className="card"><b>My goals this month 🎯</b><Lines rows={mine} ym={ym} onLog={setLog} /><button className="link" onClick={go}>See the team</button></div>
    {log && <LogModal row={log} onClose={() => setLog(null)} onDone={() => qc.invalidateQueries({ queryKey: ['targets'] })} />}</>
}

type Row = { metric: string; category: string; value: string }
export default function Targets({ me }: { me: any }) {
  const qc = useQueryClient(), isAdmin = me.role === 'admin'
  const [log, setLog] = useState<any>(null)
  const [ym, setYm] = useState(isoDate().slice(0, 7)), [edit, setEdit] = useState<string | null>(null), [list, setList] = useState<Row[]>([]), [before, setBefore] = useState<Row[]>([]), [msg, setMsg] = useState(''), [busy, setBusy] = useState(false)
  const q = useProgress(ym)
  const people = useQuery({ queryKey: ['sales-people'], enabled: isAdmin, queryFn: async () => ((await supabase.from('employees').select('id,employee_name').in('role', ['sales', 'admin']).eq('active', true).order('employee_name')).data ?? []) as any[] })
  const cats = useQuery({ queryKey: ['product-categories'], enabled: isAdmin, queryFn: async () => [...new Set(((await supabase.from('products').select('product_category')).data ?? []).map((r: any) => r.product_category).filter(Boolean))].sort() as string[] })
  const rows = q.data ?? []
  const by = [...new Map(rows.map((r) => [r.employee_id, r.employee_name])).entries()].map(([id, name]) => ({ id: id as string, name: name as string, rows: rows.filter((r) => r.employee_id === id) })).sort((a, b) => (a.id === me.id ? -1 : b.id === me.id ? 1 : avg(b.rows) - avg(a.rows)))
  function startEdit(id: string) {
    const v = rows.filter((x) => x.employee_id === id).map((r) => ({ metric: r.metric, category: r.category ?? '', value: String(Number(r.target)) }))
    setList(v); setBefore(v); setEdit(id); setMsg('')
  }
  const upd = (i: number, p: Partial<Row>) => setList((l) => l.map((r, k) => (k === i ? { ...r, ...p } : r)))
  async function save() {
    if (!edit) return
    for (const r of list) { if (r.metric === 'units' && !r.category) return setMsg('Choose the product for each "pieces sold" target.'); if (r.metric === 'custom' && !r.category.trim()) return setMsg('Type what each "something else" target is about.') }
    setBusy(true); setMsg('')
    const keep = new Set(list.map((r) => r.metric + '|' + r.category))
    const calls = [...before.filter((r) => !keep.has(r.metric + '|' + r.category)).map((r) => ({ ...r, value: '0' })), ...list]
    for (const r of calls) {
      const { error } = await supabase.rpc('set_sales_target', { p_emp: edit, p_month: first(ym), p_metric: r.metric, p_target: Number(r.value) > 0 ? Number(r.value) : 0, p_category: r.metric === 'units' || r.metric === 'custom' ? r.category : null })
      if (error) { setBusy(false); return setMsg(error.message) }
    }
    setBusy(false); setEdit(null); qc.invalidateQueries({ queryKey: ['targets'] })
  }
  async function copyPrev() {
    setBusy(true); setMsg('')
    const d = new Date(first(ym) + 'T00:00:00'); d.setMonth(d.getMonth() - 1)
    const { data, error } = await supabase.rpc('sales_target_progress', { p_month: first(isoDate(d).slice(0, 7)) })
    if (error) { setBusy(false); return setMsg(error.message) }
    for (const r of data as any[]) { const { error: e2 } = await supabase.rpc('set_sales_target', { p_emp: r.employee_id, p_month: first(ym), p_metric: r.metric, p_target: Number(r.target), p_category: r.category }); if (e2) { setBusy(false); return setMsg(e2.message) } }
    setBusy(false); setMsg(`Copied ${(data as any[]).length} targets from last month.`); qc.invalidateQueries({ queryKey: ['targets'] })
  }
  const who = (id: string) => (people.data ?? []).find((x) => x.id === id)?.employee_name ?? by.find((b) => b.id === id)?.name

  return <section>
    <h3>Sales targets</h3>
    <p className="muted" style={{ margin: 0 }}>Every salesperson has their own goals. Every step closer counts, so celebrate the progress! 🎯</p>
    <div className="bar"><input type="month" value={ym} onChange={(e) => setYm(e.target.value)} aria-label="Month" />{isAdmin && <button disabled={busy} onClick={copyPrev}>Copy last month's targets</button>}</div>
    {msg && !edit && <p className="msg">{msg}</p>}
    {q.isLoading && <p className="empty">Loading…</p>}
    {q.error && <p className="msg">{(q.error as any).message.includes('sales_target_progress') ? 'Run the Sales targets SQL in Supabase first.' : (q.error as any).message}</p>}
    {q.data && !by.length && <p className="empty">{isAdmin ? 'No targets set for this month yet. Use "Set targets" below.' : 'No goals set for this month yet.'}</p>}
    {by.map((p) => <div className="card" key={p.id}>
      <div className="row"><b>{p.name}{p.id === me.id ? ' (you)' : ''}</b><span className="muted">{Math.round(Math.min(100, avg(p.rows)))}% there</span></div>
      <Lines rows={p.rows} ym={ym} onLog={isAdmin || p.id === me.id ? setLog : undefined} />
      {isAdmin && <button className="link" onClick={() => startEdit(p.id)}>Edit targets</button>}
    </div>)}
    {isAdmin && (people.data ?? []).some((x) => !by.some((b) => b.id === x.id)) && <>
      <h4 style={{ margin: '14px 0 0' }}>No target yet</h4>
      {(people.data ?? []).filter((x) => !by.some((b) => b.id === x.id)).map((x) => <div className="card" key={x.id}><div className="row"><b>{x.employee_name}</b><button className="link" onClick={() => startEdit(x.id)}>Set targets</button></div></div>)}
    </>}
    {log && <LogModal row={log} onClose={() => setLog(null)} onDone={() => qc.invalidateQueries({ queryKey: ['targets'] })} />}
    {edit && <div className="modal"><div className="card"><h3 style={{ margin: 0 }}>{who(edit)} · {ym}</h3>
      <p className="muted" style={{ margin: 0 }}>Add whatever suits this person: pieces sold ("Hotel lock: 40"), or type your own, like "Help close orders: 10". For your own kind, the person adds progress by hand.</p>
      {list.map((r, i) => <div key={i} className="card" style={{ margin: 0 }}>
        <label>Target type<Sel value={r.metric} onChange={(e) => upd(i, { metric: e.target.value })}>{METRICS.map((m) => <option key={m.key} value={m.key}>{m.label}</option>)}</Sel></label>
        {r.metric === 'units' && <label>Which product<Sel value={r.category} onChange={(e) => upd(i, { category: e.target.value })}><option value="">Choose…</option>{(cats.data ?? []).map((c) => <option key={c}>{c}</option>)}</Sel></label>}
        {r.metric === 'custom' && <label>What is it? (you decide)<input value={r.category} onChange={(e) => upd(i, { category: e.target.value })} placeholder="Example: Help close orders" /></label>}
        <label>Target<input inputMode="decimal" value={r.value} onChange={(e) => upd(i, { value: e.target.value })} /></label>
        <button type="button" className="link" onClick={() => setList((l) => l.filter((_, k) => k !== i))}>Remove this target</button>
      </div>)}
      <button type="button" className="link" onClick={() => setList((l) => [...l, { metric: 'units', category: '', value: '' }])}>+ Add a target</button>
      {msg && <p className="msg">{msg}</p>}
      <button className="primary" disabled={busy} onClick={save}>{busy ? 'Saving…' : 'Save'}</button><button className="link" onClick={() => setEdit(null)}>Cancel</button></div></div>}
  </section>
}
