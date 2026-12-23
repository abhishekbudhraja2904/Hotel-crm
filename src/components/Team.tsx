import { useState } from 'react'
import Sel from './Sel'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'
import EmployeeWork from './EmployeeWork'
const ROLE_NAME: Record<string, string> = { sales: 'Sales executive', service: 'Installation / service', service_admin: 'Service admin (view only)', trainee_service: 'Service trainee (daily log + packing)', trainee_sales: 'Sales trainee (sales screens, daily log, packing)' }
export default function Team() {
  const [del, setDel] = useState<any>(null), [pw, setPw] = useState(''), [dbusy, setDbusy] = useState(false), [derr, setDerr] = useState('')
  const [rs, setRs] = useState<any>(null), [rnew, setRnew] = useState(''), [rown, setRown] = useState(''), [rbusy, setRbusy] = useState(false), [rerr, setRerr] = useState('')
  const qc = useQueryClient(), [f, setF] = useState({ name: '', email: '', password: '', role: 'sales' }), [msg, setMsg] = useState(''), [busy, setBusy] = useState(false)
  const { data = [] } = useQuery({ queryKey: ['employees'], queryFn: async () => (await supabase.from('employees').select('*').order('created_at')).data ?? [] })
  const set = (k: string) => (e: any) => setF({ ...f, [k]: e.target.value })
  async function add(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setMsg('')
    const kind = f.role.startsWith('trainee_') ? f.role.slice(8) : ''
    const { data: res, error } = await supabase.functions.invoke(import.meta.env.VITE_EMPLOYEE_FUNCTION || 'create-employee', { body: kind ? { ...f, role: kind === 'sales' ? 'sales' : 'trainee' } : f })
    if (error || res?.error) { setBusy(false); return setMsg(res?.error || error!.message) }
    if (kind) { const { data: ne } = await supabase.from('employees').select('id').eq('email', f.email.trim().toLowerCase()).maybeSingle(); const r2 = ne ? await supabase.rpc('set_trainee_kind', { emp: ne.id, p_kind: kind }) : null; if (r2?.error) { setBusy(false); return setMsg('Employee added, but the trainee category was not saved: ' + r2.error.message) } }
    setBusy(false)
    setF({ name: '', email: '', password: '', role: 'sales' }); qc.invalidateQueries({ queryKey: ['employees'] }); setMsg('Employee added. Share their email and password with them.')
  }
  const [rc, setRc] = useState<any>(null), [wv, setWv] = useState<any>(null), [rcRole, setRcRole] = useState('service'), [rcBusy, setRcBusy] = useState(false)
  async function changeRole(e: React.FormEvent) {
    e.preventDefault(); setRcBusy(true)
    const { error } = rcRole.startsWith('trainee_') ? await supabase.rpc('set_trainee_kind', { emp: rc.id, p_kind: rcRole.slice(8) }) : await supabase.from('employees').update({ role: rcRole, trainee_kind: null }).eq('id', rc.id)
    setRcBusy(false); if (error) return setMsg(error.message)
    setMsg(`${rc.employee_name} is now ${ROLE_NAME[rcRole]}. They should close and reopen the app to see their new screens.`); setRc(null); qc.invalidateQueries({ queryKey: ['employees'] })
  }
  async function toggle(r: any) {
    if (!r.active || confirm(`Reactivate ${r.employee_name}?`)) {
      if (r.active && !confirm(`Deactivate ${r.employee_name}? They will lose access.`)) return
      const { error } = await supabase.from('employees').update({ active: !r.active }).eq('id', r.id)
      if (error) setMsg(error.message); else qc.invalidateQueries({ queryKey: ['employees'] })
    }
  }
  // WhatsApp number shown to the customers this person invites in the OFORTT customer app
  async function setPhone(r: any) {
    const v = prompt(`WhatsApp number for ${r.employee_name} (customers they invite will message this number):`, r.phone ?? '')
    if (v === null) return
    const n = v.replace(/\D/g, '')
    if (v.trim() && n.length < 10) return setMsg('Type a full mobile number, e.g. 9312435438')
    const { error } = await supabase.from('employees').update({ phone: v.trim() || null }).eq('id', r.id)
    if (error) setMsg(error.message); else { setMsg(''); qc.invalidateQueries({ queryKey: ['employees'] }) }
  }
  async function resetPw(e: React.FormEvent) {
    e.preventDefault(); setRbusy(true); setRerr('')
    const { data: res, error } = await supabase.functions.invoke('reset-employee-password', { body: { employee_id: rs.id, new_password: rnew, password: rown } })
    setRbusy(false)
    if (error || res?.error) { let m = res?.error || error!.message; try { const b = await (error as any)?.context?.json?.(); if (b?.error) m = b.error } catch { /* ignore */ } return setRerr(m) }
    setRs(null); setRnew(''); setRown(''); setMsg(res.message)
  }
  async function remove(e: React.FormEvent) {
    e.preventDefault(); setDbusy(true); setDerr('')
    const { data: res, error } = await supabase.functions.invoke('delete-employee', { body: { employee_id: del.id, password: pw } })
    setDbusy(false)
    if (error || res?.error) { let m = res?.error || error!.message; try { const b = await (error as any)?.context?.json?.(); if (b?.error) m = b.error } catch { /* ignore */ } return setDerr(m) }
    setDel(null); setPw(''); setMsg(res.message); qc.invalidateQueries({ queryKey: ['employees'] })
  }
  return (
    <section>
      {data.map((r: any) => <div className="card" key={r.id}><div className="row"><b>{r.employee_name}</b><span className="pill">{r.trainee_kind ? `${r.trainee_kind} trainee` : r.role}</span></div>
        <div className="muted">{r.email} · {r.active ? 'Active' : 'Deactivated'}</div><div className="muted">WhatsApp: {r.phone || 'not set'}</div><div className="bar">{r.role !== 'admin' && <button className="primary" onClick={() => setWv(r)}>👁 See their work</button>}<button className="link" onClick={() => setPhone(r)}>{r.phone ? 'Change WhatsApp' : 'Add WhatsApp'}</button><button className="link" onClick={() => toggle(r)}>{r.active ? 'Deactivate' : 'Reactivate'}</button><button className="link" onClick={() => { setRs(r); setRnew(''); setRown(''); setRerr('') }}>Reset password</button>{r.role !== 'admin' && <button className="link" onClick={() => { setRc(r); setRcRole(r.role === 'sales' ? 'service' : 'sales') }}>Change role</button>}<button className="link" style={{ color: '#9b3b30' }} onClick={() => { setDel(r); setPw(''); setDerr('') }}>Delete</button></div></div>)}
      {wv && <EmployeeWork emp={wv} onClose={() => setWv(null)} />}
      {rs && <div className="modal"><form className="card" onSubmit={resetPw}><h3 style={{ margin: 0 }}>New password for {rs.employee_name}</h3>
        <p className="muted" style={{ margin: 0 }}>Type the new password and tell {rs.employee_name} what it is. They can sign in with it straight away.</p>
        <label>New password (at least 8 characters)<input required minLength={8} type="text" autoComplete="off" value={rnew} onChange={(e) => setRnew(e.target.value)} /></label>
        <label>To confirm, type YOUR OWN password<input required type="password" autoComplete="current-password" value={rown} onChange={(e) => setRown(e.target.value)} /></label>
        {rerr && <p className="msg">{rerr}</p>}<button className="primary" disabled={rbusy}>{rbusy ? 'Saving…' : 'Set new password'}</button><button type="button" className="link" onClick={() => setRs(null)}>Cancel</button></form></div>}
      {rc && <div className="modal"><form className="card" onSubmit={changeRole}><h3 style={{ margin: 0 }}>Change role for {rc.employee_name}</h3>
        <p className="muted" style={{ margin: 0 }}>Now: {ROLE_NAME[rc.trainee_kind ? 'trainee_' + rc.trainee_kind : rc.role === 'trainee' ? 'trainee_service' : rc.role] ?? rc.role}. Their login and password stay the same. Work already given to them stays with them.</p>
        <label>New role<Sel value={rcRole} onChange={(e) => setRcRole(e.target.value)}>{Object.entries(ROLE_NAME).filter(([k]) => k !== (rc.trainee_kind ? 'trainee_' + rc.trainee_kind : rc.role === 'trainee' ? 'trainee_service' : rc.role)).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Sel></label>
        <button className="primary" disabled={rcBusy}>{rcBusy ? 'Saving…' : 'Change role'}</button><button type="button" className="link" onClick={() => setRc(null)}>Cancel</button></form></div>}
      {del && <div className="modal"><form className="card" onSubmit={remove}><h3 style={{ margin: 0 }}>Delete {del.employee_name}?</h3>
        <p className="muted" style={{ margin: 0 }}>Their login is removed and they can never sign in again. If they have work history, they are deactivated instead and their records are kept. To confirm, type YOUR OWN password.</p>
        <label>Your password<input type="password" required autoFocus value={pw} onChange={(e) => setPw(e.target.value)} /></label>
        {derr && <p className="msg">{derr}</p>}
        <button className="primary" disabled={dbusy}>{dbusy ? 'Deleting…' : 'Delete'}</button><button type="button" className="link" onClick={() => setDel(null)}>Cancel</button></form></div>}
      {msg && <p className="msg">{msg}</p>}
      <form className="card" onSubmit={add}><h3>Add employee</h3>
        <label>Name<input required value={f.name} onChange={set('name')} /></label>
        <label>Email<input type="email" required value={f.email} onChange={set('email')} /></label>
        <label>Temporary password (8+ characters)<input type="text" minLength={8} required value={f.password} onChange={set('password')} /></label>
        <label>Role<Sel value={f.role} onChange={set('role')}><option value="sales">Sales executive</option><option value="service">Installation / service</option><option value="service_admin">Service admin (view only)</option><option value="trainee_service">Service trainee (daily log + packing)</option><option value="trainee_sales">Sales trainee (sales screens, daily log, packing)</option><option value="admin">Administrator</option></Sel></label>
        <button className="primary" disabled={busy}>{busy ? 'Adding…' : 'Add employee'}</button>
      </form>
    </section>
  )
}
