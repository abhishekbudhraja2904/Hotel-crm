import { useQuery } from '@tanstack/react-query'
import { supabase } from './supabase'
import { defaultItems, defaultInstall, defaultFreight, defaultNotes, defaultRemarks } from './quoteDefaults'
import type { QItem, QRow } from './quotePdf'

// The quotation wording, set once by the admin and used by everyone: products and their descriptions, extras, notes, remarks, GST and payment terms.
// Prices are never part of it.
export type QTemplate = { items: QItem[]; install: QRow[]; freight: QRow[]; notes: string[]; remarks: string[]; gstRate: string; payTerms: string }
export const standardTemplate = (): QTemplate => ({ items: defaultItems(), install: defaultInstall(), freight: defaultFreight(), notes: defaultNotes(), remarks: defaultRemarks(), gstRate: '18', payTerms: '100% Advance' })
const arr = (a: any, d: any[]) => (Array.isArray(a) ? a : d)
export function normTemplate(v: any): QTemplate {
  const s = standardTemplate()
  if (!v || typeof v !== 'object') return s
  const item = (i: any): QItem => ({ id: String(i.id ?? 'x' + Math.random().toString(36).slice(2, 8)), on: i.on !== false, name: String(i.name ?? ''), lines: arr(i.lines, []).map(String), hsn: String(i.hsn ?? ''), note: String(i.note ?? ''), qty: String(i.qty ?? ''), list: '', special: '', free: !!i.free })
  const row = (r: any): QRow => ({ id: String(r.id ?? 'r' + Math.random().toString(36).slice(2, 8)), on: r.on !== false, label: String(r.label ?? ''), lines: arr(r.lines, []).map(String), value: String(r.value ?? '') })
  return {
    items: Array.isArray(v.items) ? v.items.map(item) : s.items, install: Array.isArray(v.install) ? v.install.map(row) : s.install, freight: Array.isArray(v.freight) ? v.freight.map(row) : s.freight,
    notes: Array.isArray(v.notes) ? v.notes.map(String) : s.notes, remarks: Array.isArray(v.remarks) ? v.remarks.map(String) : s.remarks,
    gstRate: v.gstRate != null && v.gstRate !== '' ? String(v.gstRate) : s.gstRate, payTerms: v.payTerms != null ? String(v.payTerms) : s.payTerms,
  }
}
export function useQuoteTemplate() {
  return useQuery({ queryKey: ['quote-template'], queryFn: async () => {
    const { data } = await supabase.from('org_settings').select('value').eq('key', 'quoteTemplate').maybeSingle()
    return normTemplate(data?.value) } })
}
