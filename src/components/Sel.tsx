import React, { useRef, useState } from 'react'

// A drop-in replacement for <select>. Short lists stay as the normal dropdown; a long list (8 or more choices)
// becomes a box you can type in to search, so nobody has to scroll through hundreds of entries.
type Opt = { value: string; label: string; group?: string; disabled?: boolean }
const text = (n: any): string => (n == null || typeof n === 'boolean' ? '' : Array.isArray(n) ? n.map(text).join('') : typeof n === 'object' ? text(n.props?.children) : String(n))
function options(children: React.ReactNode): Opt[] {
  const out: Opt[] = []
  const walk = (c: any, group?: string) => React.Children.forEach(c, (n: any) => {
    if (!n || typeof n !== 'object') return
    if (n.type === 'option') out.push({ value: n.props.value != null ? String(n.props.value) : text(n.props.children), label: text(n.props.children), group, disabled: n.props.disabled })
    else if (n.type === 'optgroup') walk(n.props.children, n.props.label)
    else if (n.type === React.Fragment) walk(n.props.children, group)
  })
  walk(children)
  return out
}
const MIN = 8
export default function Sel(props: React.SelectHTMLAttributes<HTMLSelectElement>) {
  const { children, value, onChange, onBlur, style, className, disabled, required, autoFocus, multiple, ...rest } = props
  const opts = options(children)
  const [q, setQ] = useState(''), [open, setOpen] = useState(false), [hi, setHi] = useState(0)
  const ref = useRef<HTMLInputElement>(null)
  if (multiple || opts.length < MIN) return <select {...rest} multiple={multiple} value={value} onChange={onChange} onBlur={onBlur} style={style} className={className} disabled={disabled} required={required} autoFocus={autoFocus}>{children}</select>
  const cur = String(value ?? ''), chosen = opts.find((o) => o.value === cur)
  const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean)
  const hits = opts.filter((o) => !words.length || words.every((w) => (o.label + ' ' + (o.group ?? '')).toLowerCase().includes(w)))
  const pick = (o: Opt) => { if (o.disabled) return; onChange?.({ target: { value: o.value }, currentTarget: { value: o.value } } as any); setOpen(false); setQ('') }
  return (
    <div style={{ flex: '1 1 140px', minWidth: 0, display: 'grid', gap: 4, ...style }} className={className}>
      <input ref={ref} aria-label={rest['aria-label']} autoFocus={autoFocus} disabled={disabled} autoComplete="off" placeholder="Type to search…" style={{ width: '100%' }}
        value={open ? q : chosen?.label ?? ''}
        onFocus={() => { setQ(''); setHi(0); setOpen(true) }}
        onChange={(e) => { setQ(e.target.value); setHi(0); setOpen(true) }}
        onBlur={(e) => { setOpen(false); setQ(''); onBlur?.(e as any) }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') { e.preventDefault(); setOpen(true); setHi((h) => Math.min(h + 1, hits.length - 1)) }
          else if (e.key === 'ArrowUp') { e.preventDefault(); setHi((h) => Math.max(h - 1, 0)) }
          else if (e.key === 'Enter' && open) { e.preventDefault(); if (hits[hi]) pick(hits[hi]) }
          else if (e.key === 'Escape') { setOpen(false); ref.current?.blur() }
        }} />
      {required && <input tabIndex={-1} aria-hidden required value={cur} onChange={() => {}} style={{ position: 'absolute', opacity: 0, height: 0, width: 0, padding: 0, border: 0, pointerEvents: 'none' }} />}
      {open && <div style={{ border: '1px solid var(--line)', borderRadius: 8, background: 'var(--card, #fffdf8)', maxHeight: 240, overflowY: 'auto', textTransform: 'none', letterSpacing: 0, fontFamily: 'inherit', fontSize: 14, color: 'inherit' }}>
        {hits.map((o, i) => <div key={o.value + '|' + i} onMouseDown={(e) => { e.preventDefault(); pick(o) }} onMouseEnter={() => setHi(i)}
          style={{ padding: '9px 10px', cursor: o.disabled ? 'default' : 'pointer', opacity: o.disabled ? 0.5 : 1, background: i === hi ? 'var(--line)' : o.value === cur ? '#00000008' : 'transparent', fontWeight: o.value === cur ? 600 : 400 }}>{o.label || '—'}{o.group ? <span className="muted"> · {o.group}</span> : null}</div>)}
        {!hits.length && <div className="muted" style={{ padding: '9px 10px' }}>Nothing matches “{q}”.</div>}
      </div>}
    </div>
  )
}
