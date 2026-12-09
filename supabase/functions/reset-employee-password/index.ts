// Hermora: the admin sets a new password for an employee. Deploy as an Edge Function named reset-employee-password (keep "Verify JWT" on).
import { createClient } from 'npm:@supabase/supabase-js@2'

const cors: Record<string, string> = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-supabase-api-version', 'Access-Control-Max-Age': '86400' }
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...cors, 'Content-Type': 'application/json' } })

Deno.serve(async (req) => {
  // answer the browser's pre-check, allowing whatever headers it asks about
  if (req.method === 'OPTIONS') return new Response('ok', { headers: { ...cors, 'Access-Control-Allow-Headers': req.headers.get('Access-Control-Request-Headers') ?? cors['Access-Control-Allow-Headers'] } })
  try {
    const url = Deno.env.get('SUPABASE_URL')!, anon = Deno.env.get('SUPABASE_ANON_KEY')!, svc = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
    const { employee_id, new_password, password } = await req.json()
    if (!employee_id || !new_password || !password) return json({ error: 'Fill in all the boxes' })
    if (String(new_password).length < 8) return json({ error: 'The new password must be at least 8 characters' })

    // who is asking: must be a signed-in admin
    const caller = createClient(url, anon, { global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } } })
    const { data: u } = await caller.auth.getUser()
    if (!u?.user?.email) return json({ error: 'Please sign in again' })
    const { data: isAdmin } = await caller.rpc('is_admin')
    if (!isAdmin) return json({ error: 'Only the admin can reset a password' })
    const { data: orgId } = await caller.rpc('current_org_id')

    // the admin must type their OWN password to confirm
    const check = createClient(url, anon, { auth: { persistSession: false } })
    const { error: pe } = await check.auth.signInWithPassword({ email: u.user.email, password: String(password) })
    if (pe) return json({ error: 'Your own password is not correct' })

    // the employee must belong to the same organisation
    const admin = createClient(url, svc, { auth: { persistSession: false } })
    const { data: emp } = await admin.from('employees').select('id, employee_name, org_id, auth_user_id').eq('id', employee_id).maybeSingle()
    if (!emp || emp.org_id !== orgId || !emp.auth_user_id) return json({ error: 'Employee not found' })

    const { error } = await admin.auth.admin.updateUserById(emp.auth_user_id, { password: String(new_password) })
    if (error) return json({ error: error.message })
    return json({ message: `Password changed for ${emp.employee_name}. Tell them the new password.` })
  } catch (e) {
    return json({ error: String((e as Error).message ?? e) })
  }
})
