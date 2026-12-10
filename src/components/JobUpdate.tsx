import { useState } from 'react'
import Sel from './Sel'
import { supabase } from '../lib/supabase'
import { isoDate } from '../lib/dates'
import DateField from './DateField'
export function ProofLink({ path }: { path?: string | null }) {
  const [err, setErr] = useState('')
  if (!path) return null
  async function open() { const { data, error } = await supabase.storage.from('proofs').createSignedUrl(path!, 300); if (error || !data) return setErr('Could not open the photo'); window.open(data.signedUrl, '_blank') }
  return <><button className="link" onClick={(e) => { e.stopPropagation(); open() }}>View photo proof</button>{err && <span className="msg"> {err}</span>}</>
}
export function UpdateList({ list }: { list?: any[] }) {
  if (!list?.length) return null
  return <div style={{ display: 'grid', gap: 4 }}>{[...list].sort((a, b) => (a.created_at < b.created_at ? 1 : -1)).map((u) => <div key={u.id} className="muted"><b>{u.done === 'complete' ? 'Fully done' : 'Partly done'}</b> · {String(u.update_date).split('-').reverse().join('/')} · {u.note} <ProofLink path={u.proof_path} /></div>)}</div>
}
// The technician marks a job partly or fully done, .
export default function JobUpdate({ me, inst, ticket, box, title, onClose, onDone }: { me: any; inst?: string; ticket?: string; box?: string; title: string; onClose: () => void; onDone: () => void }) {
  const [trav, setTrav] = useState(false), [from, setFrom] = useState(''), [to, setTo] = useState(''), [mode, setMode] = useState('Bike / scooter'), [amt, setAmt] = useState('')
  const [done, setDone] = useState<'partial' | 'complete'>('complete'), [note, setNote] = useState(''), [wrong, setWrong] = useState(''), [day, setDay] = useState(isoDate()), [err, setErr] = useState(''), [busy, setBusy] = useState(false)
  async function save(e: React.FormEvent) {
    e.preventDefault(); setErr('')
    const claim = me.role === 'service' && trav
    if (claim && (!from.trim() || !to.trim() || !(Number(amt) > 0))) return setErr('Type where you travelled from and to, and the amount.')
    setBusy(true)
    const base = { p_inst: inst ?? null, p_ticket: ticket ?? null, p_box: box ?? null, p_done: done, p_note: box && wrong.trim() ? `What was wrong: ${wrong.trim()}\nWhat was fixed: ${note.trim()}` : note, p_proof: null, p_date: day || isoDate() }
    const { error } = claim
      ? await supabase.rpc('add_job_update_with_conveyance', { ...base, p_label: title, p_from: from, p_to: to, p_mode: mode, p_amount: Number(amt) })
      : await supabase.rpc('add_job_update', base)
    setBusy(false); if (error) return setErr(error.message); onDone(); onClose()
  }
  return <div className="modal"><form className="card" onSubmit={save}><h3 style={{ margin: 0 }}>Update work</h3><div className="muted">{title}</div>
    <div className="bar"><button type="button" className={done === 'partial' ? 'primary' : ''} onClick={() => setDone('partial')}>Partly done</button><button type="button" className={done === 'complete' ? 'primary' : ''} onClick={() => setDone('complete')}>Fully done</button></div>
    <label>Date of this work<DateField value={day} onChange={setDay} ariaLabel="Date of work" /></label>
    {box && <label>What was wrong?<textarea rows={2} value={wrong} onChange={(e) => setWrong(e.target.value)} placeholder="Example: motor not turning" /></label>}
    <label>{box ? 'What was fixed?' : 'What was done?'}<textarea required rows={3} value={note} onChange={(e) => setNote(e.target.value)} placeholder={box ? 'Example: changed the motor and round pin' : 'Example: 12 of 20 locks fitted, rooms 101 to 112'} /></label>
    {me.role === 'service' && <>
      <label style={{ display: 'flex', flexDirection: 'row', alignItems: 'center', gap: 8, textTransform: 'none', letterSpacing: 0, fontFamily: 'inherit', fontSize: 14, color: 'inherit' }}><input type="checkbox" style={{ width: 18, height: 18, padding: 0 }} checked={trav} onChange={(e) => setTrav(e.target.checked)} />I travelled for this work (claim conveyance)</label>
      {trav && <div className="card" style={{ margin: 0 }}>
        <label>Travelled from<input value={from} onChange={(e) => setFrom(e.target.value)} placeholder="Example: Office, Kalkaji" /></label>
        <label>Travelled to<input value={to} onChange={(e) => setTo(e.target.value)} placeholder="Example: Hotel Siddhivinayak, Jhansi" /></label>
        <label>How did you travel?<Sel value={mode} onChange={(e) => setMode(e.target.value)}>{['Bike / scooter', 'Car', 'Auto / cab', 'Bus / metro / train', 'Other'].map((m) => <option key={m}>{m}</option>)}</Sel></label>
        <label>Amount (₹)<input inputMode="decimal" value={amt} onChange={(e) => setAmt(e.target.value)} /></label>
      </div>}
    </>}
    {err && <p className="msg">{err}</p>}<button className="primary" disabled={busy}>{busy ? 'Saving…' : 'Save update'}</button><button type="button" className="link" onClick={onClose}>Cancel</button></form></div>
}

// A technician adds a conveyance (travel) claim straight from one of their own jobs, even after it is completed.
export function JobConveyance({ inst, ticket, box, title, onClose, onDone }: { inst?: string; ticket?: string; box?: string; title: string; onClose: () => void; onDone: () => void }) {
  const [from, setFrom] = useState(''), [to, setTo] = useState(''), [mode, setMode] = useState('Bike / scooter'), [amt, setAmt] = useState(''), [day, setDay] = useState(isoDate()), [day2, setDay2] = useState(isoDate()), [err, setErr] = useState(''), [busy, setBusy] = useState(false)
  const days = day && day2 && day2 >= day ? Math.round((new Date(day2).getTime() - new Date(day).getTime()) / 86400000) + 1 : 0
  async function save(e: React.FormEvent) {
    e.preventDefault(); setErr('')
    if (!from.trim() || !to.trim() || !(Number(amt) > 0)) return setErr('Type where you travelled from and to, and the amount.')
    if (!days) return setErr('The last day cannot be before the first day.')
    if (days > 31) return setErr('Choose at most 31 days at a time.')
    setBusy(true)
    const { error } = await supabase.rpc('add_job_conveyance', { p_inst: inst ?? null, p_ticket: ticket ?? null, p_box: box ?? null, p_label: title, p_date: day, p_date_to: day2, p_from: from, p_to: to, p_mode: mode, p_amount: Number(amt) })
    setBusy(false); if (error) return setErr(error.message); onDone(); onClose()
  }
  return <div className="modal"><form className="card" onSubmit={save}><h3 style={{ margin: 0 }}>Add conveyance</h3><div className="muted">{title}</div>
    <label>First day of travel<DateField value={day} onChange={(v) => { setDay(v); if (!day2 || day2 < v) setDay2(v) }} ariaLabel="First day of travel" /></label>
    <label>Last day of travel (same day if it was one day)<DateField value={day2} onChange={setDay2} ariaLabel="Last day of travel" /></label>
    <label>Travelled from<input required value={from} onChange={(e) => setFrom(e.target.value)} placeholder="Example: Office, Kalkaji" /></label>
    <label>Travelled to<input required value={to} onChange={(e) => setTo(e.target.value)} placeholder="Example: Hotel Siddhivinayak, Jhansi" /></label>
    <label>How did you travel?<Sel value={mode} onChange={(e) => setMode(e.target.value)}>{['Bike / scooter', 'Car', 'Auto / cab', 'Bus / metro / train', 'Other'].map((m) => <option key={m}>{m}</option>)}</Sel></label>
    <label>Amount for each day (₹)<input required inputMode="decimal" value={amt} onChange={(e) => setAmt(e.target.value)} /></label>
    {days > 0 && Number(amt) > 0 && <div className="muted">{days} day{days > 1 ? 's' : ''} × ₹{Number(amt)} = <b>₹{days * Number(amt)}</b>. Each day goes to the admin as its own claim.</div>}
    {err && <p className="msg">{err}</p>}<button className="primary" disabled={busy}>{busy ? 'Saving…' : 'Send claim'}</button><button type="button" className="link" onClick={onClose}>Cancel</button></form></div>
}
