import { useEffect, useRef } from 'react'
import { X } from 'lucide-react'
import type { Property } from '../lib/model'

export async function api<T>(path: string, body?: unknown, method?: string): Promise<T> {
  const r = await fetch('/api/' + path, {
    method: method || (body ? 'POST' : 'GET'),
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: JSON.stringify(body),
    cache: 'no-store',
  })
  const data = await r.json()
  if (!r.ok) throw new Error(data.error || 'Please try again.')
  return data
}
export function Brand() {
  return (
    <div className="brand">
      <svg width="35" height="36" fill="none" viewBox="0 0 36 36" aria-hidden>
        <path
          d="M3 33V10L18 2l15 8v23M10 33V14l8-4.5 8 4.5v19M18 18v15"
          stroke="currentColor"
          strokeWidth="2.6"
        />
      </svg>
      Pentice
    </div>
  )
}
export function Modal({
  title,
  close,
  children,
  small = false,
}: {
  title: string
  close: () => void
  children: React.ReactNode
  small?: boolean
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const el = ref.current!
    el.showModal()
    document.body.style.overflow = 'hidden'
    return () => {
      el.close()
      document.body.style.overflow = ''
    }
  }, [])
  return (
    <dialog
      className={small ? 'small' : ''}
      ref={ref}
      aria-label={title}
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current) close()
      }}
    >
      <div className="dialogInner">
        <div className="row between dialogTop">
          <h2>{title}</h2>
          <button className="icon" onClick={close} aria-label="Close">
            <X size={20} />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  )
}
export function Avatar({ name }: { name: string }) {
  return (
    <span className={'avatar tone' + ((name.charCodeAt(0) + name.charCodeAt(1)) % 6)} aria-hidden>
      {name
        .split(' ')
        .map((n) => n[0])
        .join('')}
    </span>
  )
}
export function Architecture({ property }: { property?: Property }) {
  // Line drawing of the two residences. Same motif on the guest invitation and the desk.
  const house = (
    x: number,
    y: number,
    w: number,
    levels: number,
    cols: number,
    fill: string,
    roof = false,
  ) => {
    const h = levels * 14 + 7
    return (
      <g transform={'translate(' + x + ' ' + y + ')'}>
        <path d={'M0 0 l' + w * 0.74 + ' -10 ' + w * 0.26 + ' 10 v' + h + ' H0Z'} fill={fill} />
        <path d={'M' + w * 0.74 + ' -10 V' + h + ' M0 3 l' + w * 0.74 + ' -10 ' + w * 0.26 + ' 10'} />
        {roof && (
          <path d={'M0 0 L' + w * 0.37 + ' -25 L' + w * 0.74 + ' -10 l' + w * 0.26 + ' 10'} fill={fill} />
        )}
        {Array.from({ length: levels }, (_, i) => (
          <g key={i}>
            {Array.from({ length: cols }, (_, j) => (
              <rect
                key={j}
                x={4 + (j * (w * 0.74 - 3)) / cols}
                y={6 + 14 * i - (9 * j) / cols}
                width={((w * 0.74 - 5) / cols) * 0.58}
                height="7"
              />
            ))}
            <path d={'M' + w * 0.79 + ' ' + 14 * i + ' l' + w * 0.13 + ' 5 v7 l-' + w * 0.13 + ' -5Z'} />
          </g>
        ))}
      </g>
    )
  }
  return (
    <svg
      aria-hidden
      viewBox="0 0 260 210"
      preserveAspectRatio="xMidYMax slice"
      className={'drawing ' + (property || '')}
    >
      <g stroke="currentColor" strokeWidth=".85" fill="none" strokeLinejoin="round">
        <circle cx="155" cy="89" r="57" strokeWidth=".65" />
        <path d="M18 66h38m-13-5h33M170 38h53m-37-5h18M103 93h55m-51 6h30M0 125h260" />
        {house(-7, 95, 63, 9, 5, 'var(--paper)')}
        {house(175, 80, 65, 10, 5, 'var(--paper)')}
        {house(212, 114, 58, 7, 4, 'var(--paper)')}
        {house(57, 49, 67, 12, 5, 'var(--paper)', property === 'pine')}
        {house(14, 141, 83, 6, 5, 'var(--paper)', true)}
        {house(113, 112, 73, 8, 5, 'var(--paper)', true)}
        {house(84, 163, 65, 4, 4, 'var(--paper)')}
        {[21, 52, 185, 204, 250].map((x, i) => (
          <g key={x} transform={'translate(' + x + ' ' + (146 + (i % 2) * 19) + ')'}>
            <ellipse rx="9" ry="27" cy="9" fill="var(--paper)" />
            <path d="M0 0V68M0 12l-6-9m6 20 6-12M0 30l-6-9" />
          </g>
        ))}
      </g>
    </svg>
  )
}
