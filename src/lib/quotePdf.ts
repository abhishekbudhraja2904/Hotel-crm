import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage, type PDFImage } from 'pdf-lib'

// The OFORT quotation (Proforma Invoice), drawn as a real A4 PDF. Nothing here is saved anywhere: prices live only in the file that is made.
export type QItem = { id: string; on: boolean; name: string; lines: string[]; hsn: string; note: string; qty: string; list: string; special: string; free: boolean }
export type QRow = { id: string; on: boolean; label: string; lines: string[]; value: string; amount?: string }
export type QData = {
  piNo: string; date: string; property: string; city: string
  custName: string; address: string; gstn: string; contact: string; email: string
  attendedBy: string; attendedPhone: string; payTerms: string
  items: QItem[]; install: QRow[]; freight: QRow[]
  notes: string[]; remarks: string[]; gstRate: string
}

export const IMG_FILES: Record<string, string> = { letterhead: 'letterhead.png', stamp: 'stamp.png' }

export const DECLARATION = [
  'Goods once sold are neither returnable nor exchangeable under any circumstances.',
  'Customer should check the items at the time of delivery. Our responsibility ceases thereafter.',
  'Delivery after receiving PO along with 100% advance payment in name "OFORT Technologies."',
  'Acceptance of this Offer/ PO/ PI confirms its correctness in all respects.',
  'Warranty is 12 months unless otherwise mentioned. Warranty does not extend to any part/ unit which has been damaged due to misuse, tampering, neglect, accident, improper handling, repair & service by any agency not authorised by OFORT Technologies.',
  'No Warranty on Proximity Card/ Band/ Tag, Power Supply, Battery, Energy Saving Switch and RFID Reader/ Tag.',
  'All disputes are subjected to the exclusive jurisdiction of the courts in Delhi only.',
]
export const BANK = ['Bank: IDFC First Bank', 'Branch: New Delhi - Chittaranjan Park Branch, Upper & Lower Ground Floor, South Delhi-110019', 'Account No: 83750369736', 'NEFT / IFSC Code: IDFB0020213', 'Name: Ofort Technologies Private Limited']

export const num = (s: string) => { const n = parseFloat(String(s ?? '').replace(/,/g, '')); return isFinite(n) ? n : 0 }
export const inr = (n: number) => n.toLocaleString('en-IN', { maximumFractionDigits: 2, minimumFractionDigits: n % 1 ? 2 : 0 })
export const lineAmount = (it: QItem) => (it.free ? 0 : num(it.special) * num(it.qty))
export function totals(d: QData) {
  const a = d.items.filter((i) => i.on).reduce((s, i) => s + lineAmount(i), 0)
  const sum = (rows: QRow[]) => rows.filter((r) => r.on).reduce((s, r) => s + num(r.amount ?? ''), 0)
  const b = sum(d.install), c = sum(d.freight), taxable = a + b + c
  const rate = num(d.gstRate), gst = Math.round(taxable * rate) / 100
  return { a, b, c, taxable, rate, gst, grand: taxable + gst }
}
const roman = (n: number) => ['i', 'ii', 'iii', 'iv', 'v', 'vi', 'vii', 'viii', 'ix', 'x', 'xi', 'xii', 'xiii', 'xiv', 'xv', 'xvi', 'xvii', 'xviii', 'xix', 'xx'][n] ?? String(n + 1)
// The standard PDF fonts only know Latin-1: swap anything else for a plain look-alike.
const clean = (s: string) => String(s ?? '').replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, '-').replace(/•/g, '*').replace(/₹/g, 'Rs.').replace(/[^\x09\x0a\x20-\x7e\xa0-\xff]/g, '')
const NAVY = rgb(0.07, 0.2, 0.45), GREY = rgb(0.9, 0.92, 0.95), LINE = rgb(0.55, 0.58, 0.62), INK = rgb(0.08, 0.08, 0.1)

export async function makeQuotePdf(d: QData, imgBytes: Record<string, Uint8Array>): Promise<Uint8Array> {
  const pdf = await PDFDocument.create()
  const F = await pdf.embedFont(StandardFonts.Helvetica), B = await pdf.embedFont(StandardFonts.HelveticaBold)
  const imgs: Record<string, PDFImage> = {}
  for (const k of Object.keys(imgBytes)) imgs[k] = await pdf.embedPng(imgBytes[k])

  const W = 595.28, H = 841.89, M = 28, CW = W - 2 * M, BOT = 52
  // table columns: S.No | Description | (no picture column) | Qty | List | Special | Amount
  // one price column ('price per piece') unless some product was given a list price too
  const single = !d.items.some((i) => i.on && num(i.list) > 0)
  const cw = single ? [26, 358, 0, 34, 0, 61, 60] : [26, 302, 0, 34, 56, 61, 60]
  const cx: number[] = []; cw.reduce((x, w, i) => { cx[i] = M + x; return x + w }, 0)
  let page!: PDFPage, y = 0
  const pages: PDFPage[] = []
  const newPage = () => { page = pdf.addPage([W, H]); pages.push(page); y = H - M }
  const wrap = (t: string, f: PDFFont, size: number, w: number): string[] => {
    const out: string[] = []
    for (const para of clean(t).split('\n')) {
      let cur = ''
      for (const word of para.split(/\s+/).filter(Boolean)) {
        const tryl = cur ? cur + ' ' + word : word
        if (f.widthOfTextAtSize(tryl, size) <= w) cur = tryl
        else { if (cur) out.push(cur); cur = word; while (f.widthOfTextAtSize(cur, size) > w && cur.length > 1) { let n = cur.length - 1; while (n > 1 && f.widthOfTextAtSize(cur.slice(0, n), size) > w) n--; out.push(cur.slice(0, n)); cur = cur.slice(n) } }
      }
      out.push(cur)
    }
    return out
  }
  const text = (t: string, x: number, yy: number, size = 8, f = F, color = INK) => page.drawText(clean(t), { x, y: yy, size, font: f, color })
  const right = (t: string, xr: number, yy: number, size = 8, f = F) => text(t, xr - f.widthOfTextAtSize(clean(t), size), yy, size, f)
  const box = (x: number, yy: number, w: number, h: number, fill?: any) => page.drawRectangle({ x, y: yy, width: w, height: h, borderColor: LINE, borderWidth: 0.6, color: fill })
  const need = (h: number) => { if (y - h < BOT) { newPage(); tableHead() } }

  function tableHead() {
    const h = 22
    box(M, y - h, CW, h, GREY)
    const heads = ['S. No.', 'DESCRIPTION', '', 'Qty (No)', 'List Price (INR)', single ? 'Price per piece (INR)' : 'Special Promotion Price (INR)', 'Amount Before GST (INR)']
    heads.forEach((t, i) => {
      if (i === 2 || (i === 4 && single)) return
      if (i > 0) page.drawLine({ start: { x: cx[i], y }, end: { x: cx[i], y: y - h }, thickness: 0.6, color: LINE })
      const lines = i === 1 || i === 2 ? [t] : wrap(t, B, 6.5, cw[i] - 4)
      lines.slice(0, 3).forEach((l, k) => {
        const w = B.widthOfTextAtSize(l, i === 1 ? 8 : 6.5)
        text(l, i === 1 ? cx[i] + (cw[i] - w) / 2 : cx[i] + (cw[i] - w) / 2, y - 9 - k * 7.5 + (lines.length === 1 ? -3 : 0), i === 1 ? 8 : 6.5, B)
      })
    })
    y -= h
  }

  // ---------- page 1 header ----------
  newPage()
  const lh = imgs.letterhead
  if (lh) { const w = CW, h = (lh.height / lh.width) * w; page.drawImage(lh, { x: M, y: y - h, width: w, height: h }); y -= h + 6 }
  box(M, y - 26, CW, 26, NAVY); text('Hotel Lock Offer', M + 12, y - 18, 16, B, rgb(1, 1, 1))
  const pi = `P.I. NO.  ${clean(d.piNo)}      DATE  ${clean(d.date)}`
  page.drawText(pi, { x: M + CW - 10 - B.widthOfTextAtSize(pi, 9), y: y - 17, size: 9, font: B, color: rgb(1, 1, 1) }); y -= 26

  // customer / payment block
  const half = CW / 2
  const left: string[] = [d.custName, d.address, d.contact ? 'Contact No.: ' + d.contact : '', d.email ? 'Email: ' + d.email : ''].filter(Boolean)
  const leftLines = left.flatMap((l) => wrap(l, F, 8.5, half - 14))
  const hdr = 14, bh = hdr + Math.max(leftLines.length * 11, 50) + 4
  box(M, y - bh, half, bh); box(M + half, y - bh, half, bh)
  box(M, y - hdr, half, hdr, GREY); box(M + half, y - hdr, half, hdr, GREY)
  text("Customer's Name & Address:", M + 6, y - 10, 8, B); text('Purchase Order Details', M + half + 6, y - 10, 8, B)
  leftLines.forEach((l, i) => text(l, M + 6, y - hdr - 12 - i * 11, 8.5, i === 0 ? B : F))
  const rx = M + half + 6
  text("Customer's GSTN No:", rx, y - hdr - 12, 8, B); text(d.gstn, rx + 82, y - hdr - 12, 8.5)
  text('Inquiry Attended by:', rx, y - hdr - 25, 8, B); text([d.attendedBy, d.attendedPhone].filter(Boolean).join('  -  '), rx + 82, y - hdr - 25, 8.5)
  text('Payment Terms:', rx, y - hdr - 38, 8, B); text(d.payTerms, rx + 82, y - hdr - 38, 8.5)
  y -= bh + 8

  const intro = `Hotel Lock Management Solution for your hotel property ${d.property || ''}${d.city ? ' in ' + d.city : ''}`
  text('A', M + 6, y - 10, 9, B); text(intro, M + 28, y - 10, 9, B); y -= 18
  tableHead()

  // ---------- items ----------
  const on = d.items.filter((i) => i.on)
  on.forEach((it, idx) => {
    const dw = cw[1] - 10
    const nameL = wrap(it.name, B, 8.5, dw), body = [...it.lines, ...(single && it.note ? [it.note] : [])].flatMap((l) => wrap(l, F, 7.5, dw))
    const hsn = it.hsn ? [`HSN Code: ${it.hsn}`] : []
    const textH = 6 + nameL.length * 10.5 + (body.length + hsn.length) * 9.4 + 6
    const h = Math.max(textH, 40)
    need(h)
    const top = y
    box(M, y - h, CW, h)
    for (let i = 1; i < 7; i++) if (i !== 2 && !(i === 4 && single)) page.drawLine({ start: { x: cx[i], y: top }, end: { x: cx[i], y: top - h }, thickness: 0.6, color: LINE })
    text(roman(idx), cx[0] + 7, top - 14, 8.5, B)
    let ty = top - 14
    nameL.forEach((l) => { text(l, cx[1] + 5, ty, 8.5, B); ty -= 10.5 })
    ;[...body, ...hsn].forEach((l) => { text(l, cx[1] + 5, ty + 1, 7.5); ty -= 9.4 })
    right(String(num(it.qty) || ''), cx[3] + cw[3] - 4, top - 14, 8.5)
    if (!single) right(it.list ? inr(num(it.list)) : '', cx[4] + cw[4] - 4, top - 14, 8.5)
    right(it.special ? inr(num(it.special)) : '', cx[5] + cw[5] - 4, top - 14, 8.5, B)
    right(it.free ? 'FREE' : inr(lineAmount(it)), cx[6] + cw[6] - 4, top - 14, 8.5, B)
    if (it.note && !single) wrap(it.note, F, 6.5, cw[4] - 6).forEach((l, k) => text(l, cx[4] + 3, top - 30 - k * 8, 6.5))
    y -= h
  })
  const t = totals(d)
  need(20)
  box(M, y - 20, CW, 20, GREY); right('Total A (INR)', cx[6] - 6, y - 13, 9, B); right(inr(t.a), cx[6] + cw[6] - 4, y - 13, 9.5, B); y -= 20

  // ---------- B and C ----------
  const sect = (letter: string, title: string, rows: QRow[]) => {
    const act = rows.filter((r) => r.on)
    if (!act.length) return
    need(30); y -= 8
    text(letter, M + 6, y - 10, 9, B); text(title, M + 28, y - 10, 9, B); y -= 16
    act.forEach((r, i) => {
      const dw = cw[0] + cw[1] - 40, lab = wrap(r.label, B, 8.5, dw), body = r.lines.flatMap((l) => wrap(l, F, 7.5, dw))
      const val = wrap(num(r.amount ?? '') > 0 ? `Rs. ${inr(num(r.amount ?? ''))}` : r.value, B, 8, cw[3] + cw[4] + cw[5] + cw[6] - 8)
      const h = Math.max(8 + lab.length * 10.5 + body.length * 9.4 + 4, 8 + val.length * 10 + 4, 22)
      need(h)
      box(M, y - h, CW, h)
      page.drawLine({ start: { x: cx[3], y }, end: { x: cx[3], y: y - h }, thickness: 0.6, color: LINE })
      text(roman(i), M + 7, y - 14, 8.5, B)
      let ty = y - 14; lab.forEach((l) => { text(l, M + 32, ty, 8.5, B); ty -= 10.5 }); body.forEach((l) => { text(l, M + 32, ty + 1, 7.5); ty -= 9.4 })
      val.forEach((l, k) => text(l, cx[3] + 4, y - 14 - k * 10, 8, B))
      y -= h
    })
  }
  sect('B', 'Installation/ Commissioning Charge', d.install)
  sect('C', 'Freight', d.freight)

  // ---------- notes ----------
  const notes = d.notes.map((n) => n.trim()).filter(Boolean)
  if (notes.length) {
    need(24 + notes.length * 10); y -= 10
    text('Note:', M + 4, y - 9, 8.5, B); y -= 14
    notes.forEach((n, i) => { const ls = wrap(n, F, 8, CW - 30); need(ls.length * 10 + 2); text(String(i + 1), M + 8, y - 8, 8, B); ls.forEach((l, k) => text(l, M + 24, y - 8 - k * 10, 8)); y -= ls.length * 10 + 2 })
  }

  // ---------- totals box ----------
  need(86); y -= 8
  const tx = M + CW * 0.52, tww = CW - (tx - M)
  const row = (label: string, val: string, bold = false, fill?: any) => { box(tx, y - 18, tww, 18, fill); text(label, tx + 6, y - 12, bold ? 9.5 : 8.5, B); right(val, tx + tww - 6, y - 12, bold ? 10 : 9, bold ? B : F); y -= 18 }
  row('Total Taxable Value (INR)  A to C', inr(t.taxable))
  row(`GST Amount @ ${t.rate}%  (extra)`, inr(t.gst))
  row('Grand TOTAL (INR)', inr(t.grand), true, GREY)
  const rem = d.remarks.map((n) => n.trim()).filter(Boolean)
  if (rem.length) {
    const ry = y + 54
    let yy = ry - 4
    text('Remarks:', M + 4, yy - 6, 8.5, B); yy -= 14
    rem.forEach((n, i) => { wrap(n, F, 7.5, tx - M - 30).forEach((l, k) => { if (yy > y - 30) { text((k ? '' : String(i + 1) + '  ') + l, M + (k ? 16 : 6), yy - 6, 7.5); yy -= 9 } }) })
  }
  y -= 6; text('E.& O.E.', M + 4, y - 8, 8, B); y -= 18

  // ---------- declaration, bank, signature ----------
  const advPct = /(\d+(?:\.\d+)?)\s*%/.exec(d.payTerms ?? '')?.[1]
  const decl = DECLARATION.map((l) => (advPct ? l.replace('100% advance payment', `${advPct}% advance payment`) : l)).flatMap((l) => wrap(l, F, 7, CW - 8))
  need(decl.length * 8.6 + 14 + 120)
  text('Declaration :', M + 4, y - 8, 8, B); y -= 13
  decl.forEach((l) => { text(l, M + 4, y - 7, 7); y -= 8.6 })
  y -= 8
  const bh2 = 92
  box(M, y - bh2, CW, bh2); page.drawLine({ start: { x: M + CW * 0.55, y }, end: { x: M + CW * 0.55, y: y - bh2 }, thickness: 0.6, color: LINE })
  text('Our Bank Account details:', M + 6, y - 11, 8.5, B)
  BANK.flatMap((l) => wrap(l, F, 7.5, CW * 0.55 - 14)).forEach((l, i) => text(l, M + 6, y - 24 - i * 10, 7.5))
  const sx = M + CW * 0.55
  text('For  OFORT Technologies', sx + 10, y - 11, 8.5, B)
  const st = imgs.stamp; if (st) page.drawImage(st, { x: sx + 40, y: y - 76, width: 54, height: (st.height / st.width) * 54 })
  text("Receiver's Signatures With Stamp", M + 6, y - bh2 + 6, 7, F)
  text('Authorised Signatory', sx + CW * 0.45 - 80, y - bh2 + 6, 7.5, B)
  y -= bh2

  const n = pages.length
  pages.forEach((p, i) => { const s = `Page ${i + 1} of ${n}  |  ${clean(d.piNo)}`; p.drawText(s, { x: W - M - F.widthOfTextAtSize(s, 7), y: 24, size: 7, font: F, color: LINE }) })
  return pdf.save()
}
