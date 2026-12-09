import { rgb, type PDFPage } from 'pdf-lib'

// The OFORT Technologies wordmark, drawn as pure vector shapes (no picture, so it stays sharp at any size).
// "OFORT" = heavy red letters; "Technologies" = wide navy techno letters built from strokes; blue arrow underneath.
const OFORT_W = 662.0
const OFORT_PATHS = ['M134 50Q134 75.3 117.5 88.5Q101 101.7 70.7 101.7Q40.5 101.7 24.1 88.6Q7.7 75.4 7.7 50Q7.7 24.6 24.1 11.4Q40.5 -1.7 70.7 -1.7Q101 -1.7 117.5 11.5Q134 24.7 134 50ZM46.1 45.3V54.7Q46.1 65.3 52.4 71.5Q58.7 77.8 70.7 77.8Q82.8 77.8 89.2 71.5Q95.6 65.3 95.6 54.7V45.3Q95.6 34.7 89.2 28.5Q82.8 22.2 70.7 22.2Q58.7 22.2 52.4 28.5Q46.1 34.7 46.1 45.3Z', 'M156.3 0H250.8V24H193.9V41.1H242.8V64.1H193.9V100H156.3Z', 'M393.2 50Q393.2 75.3 376.7 88.5Q360.2 101.7 329.9 101.7Q299.6 101.7 283.2 88.6Q266.8 75.4 266.8 50Q266.8 24.6 283.2 11.4Q299.6 -1.7 329.9 -1.7Q360.2 -1.7 376.7 11.5Q393.2 24.7 393.2 50ZM305.3 45.3V54.7Q305.3 65.3 311.5 71.5Q317.8 77.8 329.9 77.8Q342 77.8 348.4 71.5Q354.7 65.3 354.7 54.7V45.3Q354.7 34.7 348.4 28.5Q342 22.2 329.9 22.2Q317.8 22.2 311.5 28.5Q305.3 34.7 305.3 45.3Z', 'M503.9 58.1 529.9 100H487.7L467 63.5H453V100H415.5V0H487Q499.6 0 508.6 4.1Q517.5 8.3 522 15.3Q526.5 22.4 526.5 30.7Q526.5 39.8 520.7 47.2Q514.9 54.7 503.9 58.1ZM477.7 22.8H453V41.3H477.7Q482.1 41.3 485.2 38.6Q488.2 35.9 488.2 32Q488.2 28.1 485.2 25.4Q482.1 22.8 477.7 22.8Z', 'M617.1 25.6V100H579.6V25.6H541.1V0H655.4V25.6Z']

type Sk = { d: string; fill?: boolean }
// Technologies letters on a grid: baseline y=100, capital/ascender top y=0, x-height top y=30, descender to y=130. Stroke width 9.
const T_LETTERS: Record<string, { w: number; s: Sk[] }> = {
  T: { w: 72, s: [{ d: 'M0 4.5 H72' }, { d: 'M36 4.5 V100' }] },
  e: { w: 62, s: [{ d: 'M5 68 L56 61 C56 44 50 34.5 31 34.5 C12 34.5 5 44 5 66 C5 88 12 95.5 31 95.5 C44 95.5 52 92 57 83' }] },
  c: { w: 56, s: [{ d: 'M54 44 C50 37 42 34.5 30 34.5 C12 34.5 5 44 5 65 C5 86 12 95.5 30 95.5 C42 95.5 50 92 54 86' }] },
  h: { w: 58, s: [{ d: 'M6.5 0 V100' }, { d: 'M6.5 58 C6.5 42 14 34.5 30 34.5 C46 34.5 51.5 42 51.5 58 V100' }] },
  n: { w: 58, s: [{ d: 'M6.5 30 V100' }, { d: 'M6.5 58 C6.5 42 14 34.5 30 34.5 C46 34.5 51.5 42 51.5 58 V100' }] },
  o: { w: 64, s: [{ d: 'M32 34.5 C50 34.5 59 44 59 65 C59 86 50 95.5 32 95.5 C14 95.5 5 86 5 65 C5 44 14 34.5 32 34.5 Z' }] },
  l: { w: 14, s: [{ d: 'M6.5 0 V100' }] },
  g: { w: 62, s: [{ d: 'M32 34.5 C50 34.5 57.5 44 57.5 65 C57.5 86 50 95.5 32 95.5 C14 95.5 5 86 5 65 C5 44 14 34.5 32 34.5 Z' }, { d: 'M57.5 34.5 V112 C57.5 124 48 126 32 126 C20 126 12 124 7 117' }] },
  i: { w: 14, s: [{ d: 'M6.5 30 V100' }, { d: 'M3.5 3 H17.5 V15 H3.5 Z', fill: true }] },
  s: { w: 54, s: [{ d: 'M49 43 C45 37 38 34.5 28 34.5 C14 34.5 8 39 8 46 C8 55 18 57 28 64.5 C40 70 49 72 49 82 C49 91 41 95.5 28 95.5 C17 95.5 9 92 5 86' }] },
}
// Extend every letter sideways (the original lettering is very wide) while keeping stroke thickness
const XS = 1.7
const stretch = (d: string) => d.replace(/([MLCHVZ])([^MLCHVZ]*)/g, (_m, c: string, a: string) => {
  const n = a.trim().split(/[\s,]+/).filter(Boolean).map(Number)
  if (c === 'Z') return 'Z'
  if (c === 'V') return 'V' + n.join(' ')
  if (c === 'H') return 'H' + (n[0] * XS).toFixed(1)
  return c + n.map((v, i) => (i % 2 === 0 ? (v * XS).toFixed(1) : String(v))).join(' ')
})
for (const k of Object.keys(T_LETTERS)) { T_LETTERS[k].w *= XS; T_LETTERS[k].s.forEach((sk) => { if (!sk.fill) sk.d = stretch(sk.d); else sk.d = sk.d }) }
const WORD = 'Technologies'
const GAP = 14
const T_W = [...WORD].reduce((a, ch) => a + T_LETTERS[ch].w, 0) + GAP * (WORD.length - 1)

export const WORDMARK_RATIO = (OFORT_W + 22 + T_W * 0.75) / 150 // width / full height (full height = 150 grid units, incl. descender and arrow)

// Draw the wordmark with its top-left corner at (x, yTop); `h` is the full height in points. Returns the width used.
export function drawWordmark(page: PDFPage, x: number, yTop: number, h: number, navy = rgb(0.1, 0.12, 0.36), red = rgb(0.78, 0.13, 0.15), blue = rgb(0.2, 0.36, 0.64)): number {
  const u = h / 150 // 1 grid unit
  // OFORT: cap height 100 units, sits at the top-left
  const ofortScale = u
  OFORT_PATHS.forEach((p) => page.drawSvgPath(p, { x, y: yTop, scale: ofortScale, color: red }))
  const ofW = OFORT_W * u
  // Technologies: slightly smaller (cap ~72%), sharing the OFORT baseline
  const ts = u * 0.75, tx = x + ofW + 22 * u
  const base = 100 * u // baseline y offset (down) from top
  let cx = 0
  for (const ch of WORD) {
    const L = T_LETTERS[ch]
    L.s.forEach((sk) => {
      const opt: any = { x: tx + cx * ts, y: yTop - (base - 100 * ts), scale: ts }
      if (sk.fill) page.drawSvgPath(sk.d, { ...opt, color: navy })
      else page.drawSvgPath(sk.d, { ...opt, borderColor: navy, borderWidth: 15, color: undefined as any, borderLineCap: 0 as any })
    })
    cx += L.w + GAP
  }
  const tw = T_W * ts
  const total = ofW + 22 * u + tw
  // arrow under both words
  const ay = yTop - 138 * u
  page.drawLine({ start: { x, y: ay }, end: { x: x + total - 10 * u, y: ay }, thickness: 6 * u, color: blue })
  page.drawSvgPath('M0 -9 L17 0 L0 9 Z', { x: x + total - 17 * u, y: ay, scale: u, color: blue })
  return total
}
