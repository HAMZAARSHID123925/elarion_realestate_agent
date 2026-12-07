import { motion } from 'framer-motion';
import { useState } from 'react';
import { cn } from '@/lib/utils';

/** Small dependency-free SVG charts with hover read-outs. */

export function AreaChart({ data, labels, height = 140, format = (v: number) => String(v), min: minIn, max: maxIn, dark }: {
  data: number[]; labels?: string[]; height?: number; format?: (v: number) => string; min?: number; max?: number; dark?: boolean;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const w = 320, h = height, pad = 6;
  const min = minIn ?? Math.min(...data), max = maxIn ?? Math.max(...data);
  const x = (i: number) => pad + (i / (data.length - 1)) * (w - pad * 2);
  const y = (v: number) => h - 18 - ((v - min) / (max - min || 1)) * (h - 32);
  const line = data.map((d, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(d).toFixed(1)}`).join(' ');
  const stroke = dark ? '#D2FB3B' : 'rgb(var(--ink))';
  return (
    <div className="relative">
      <svg viewBox={`0 0 ${w} ${h}`} className="w-full" style={{ height }} role="img" aria-label="Trend chart"
        onPointerMove={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          const i = Math.round(((e.clientX - r.left) / r.width) * (data.length - 1));
          setHover(Math.max(0, Math.min(data.length - 1, i)));
        }}
        onPointerLeave={() => setHover(null)}>
        <defs>
          <linearGradient id={`ag-${dark ? 'd' : 'l'}`} x1="0" x2="0" y1="0" y2="1">
            <stop offset="0" stopColor="#D2FB3B" stopOpacity={dark ? 0.45 : 0.7} />
            <stop offset="1" stopColor="#D2FB3B" stopOpacity="0" />
          </linearGradient>
        </defs>
        {[0.25, 0.5, 0.75].map((t) => (
          <line key={t} x1={pad} x2={w - pad} y1={14 + t * (h - 32)} y2={14 + t * (h - 32)} stroke={dark ? 'rgb(255 255 255 / 0.08)' : 'rgb(var(--line))'} strokeDasharray="3 4" />
        ))}
        <motion.path d={`${line} L${x(data.length - 1)},${h - 18} L${x(0)},${h - 18} Z`} fill={`url(#ag-${dark ? 'd' : 'l'})`}
          initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.8 }} />
        <motion.path d={line} fill="none" stroke={stroke} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"
          initial={{ pathLength: 0 } as never} animate={{ pathLength: 1 } as never} transition={{ duration: 1.1, ease: 'easeOut' }} />
        {hover !== null && (
          <g>
            <line x1={x(hover)} x2={x(hover)} y1={8} y2={h - 18} stroke={stroke} strokeOpacity="0.3" />
            <circle cx={x(hover)} cy={y(data[hover])} r="4.5" fill="#D2FB3B" stroke={dark ? '#212B20' : 'rgb(var(--ink))'} strokeWidth="2" />
          </g>
        )}
        {labels && labels.map((l, i) => (
          (i === 0 || i === labels.length - 1 || i === Math.floor(labels.length / 2)) &&
          <text key={i} x={x(i)} y={h - 3} textAnchor={i === 0 ? 'start' : i === labels.length - 1 ? 'end' : 'middle'} fontSize="10" fill={dark ? 'rgb(253 254 249 / 0.6)' : 'rgb(var(--muted))'}>{l}</text>
        ))}
      </svg>
      {hover !== null && (
        <div className={cn('pointer-events-none absolute -top-2 rounded px-2 py-1 text-label-sm shadow-lift', dark ? 'bg-lime text-forest' : 'bg-forest text-cream')}
          style={{ left: `${(x(hover) / w) * 100}%`, transform: 'translateX(-50%)' }}>
          {labels?.[hover] ? `${labels[hover]} · ` : ''}{format(data[hover])}
        </div>
      )}
    </div>
  );
}

export function BarChart({ data, height = 140, format = (v: number) => String(v), stacked }: {
  data: { label: string; v: number; v2?: number }[]; height?: number; format?: (v: number) => string; stacked?: { a: string; b: string };
}) {
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(...data.map((d) => d.v + (d.v2 ?? 0)));
  return (
    <div className="relative">
      <div className="flex items-end gap-2" style={{ height }} role="img" aria-label="Bar chart">
        {data.map((d, i) => {
          const total = d.v + (d.v2 ?? 0);
          return (
            <div key={d.label} className="flex h-full flex-1 flex-col items-center justify-end gap-1.5" onPointerEnter={() => setHover(i)} onPointerLeave={() => setHover(null)}>
              <div className="relative flex w-full max-w-[44px] flex-1 flex-col justify-end">
                {hover === i && (
                  <span className="absolute -top-7 left-1/2 z-10 -translate-x-1/2 whitespace-nowrap rounded bg-forest px-2 py-1 text-label-sm text-cream shadow-lift">
                    {stacked ? `${stacked.a} ${d.v} · ${stacked.b} ${d.v2}` : format(d.v)}
                  </span>
                )}
                <motion.div initial={{ height: 0 }} animate={{ height: `${(total / max) * 100}%` }} transition={{ duration: 0.7, delay: i * 0.05, ease: [0.2, 0, 0, 1] }}
                  className="flex w-full flex-col overflow-hidden rounded-t-md">
                  {stacked && <div className={cn('w-full bg-line2 transition-opacity', hover !== null && hover !== i && 'opacity-50')} style={{ flex: d.v2 ?? 0 }} />}
                  <div className={cn('w-full bg-forest transition-opacity dark:bg-lime', hover !== null && hover !== i && 'opacity-50', !stacked && 'rounded-t-md')} style={{ flex: d.v }} />
                </motion.div>
              </div>
              <span className="text-label-sm text-muted">{d.label}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function Donut({ data, size = 132, center }: { data: { label: string; v: number; color: string }[]; size?: number; center?: { value: string; label: string } }) {
  const [hover, setHover] = useState<number | null>(null);
  const total = data.reduce((s, d) => s + d.v, 0);
  const r = 42, c = 2 * Math.PI * r;
  let acc = 0;
  return (
    <div className="flex flex-wrap items-center gap-5">
      <div className="relative" style={{ width: size, height: size }}>
        <svg viewBox="0 0 100 100" className="h-full w-full -rotate-90" role="img" aria-label="Breakdown chart">
          <circle cx="50" cy="50" r={r} fill="none" stroke="rgb(var(--sunken))" strokeWidth="12" />
          {data.map((d, i) => {
            const len = (d.v / total) * c;
            const el = (
              <motion.circle key={d.label} cx="50" cy="50" r={r} fill="none" stroke={d.color} strokeWidth={hover === i ? 15 : 12}
                strokeDasharray={`${len} ${c - len}`} strokeDashoffset={-acc}
                initial={{ opacity: 0 }} animate={{ opacity: hover === null || hover === i ? 1 : 0.35 }} transition={{ duration: 0.4, delay: i * 0.08 }}
                onPointerEnter={() => setHover(i)} onPointerLeave={() => setHover(null)} style={{ cursor: 'pointer', transition: 'stroke-width .2s' }} />
            );
            acc += len;
            return el;
          })}
        </svg>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
          <span className="font-display text-[22px] font-bold leading-none num">{hover !== null ? data[hover].v : center?.value}</span>
          <span className="mt-1 max-w-[80px] text-label-sm text-muted">{hover !== null ? data[hover].label : center?.label}</span>
        </div>
      </div>
      <ul className="flex flex-col gap-1.5">
        {data.map((d, i) => (
          <li key={d.label} onPointerEnter={() => setHover(i)} onPointerLeave={() => setHover(null)} className="flex cursor-default items-center gap-2 text-body-sm">
            <span className="h-2.5 w-2.5 rounded-full" style={{ background: d.color, boxShadow: d.color === '#D2FB3B' ? 'inset 0 0 0 1px #212B20' : undefined }} />
            <span className="text-muted">{d.label}</span>
            <span className="ml-auto pl-3 font-semibold num">{Math.round((d.v / total) * 100)}%</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
