import { useEffect, useRef, useState } from 'react'
import Sel from './Sel'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'
import { inr } from '../lib/money'
import { fmtDate, isoDate } from '../lib/dates'
import { one } from '../lib/quotes'

// Conveyance (travel) claims. Technicians claim inside a work update; here they see the status of what they claimed.
// The admin approves or rejects each claim, then marks approved ones as paid.
const dayIso = (back: number) => { const d = new Date(Date.now() + 5.5 * 3600e3 - back * 864e5); return d.toISOString().slice(0, 10) }
// shrink a phone photo to about 1000 px wide JPEG (roughly 60-120 KB) before upload
async function shrink(file: File): Promise<Blob> {
  const url = URL.createObjectURL(file)
  try {
    const img: HTMLImageElement = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = url })
    const k = Math.min(1, 1000 / Math.max(img.width, img.height)), c = document.createElement('canvas')
    c.width = Math.round(img.width * k); c.height = Math.round(img.height * k)
    c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height)
    for (const q of [0.6, 0.45, 0.3]) { const b: Blob | null = await new Promise((r) => c.toBlob(r, 'image/jpeg', q)); if (b && b.size < 900000) return b }
    throw new Error('big')
  } finally { URL.revokeObjectURL(url) }
}
const BIG: React.CSSProperties = { width: '100%', boxSizing: 'border-box', fontSize: 40, fontWeight: 700, padding: '14px 12px', textAlign: 'center', borderRadius: 14 }
function PhotoClaim({ me, done }: { me: any; done: () => void }) {
  const [file, setFile] = useState<Blob | null>(null), [prev, setPrev] = useState(''), [amt, setAmt] = useState(''), [day, setDay] = useState(isoDate()), [busy, setBusy] = useState(false), [msg, setMsg] = useState(''), [ok, setOk] = useState(false)
  const ref = useRef<HTMLInputElement>(null)
  async function pick(f?: File) {
    if (!f) return; setMsg(''); setOk(false)
    try { const b = await shrink(f); setFile(b); setPrev(URL.createObjectURL(b)) } catch { setMsg('फोटो नहीं चली, दोबारा खींचें।') }
  }
  async function send() {
    if (!file) return setMsg('पहले फोटो खींचें।')
    setBusy(true); setMsg('')
    const path = `${me.org_id}/${me.id}/${Date.now()}.jpg`
    const up = await supabase.storage.from('claim-photos').upload(path, file, { contentType: 'image/jpeg' })
    if (up.error) { setBusy(false); return setMsg('फोटो नहीं गई: ' + up.error.message) }
    const { error } = await supabase.rpc('add_photo_claim', { p_date: day, p_amount: amt ? Number(amt) : null, p_path: path })
    if (error) { await supabase.storage.from('claim-photos').remove([path]); setBusy(false); return setMsg(error.message) }
    setBusy(false); setFile(null); setPrev(''); setAmt(''); setDay(isoDate()); setOk(true); done()
  }
  const dayBtn = (b: number, t: string) => <button type="button" onClick={() => setDay(dayIso(b))} className={day === dayIso(b) ? 'primary' : ''} style={{ flex: 1, fontSize: 22, padding: '12px 4px' }}>{t}</button>
  return <div className="card" style={{ display: 'grid', gap: 14, border: '2px solid #1f4fd8' }}>
    <input ref={ref} type="file" accept="image/*" capture="environment" hidden onChange={(e) => { pick(e.target.files?.[0]); e.target.value = '' }} />
    <button type="button" className="primary" onClick={() => ref.current?.click()} style={{ fontSize: 30, padding: '26px 8px', borderRadius: 16 }}>📷 {file ? 'दूसरी फोटो खींचें' : 'फोटो खींचें'}</button>
    {prev && <img src={prev} alt="" style={{ width: '100%', maxHeight: 260, objectFit: 'contain', borderRadius: 12, background: '#f1f3f8' }} />}
    <label style={{ fontSize: 22, textTransform: 'none', letterSpacing: 0 }}>रकम ₹ (अगर पता हो)
      <input inputMode="numeric" pattern="[0-9]*" placeholder="0" value={amt} onChange={(e) => setAmt(e.target.value.replace(/[^0-9.]/g, ''))} style={BIG} /></label>
    <label style={{ fontSize: 22, textTransform: 'none', letterSpacing: 0 }}>तारीख
      <input type="date" value={day} max={isoDate()} onChange={(e) => setDay(e.target.value)} style={{ ...BIG, fontSize: 30 }} /></label>
    <div style={{ display: 'flex', gap: 10 }}>{dayBtn(0, 'आज')}{dayBtn(1, 'कल')}{dayBtn(2, 'परसों')}</div>
    {msg && <p className="msg" style={{ fontSize: 20 }}>{msg}</p>}
    {ok && <p style={{ fontSize: 24, fontWeight: 700, color: '#0a8a3a', margin: 0 }}>✓ भेज दिया</p>}
    <button type="button" className="primary" disabled={busy || !file} onClick={send} style={{ fontSize: 32, padding: '22px 8px', borderRadius: 16 }}>{busy ? 'भेज रहे हैं…' : 'भेजें'}</button>
  </div>
}
function ClaimPhoto({ path }: { path: string }) {
  const [url, setUrl] = useState(''), [err, setErr] = useState(false)
  async function open() { const { data, error } = await supabase.storage.from('claim-photos').createSignedUrl(path, 300); if (error || !data) return setErr(true); setUrl(data.signedUrl) }
  if (err) return <div className="muted">Photo could not be opened.</div>
  return url ? <a href={url} target="_blank" rel="noreferrer"><img src={url} alt="Claim" style={{ width: '100%', maxHeight: 360, objectFit: 'contain', borderRadius: 10, background: '#f1f3f8' }} /></a> : <button type="button" onClick={open}>📷 View photo</button>
}
const pill = (s: string) => (s === 'Paid' ? 'Low' : s === 'Approved' ? 'Medium' : s === 'Rejected' ? 'Urgent' : 'High')
export default function Conveyance({ me }: { me: any }) {
  const qc = useQueryClient(), isAdmin = me.role === 'admin'
  const [st, setSt] = useState(isAdmin ? 'Pending' : ''), [tech, setTech] = useState(''), [month, setMonth] = useState(isoDate().slice(0, 7))
  const [amt, setAmt] = useState<Record<string, string>>({}), [why, setWhy] = useState<Record<string, string>>({}), [pick, setPick] = useState<string[]>([]), [msg, setMsg] = useState(''), [busy, setBusy] = useState(false)
  const { data, isLoading, error } = useQuery({ queryKey: ['conveyance'], queryFn: async () => {
    const { data, error } = await supabase.from('conveyance_claims').select('id,kind,category,reason,photo_path,claim_date,job_label,from_place,to_place,mode,amount,claimed_amount,status,admin_note,paid_at,created_at,employee_id,tech:employee_id(employee_name)').order('claim_date', { ascending: false }).order('created_at', { ascending: false }).limit(1000)
    if (error) throw error; return data as any[] } })
  const [adding, setAdding] = useState(false), [cat, setCat] = useState('Spare part / material'), [rsn, setRsn] = useState(''), [eamt, setEamt] = useState(''), [eday, setEday] = useState(isoDate())
  async function addOther(e: React.FormEvent) {
    e.preventDefault(); setMsg(''); setBusy(true)
    const { error } = await supabase.rpc('add_other_expense', { p_date: eday, p_category: cat, p_reason: rsn, p_amount: Number(eamt) })
    setBusy(false); if (error) return setMsg(error.message)
    setAdding(false); setRsn(''); setEamt(''); setMsg('Sent to the admin for approval.'); refresh()
  }
  const refresh = () => qc.invalidateQueries({ queryKey: ['conveyance'] })
  // admin side: photos of claims paid more than 60 days ago are deleted automatically to keep storage empty
  useEffect(() => {
    if (!isAdmin || !data) return
    const old = data.filter((r) => r.photo_path && r.status === 'Paid' && r.paid_at && Date.now() - new Date(r.paid_at).getTime() > 60 * 864e5)
    if (!old.length) return
    supabase.storage.from('claim-photos').remove(old.map((r) => r.photo_path)).then(({ error }) => { if (!error) supabase.rpc('clear_claim_photos', { p_ids: old.map((r) => r.id) }).then(refresh) })
  }, [data, isAdmin])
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
    {!isAdmin && (me.role === 'service' || (me.role === 'trainee' && me.trainee_kind !== 'sales')) && <PhotoClaim me={me} done={refresh} />}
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
      <div>{isAdmin && <b>{one(r.tech)?.employee_name} · </b>}{r.kind === 'Photo' ? <b>📷 Photo claim{Number(r.amount) === 0 ? ' (amount not typed)' : ''}</b> : r.kind === 'Other' ? <><b>{r.category}</b> · {r.reason}</> : <>{r.from_place} → {r.to_place}{r.mode ? ` · ${r.mode}` : ''}</>}</div>
      <div className="muted">{fmtDate(r.claim_date)}{r.kind === 'Photo' ? '' : r.kind === 'Other' ? ' · not for a job' : ` · ${r.job_label}`}</div>
      {r.photo_path && (isAdmin || r.status !== 'Paid') && <ClaimPhoto path={r.photo_path} />}
      {r.admin_note && <div className="muted">Admin: {r.admin_note}</div>}
      {isAdmin && st === 'Approved' && <label style={{ display: 'flex', flexDirection: 'row', alignItems: 'center', gap: 8, textTransform: 'none', letterSpacing: 0, fontFamily: 'inherit', fontSize: 14, color: 'inherit' }}><input type="checkbox" style={{ width: 18, height: 18, padding: 0 }} checked={pick.includes(r.id)} onChange={(e) => setPick(e.target.checked ? [...pick, r.id] : pick.filter((x) => x !== r.id))} />Select to pay</label>}
      {isAdmin && r.status === 'Pending' && <>
        <div className="bar"><input inputMode="decimal" placeholder={Number(r.amount) > 0 ? `Amount (${r.amount})` : "Type amount (needed)"} value={amt[r.id] ?? ''} onChange={(e) => setAmt({ ...amt, [r.id]: e.target.value })} /><input placeholder="Reason (needed to reject)" value={why[r.id] ?? ''} onChange={(e) => setWhy({ ...why, [r.id]: e.target.value })} /></div>
        <div className="bar"><button className="primary" disabled={busy} onClick={() => decide(r.id, true)}>Approve</button><button disabled={busy} onClick={() => decide(r.id, false)}>Reject</button></div>
      </>}
    </div>)}
  </section>
}
