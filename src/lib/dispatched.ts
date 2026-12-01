// An order counts as dispatched when it is marked so, or when every item ordered has gone out in dispatched parts.
export function fullySent(r: any): boolean {
  if (r.dispatched_at) return true
  const parts = (r.dispatch_parts ?? []).filter((p: any) => p.status === 'dispatched')
  if (!parts.length || (r.dispatch_parts ?? []).some((p: any) => p.status === 'ready')) return false
  const sent = new Map<string, number>()
  for (const p of parts) for (const i of p.dispatch_part_items ?? []) sent.set(i.product_name, (sent.get(i.product_name) ?? 0) + Number(i.quantity ?? 0))
  const items = r.inquiry_items ?? []
  return items.length > 0 && items.every((i: any) => (sent.get(i.product_name_snapshot) ?? 0) >= Number(i.quantity ?? 0))
}
export const lastSent = (r: any): string => (r.dispatch_parts ?? []).map((p: any) => p.sent_at).filter(Boolean).sort().pop() ?? r.dispatched_at ?? ''
