import { useEffect, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { supabase } from './lib/supabase'
import { APP_NAME } from './lib/brand'
import { useRealtime } from './hooks/useRealtime'
import Login from './components/Login'
import Inquiries from './components/Inquiries'
import Followups from './components/Followups'
import Dashboard from './components/Dashboard'
import Team from './components/Team'
import Attendance from './components/Attendance'
import Inventory from './components/Inventory'
import SalesPacking from './components/SalesPacking'
import { Bell, NotifyPopup, syncPush } from './components/Notifications'
import { notifyTab } from './lib/notifyTarget'
import LangSwitch from './components/LangSwitch'
import Settings from './components/Settings'
import AfterSales from './components/AfterSales'
import Insights from './components/Insights'
import QuoteLibrary from './components/QuoteLibrary'
import Targets, { TargetsMini } from './components/Targets'
import Conveyance from './components/Conveyance'
import QuoteMaker from './components/QuoteMaker'
import Icon from './components/Icon'
import ServiceTeam from './components/ServiceTeam'
import TraineeLog, { TraineeLogs } from './components/Trainee'
import CustomerAppAdmin from './components/CustomerAppAdmin'
import { ClockGate, LockBar } from './components/ClockGate'
import { maybeAutoDownload } from './lib/excel'

function Shell({ session }: { session: any }) {
  const [inqFilter, setInqFilter] = useState('')
  const [tab, setTab] = useState<'dash' | 'inq' | 'fu' | 'pack' | 'team' | 'time' | 'inv' | 'set' | 'after' | 'ins' | 'quo' | 'qm' | 'conv' | 'tgt' | 'svc' | 'cust' | 'tlog' | 'tlogs'>('dash')
  const [menu, setMenu] = useState(false), [unlocked, setUnlocked] = useState(false)
  const conn = useRealtime()
  const { data: me, isLoading } = useQuery({
    queryKey: ['me'],
    queryFn: async () => (await supabase.from('employees').select('*').eq('auth_user_id', session.user.id).maybeSingle()).data
  })
  // Clock status: people the admin marked "must clock in on office network" clock in by hand; everyone else is clocked in automatically.
  const cs = useQuery({ queryKey: ['clock'], enabled: !!me?.active, refetchInterval: 60000, queryFn: async () => { const { data, error } = await supabase.rpc('clock_status'); if (error) throw error; return (data ?? {}) as any } })
  const manual = !!cs.data?.office_only
  useEffect(() => { if (cs.data?.clocked_in) setUnlocked(true) }, [cs.data?.clocked_in])
  // Automatic attendance: clocked in when the app opens signed-in, kept alive by a heartbeat, clocked out on sign-out.
  useEffect(() => {
    if (!me?.active || !cs.data) return
    const beat = () => { if (document.visibilityState === 'visible') supabase.rpc('heartbeat').then(() => {}) }
    const i = setInterval(beat, 120000)
    if (manual) return () => clearInterval(i)
    supabase.rpc('clock_in').then(() => {})
    const v = () => { if (document.visibilityState === 'visible') supabase.rpc('clock_in').then(() => {}) }
    document.addEventListener('visibilitychange', v)
    return () => { clearInterval(i); document.removeEventListener('visibilitychange', v) }
  }, [me?.id, me?.active, !!cs.data, manual])
  useEffect(() => { if (me?.active) { const t = setTimeout(() => maybeAutoDownload(me), 4000); return () => clearTimeout(t) } }, [me?.id])
  // Every time the app opens (and whenever it comes back to the front) the phone is re-linked to the signed-in person for phone notifications.
  useEffect(() => {
    if (!me?.active) return
    syncPush(); const v = () => { if (document.visibilityState === 'visible') syncPush() }
    document.addEventListener('visibilitychange', v); return () => document.removeEventListener('visibilitychange', v)
  }, [me?.id, me?.active])
  // On sign-out, unlink this phone from phone alerts, so the next person who signs in here never gets this person's alerts.
  const signOut = async () => {
    try { await supabase.rpc('clock_out') } catch {}
    try { if ('serviceWorker' in navigator) { const reg = await navigator.serviceWorker.getRegistration(); const sub = await reg?.pushManager.getSubscription(); if (sub) { await supabase.rpc('remove_push_subscription', { p_endpoint: sub.endpoint }); await sub.unsubscribe() } } } catch {}
    await supabase.auth.signOut()
  }
  const canInv = useQuery({ queryKey: ['inventory', 'can'], enabled: !!me?.active, queryFn: async () => !!(await supabase.rpc('can_update_inventory')).data })
  // Opening a notification (from the bell, the pop-up, or a tap on the phone notification) goes to the section it is about.
  const openNote = (n: { kind?: string; title?: string }) => { setInqFilter(''); setTab(notifyTab(n.kind, n.title, me?.role === 'sales' && me?.trainee_kind ? 'sales_trainee' : me?.role) as any); setMenu(false); window.scrollTo(0, 0) }
  const noteRef = useRef(openNote); noteRef.current = openNote
  useEffect(() => {
    const fromUrl = () => { const q = new URLSearchParams(location.search).get('open'); if (!q) return; try { noteRef.current(JSON.parse(q)) } catch { /* ignore a bad link */ } history.replaceState(null, '', location.pathname) }
    const fromSw = (e: MessageEvent) => { if (e.data?.type === 'open-note') noteRef.current(e.data) }
    fromUrl(); navigator.serviceWorker?.addEventListener('message', fromSw); return () => navigator.serviceWorker?.removeEventListener('message', fromSw)
  }, [])
  if (isLoading) return <p className="pad">Loading…</p>
  if (me?.active && cs.isLoading) return <p className="pad">Loading…</p>
  if (!me || !me.active) return <div className="card login"><p>Your account isn't linked to an active employee profile. Ask the administrator.</p><button onClick={() => supabase.auth.signOut()}>Sign out</button></div>
  // Who sees which menu items: technicians (role 'service') get only Inventory, Clock and Settings; sales get no Inventory or Team; admin gets everything.
  const items: string[][] = me.role === 'trainee'
    ? [['inv', 'Packing'], ['tlog', 'My day'], ...(me.trainee_kind !== 'sales' ? [['conv', 'Conveyance']] : []), ['time', 'Clock'], ['set', 'Settings']]
    : me.role === 'service'
    ? [['after', 'Jobs'], ['conv', 'Conveyance'], ['qm', 'Parts estimate'], ['inv', 'Inventory'], ['time', 'Clock'], ['set', 'Settings']]
    : me.role === 'service_admin'
    ? [['svc', 'Service team'], ['after', 'Give work'], ['qm', 'Parts estimate'], ['inv', 'Inventory'], ['time', 'Clock'], ['set', 'Settings']]
    : [...(me.role === 'sales' && me.trainee_kind ? [] : [['dash', 'Dashboard']]), ['inq', 'Inquiries'], ...(me.role === 'sales' && me.trainee_kind ? [] : [['quo', 'Quotations']]), ...(me.role === 'admin' || (me.role === 'sales' && !me.trainee_kind) ? [['tgt', 'Targets']] : []), ...(me.role === 'sales' && me.trainee_kind ? [['tlog', 'My day']] : []), ...(me.role === 'sales' && me.trainee_kind && !canInv.data ? [['inv', 'My packing']] : []), ...(me.role === 'sales' && me.trainee_kind ? [['tgt', 'Targets']] : []), ...(me.role === 'admin' || (me.role === 'sales' && !me.trainee_kind) ? [['qm', 'Quote maker']] : []), ...(me.role === 'sales' && me.trainee_kind ? [] : [['after', 'After-sales']]), ...(me.role === 'sales' && !canInv.data ? [['pack', 'Packing']] : []), ...(me.role === 'admin' ? [['svc', 'Service team'], ['conv', 'Conveyance']] : []), ['time', 'Clock'], ...(me.role === 'admin' ? [['inv', 'Inventory'], ['ins', 'Insights'], ['tlogs', 'Trainee logs'], ['team', 'Team'], ['cust', 'Customer app']] : canInv.data ? [['inv', 'Inventory']] : []), ['set', 'Settings']]
  const cur = items.some(([k]) => k === (tab === 'fu' ? 'inq' : tab)) ? (tab === 'fu' ? 'inq' : tab) : items[0][0] // a technician opens straight on Jobs
  if (manual && cs.data && !cs.data.clocked_in && !unlocked) return <ClockGate me={me} status={cs.data} />
  const locked = manual && cs.data && !cs.data.clocked_in
  return (
    <>
      <header><button className="burger" aria-label="Menu" onClick={() => setMenu(!menu)}>☰</button><img src="/logo.png" alt="" className="logo" onError={(e) => { (e.currentTarget as HTMLImageElement).style.display = 'none' }} /><b>{APP_NAME}</b>{/* live-sync status hidden: set to show again with <span className={`conn ${conn}`}>● {conn}</span> */}<LangSwitch /><span className="hbell"><Bell onOpen={openNote} /></span><span className="muted">{me.employee_name} ({me.role})</span>
        <button className="link" onClick={signOut}>Sign out</button></header>
      {!locked && <NotifyPopup me={me} onOpen={openNote} />}
      {locked && <LockBar status={cs.data} />}
      <main className={locked ? 'locked' : ''}>{cur === 'dash' && <div className="hello" style={{ display: 'flex', alignItems: 'center', gap: 12 }}><div style={{ minWidth: 0 }}><h2>{new Date().getHours() < 12 ? 'Good morning' : new Date().getHours() < 17 ? 'Good afternoon' : 'Good evening'}, {me.employee_name.split(' ')[0]}.</h2><p>Let’s move things forward.</p></div>{(me.role === 'sales' || me.role === 'admin') && <TargetsMini me={me} go={() => setTab('tgt')} />}</div>}{cur === 'dash' ? <Dashboard me={me} go={(t: string, f?: string) => { setInqFilter(f ?? ''); setTab(t as any) }} /> : cur === 'inq' ? <div key={inqFilter}><Inquiries me={me} startFu={tab === 'fu'} startFilter={inqFilter} /></div> : cur === 'fu' ? <Followups me={me} /> : cur === 'time' ? <Attendance me={me} /> : cur === 'pack' ? <SalesPacking me={me} /> : cur === 'inv' ? <div key={inqFilter}><Inventory me={me} start={inqFilter} /></div> : cur === 'set' ? <Settings me={me} /> : cur === 'after' ? <div key={inqFilter}><AfterSales me={me} start={inqFilter} /></div> : cur === 'ins' ? <Insights /> : cur === 'quo' ? <QuoteLibrary /> : cur === 'tgt' ? <Targets me={me} /> : cur === 'qm' ? <QuoteMaker me={me} /> : cur === 'conv' ? <Conveyance me={me} /> : cur === 'svc' ? <ServiceTeam /> : cur === 'tlog' ? <TraineeLog me={me} /> : cur === 'tlogs' ? <TraineeLogs /> : cur === 'cust' ? <CustomerAppAdmin me={me} /> : <Team />}</main>
      {menu && <div className="scrim" onClick={() => setMenu(false)} />}<nav className={menu ? 'open' : ''}>{items.map(([k, l]) => <button key={k} className={`a-${k}${cur === k ? ' on' : ''}`} onClick={() => { setInqFilter(''); setTab(k as any); setMenu(false) }}><span className="ico"><Icon name={k} /></span>{l}</button>)}</nav>
    </>
  )
}
export default function App() {
  const [session, setSession] = useState<any>(undefined)
  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session))
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => setSession(s))
    return () => sub.subscription.unsubscribe()
  }, [])
  if (session === undefined) return <p className="pad">Loading…</p>
  return session ? <Shell session={session} /> : <Login />
}
