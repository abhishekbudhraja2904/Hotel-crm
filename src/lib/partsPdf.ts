import { PDFDocument, StandardFonts, rgb } from 'pdf-lib'
import { inr } from './quotePdf'

export type PartLine = { name: string; room?: string; qty: number; rate: number; amount: number }
const clean = (s: string) => String(s ?? '').replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, '-').replace(/₹/g, 'Rs.').replace(/[^\x09\x0a\x20-\x7e\xa0-\xff]/g, '')
const NAVY = rgb(0.07, 0.2, 0.45), GREY = rgb(0.9, 0.92, 0.95), LINE = rgb(0.55, 0.58, 0.62), INK = rgb(0.08, 0.08, 0.1)

// One simple page: company letterhead, the parts with their room numbers, the estimated total.
export async function makePartsPdf(d: { date: string; who: string; phone: string; city: string; lines: PartLine[]; extraName: string; extra: number; sub: number; rate: number; gst: number; total: number }, letterhead?: Uint8Array): Promise<Uint8Array> {
  const pdf = await PDFDocument.create(), F = await pdf.embedFont(StandardFonts.Helvetica), B = await pdf.embedFont(StandardFonts.HelveticaBold)
  const W = 595, H = 842, M = 36, CW = W - 2 * M
  let page = pdf.addPage([W, H]), y = H - M
  const txt = (s: string, x: number, yy: number, size = 10, f = F, color = INK) => page.drawText(clean(s), { x, y: yy, size, font: f, color })
  const right = (s: string, xr: number, yy: number, size = 10, f = F, color = INK) => { const t = clean(s); page.drawText(t, { x: xr - f.widthOfTextAtSize(t, size), y: yy, size, font: f, color }) }
  if (letterhead) { const im = await pdf.embedPng(letterhead), h = (im.height / im.width) * CW; page.drawImage(im, { x: M, y: y - h, width: CW, height: h }); y -= h + 8 }
  page.drawRectangle({ x: M, y: y - 26, width: CW, height: 26, color: NAVY }); txt('Spare Parts Estimate', M + 12, y - 18, 15, B, rgb(1, 1, 1)); right(`DATE  ${d.date}`, M + CW - 10, y - 17, 9, B, rgb(1, 1, 1)); y -= 26
  if (d.who.trim() || d.phone.trim() || d.city.trim()) {
    y -= 20; txt('Customer', M, y, 8, B, LINE)
    if (d.who.trim()) { y -= 14; txt(d.who.trim(), M, y, 11, B) }
    const sub = [d.phone.trim() && `Phone: ${d.phone.trim()}`, d.city.trim() && `City: ${d.city.trim()}`].filter(Boolean).join('     ')
    if (sub) { y -= 14; txt(sub, M, y, 10) }
  }
  y -= 18
  // columns: No. | Part | Room no. | Qty | Rate | Amount (text shrinks to fit its column)
  const fit = (t: string, size: number, w: number, f = F) => { let sz = size; while (sz > 5.5 && f.widthOfTextAtSize(clean(t), sz) > w) sz -= 0.5; return sz }
  const cx = [M, M + 30, M + 196, M + 336, M + 404]
  const roomLines = (t: string, size: number) => { const out: string[] = []; let cur = ''; for (const w of clean(t).split(/\s+/).filter(Boolean)) { const tr = cur ? cur + ' ' + w : w; if (B.widthOfTextAtSize(tr, size) <= 132) cur = tr; else { if (cur) out.push(cur); cur = w } } if (cur) out.push(cur); return out }
  const row = (a: string[], f = F, bg?: any) => {
    const head = f === B && !!bg, rl = head ? [a[2]] : roomLines(a[2], 11), rh = Math.max(20, rl.length * 14 + 6)
    if (y - rh < 90) { page = pdf.addPage([W, H]); y = H - M }
    if (bg) page.drawRectangle({ x: M, y: y - rh + 3, width: CW, height: rh, color: bg })
    txt(a[0], cx[0] + 6, y - 11, 9, f); txt(a[1], cx[1], y - 11, fit(a[1], 9, 160, f), f)
    rl.forEach((l, k) => txt(l, cx[2], y - 12 - k * 14, head ? 9 : 11, B))
    right(a[3], cx[3] + 30, y - 11, 9, f); right(a[4], cx[4] + 40, y - 11, 9, f); right(a[5], M + CW - 6, y - 11, 9, f)
    page.drawLine({ start: { x: M, y: y - rh }, end: { x: M + CW, y: y - rh }, thickness: 0.5, color: LINE }); y -= rh
  }
  page.drawLine({ start: { x: M, y: y + 3 }, end: { x: M + CW, y: y + 3 }, thickness: 0.5, color: LINE })
  row(['No.', 'Part', 'Room no.', 'Qty', 'Rate (Rs.)', 'Amount (Rs.)'], B, GREY)
  d.lines.forEach((l, i) => row([String(i + 1), l.name, l.room ?? '', String(l.qty), inr(l.rate), inr(l.amount)]))
  if (d.extra > 0) row(['', d.extraName.trim() || 'Other charges', '', '', '', inr(d.extra)])
  y -= 4
  txt('Total', M + 10, y - 13, 10); right(`Rs. ${inr(d.sub)}`, M + CW - 8, y - 13, 10); y -= 18
  txt(`GST @ ${d.rate}%`, M + 10, y - 13, 10); right(`Rs. ${inr(d.gst)}`, M + CW - 8, y - 13, 10); y -= 20
  page.drawRectangle({ x: M, y: y - 22, width: CW, height: 24, color: GREY }); txt('Estimated total (with GST)', M + 10, y - 15, 11, B); right(`Rs. ${inr(d.total)}`, M + CW - 8, y - 15, 12, B); y -= 40
  txt('This is an estimate only, as per our spare parts price list.', M, y, 9)
  return pdf.save()
}
