// Which section of the app a notification belongs to. `kind` comes from the database; phone notifications may only carry
// the title, so the title is read as a fallback.
export function notifyTab(kind: string | undefined, title: string | undefined, role: string): string {
  const k = (kind ?? '').toLowerCase(), t = (title ?? '').toLowerCase()
  const svcSide = role === 'service' ? 'after' : 'svc'
  // a sales trainee gets packing work to do (their packing list), but otherwise sees what a salesperson sees
  if (role === 'sales_trainee') { if (/^packing|^collect/.test(k) || /new packing work|packing cancelled/.test(t)) return 'inv'; role = 'sales' }
  if (/^packing|^collect|^paid/.test(k) || /pack|carton|dispatch|collect|payment|paid/.test(t)) return role === 'sales' ? 'pack' : 'inv'
  if (k === 'ticket' || /ticket|\bs-\d{3}\b/.test(t)) return svcSide
  if (/repair|install|ack|acknowledge|job|box/.test(k + ' ' + t)) return role === 'service' || role === 'sales' ? 'after' : svcSide
  if (/follow|inquiry|enquiry|quotation|quote|lead/.test(k + ' ' + t)) return /quot/.test(k + ' ' + t) ? 'quo' : 'inq'
  return role === 'trainee' ? 'tlog' : role === 'service' ? 'after' : role === 'service_admin' ? 'svc' : 'dash'
}
