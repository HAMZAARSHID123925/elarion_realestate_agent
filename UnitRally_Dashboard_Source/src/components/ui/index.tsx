import { AnimatePresence, motion, useMotionValue, useSpring, useTransform } from 'framer-motion';
import { MessageCircle, Phone, X } from 'lucide-react';
import { useEffect, useRef, type ReactNode } from 'react';
import { cn, num, useCountUp } from '@/lib/utils';
import type { Channel, Urgency } from '@/data/mock';

/* ---------------------------------- Logo ---------------------------------- */

export { LogoMark, Wordmark } from './logo';

/* --------------------------------- Badges --------------------------------- */

export type Tone = 'ok' | 'warn' | 'bad' | 'info' | 'neutral' | 'lime' | 'dark';
const toneCls: Record<Tone, string> = {
  ok: 'bg-ok-soft text-ok-ink',
  warn: 'bg-warn-soft text-warn-ink',
  bad: 'bg-bad-soft text-bad-ink',
  info: 'bg-info-soft text-info-ink',
  neutral: 'bg-sunken text-muted border border-line',
  lime: 'bg-lime text-forest',
  dark: 'bg-forest text-lime',
};
export function Badge({ tone = 'neutral', children, className, dot }: { tone?: Tone; children: ReactNode; className?: string; dot?: boolean }) {
  return (
    <span className={cn('chip', toneCls[tone], className)}>
      {dot && <span className="h-1.5 w-1.5 rounded-full bg-current" aria-hidden="true" />}
      {children}
    </span>
  );
}

export const urgencyTone: Record<Urgency, Tone> = { Emergency: 'bad', High: 'warn', Medium: 'info', Low: 'neutral' };

export function ChannelIcon({ channel, className }: { channel: Channel; className?: string }) {
  const I = channel === 'voice' ? Phone : MessageCircle;
  return <I className={cn('h-4 w-4', className)} aria-label={channel === 'voice' ? 'Voice call' : 'WhatsApp'} />;
}
export const channelName = (c: Channel) => (c === 'voice' ? 'Voice call' : 'WhatsApp');

export function Avatar({ initials, className }: { initials: string; className?: string }) {
  return (
    <span className={cn('inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary text-label-md text-on-primary', className)}>
      {initials}
    </span>
  );
}
export const initialsOf = (name: string) => name.split(/[\s.]+/).filter(Boolean).slice(0, 2).map((p) => p[0]).join('').toUpperCase();

/* --------------------------------- Layout --------------------------------- */

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        <h1 className="text-headline-lg sm:text-[28px] sm:leading-[34px]">{title}</h1>
        {subtitle && <p className="mt-1 text-body-sm text-muted">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function SectionTitle({ children, aside, className }: { children: ReactNode; aside?: ReactNode; className?: string }) {
  return (
    <div className={cn('flex flex-wrap items-center justify-between gap-3', className)}>
      <h2 className="text-headline-md">{children}</h2>
      {aside}
    </div>
  );
}

/* ---------------------------------- Inputs --------------------------------- */

export function Toggle({ on, onChange, label, size = 'md' }: { on: boolean; onChange: (v: boolean) => void; label: string; size?: 'md' | 'sm' }) {
  const w = size === 'md' ? 'w-11 h-6' : 'w-9 h-5';
  const k = size === 'md' ? 'h-5 w-5' : 'h-4 w-4';
  return (
    <button
      type="button" role="switch" aria-checked={on} aria-label={label} onClick={() => onChange(!on)}
      className={cn('relative inline-flex shrink-0 items-center rounded-full p-0.5 transition-colors duration-200', w, on ? 'bg-forest dark:bg-lime' : 'bg-line2/70')}
    >
      <motion.span
        layout transition={{ type: 'spring', stiffness: 600, damping: 34 }}
        className={cn('rounded-full shadow', k, on ? 'ml-auto bg-lime dark:bg-forest' : 'bg-white')}
      />
    </button>
  );
}

export function Segmented<T extends string>({ value, onChange, options, label, size = 'md' }: {
  value: T; onChange: (v: T) => void; options: { value: T; label: ReactNode }[]; label: string; size?: 'md' | 'sm';
}) {
  return (
    <div role="tablist" aria-label={label} className="inline-flex rounded-md border border-line bg-card p-1">
      {options.map((o) => {
        const active = o.value === value;
        return (
          <button
            key={o.value} role="tab" type="button" aria-selected={active} onClick={() => onChange(o.value)}
            className={cn('relative rounded-sm px-3 font-semibold transition-colors', size === 'md' ? 'min-h-[34px] text-label-md' : 'min-h-[30px] text-label-sm',
              active ? 'text-on-primary' : 'text-muted hover:text-ink')}
          >
            {active && <motion.span layoutId={`seg-${label}`} className="absolute inset-0 rounded-sm bg-primary" transition={{ type: 'spring', stiffness: 500, damping: 38 }} />}
            <span className="relative">{o.label}</span>
          </button>
        );
      })}
    </div>
  );
}

/* --------------------------------- Numbers -------------------------------- */

export function CountUp({ value, decimals = 0, prefix = '', suffix = '', duration }: { value: number; decimals?: number; prefix?: string; suffix?: string; duration?: number }) {
  const v = useCountUp(value, duration);
  return <span className="num">{prefix}{num(v, decimals)}{suffix}</span>;
}

/** Card that tilts slightly toward the pointer. */
export function TiltCard({ children, className, max = 7 }: { children: ReactNode; className?: string; max?: number }) {
  const mx = useMotionValue(0.5);
  const my = useMotionValue(0.5);
  const rx = useSpring(useTransform(my, [0, 1], [max, -max]), { stiffness: 250, damping: 20 });
  const ry = useSpring(useTransform(mx, [0, 1], [-max, max]), { stiffness: 250, damping: 20 });
  const glareX = useTransform(mx, (v) => `${v * 100}%`);
  const glareY = useTransform(my, (v) => `${v * 100}%`);
  return (
    <motion.div
      style={{ rotateX: rx, rotateY: ry, transformPerspective: 800 }}
      onPointerMove={(e) => {
        const r = e.currentTarget.getBoundingClientRect();
        mx.set((e.clientX - r.left) / r.width);
        my.set((e.clientY - r.top) / r.height);
      }}
      onPointerLeave={() => { mx.set(0.5); my.set(0.5); }}
      className={cn('group relative will-change-transform', className)}
    >
      {children}
      <motion.span
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 rounded-[inherit] opacity-0 transition-opacity duration-300 group-hover:opacity-100"
        style={{ background: useTransform([glareX, glareY], ([x, y]) => `radial-gradient(240px circle at ${x} ${y}, rgb(210 251 59 / 0.14), transparent 60%)`) }}
      />
    </motion.div>
  );
}

export function Sparkline({ data, className, color = '#D2FB3B', stroke = '#212B20', fill = true }: { data: number[]; className?: string; color?: string; stroke?: string; fill?: boolean }) {
  const w = 100, h = 32;
  const min = Math.min(...data), max = Math.max(...data);
  const pts = data.map((d, i) => [(i / (data.length - 1)) * w, h - 3 - ((d - min) / (max - min || 1)) * (h - 6)]);
  const line = pts.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(' ');
  return (
    <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" className={cn('h-8 w-full overflow-visible', className)} aria-hidden="true">
      {fill && <path d={`${line} L${w},${h} L0,${h} Z`} fill={color} opacity="0.35" />}
      <motion.path d={line} fill="none" stroke={stroke} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke"
        initial={{ pathLength: 0 } as never} animate={{ pathLength: 1 } as never} transition={{ duration: 0.9, ease: 'easeOut' }} key={data.join(',')} />
    </svg>
  );
}

/* --------------------------------- Overlays -------------------------------- */

export function Modal({ open, onClose, title, children, wide }: { open: boolean; onClose: () => void; title: string; children: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const prev = document.activeElement as HTMLElement | null;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    setTimeout(() => ref.current?.querySelector<HTMLElement>('input,button,textarea,select')?.focus(), 30);
    return () => { window.removeEventListener('keydown', onKey); prev?.focus?.(); };
  }, [open, onClose]);
  return (
    <AnimatePresence>
      {open && (
        <motion.div className="fixed inset-0 z-[60] flex items-start justify-center overflow-y-auto bg-forest-900/50 p-4 pt-[10vh] backdrop-blur-sm"
          initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
          <motion.div ref={ref} role="dialog" aria-modal="true" aria-label={title}
            initial={{ opacity: 0, y: 16, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 8, scale: 0.98 }}
            transition={{ type: 'spring', stiffness: 420, damping: 34 }}
            className={cn('card w-full p-0 shadow-lift', wide ? 'max-w-2xl' : 'max-w-md')}>
            <div className="flex items-center justify-between border-b border-line px-5 py-4">
              <h2 className="text-headline-md">{title}</h2>
              <button type="button" onClick={onClose} aria-label="Close" className="btn-quiet min-h-[36px] px-2"><X className="h-4 w-4" /></button>
            </div>
            <div className="p-5">{children}</div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export function Drawer({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);
  return (
    <AnimatePresence>
      {open && (
        <motion.div className="fixed inset-0 z-[60] bg-forest-900/40 backdrop-blur-[2px]" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
          onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
          <motion.aside role="dialog" aria-modal="true" aria-label={title}
            initial={{ x: '100%' }} animate={{ x: 0 }} exit={{ x: '100%' }} transition={{ type: 'spring', stiffness: 380, damping: 38 }}
            className="absolute right-0 top-0 flex h-full w-full max-w-md flex-col border-l border-line bg-card shadow-lift">
            <div className="flex items-center justify-between border-b border-line px-5 py-4">
              <h2 className="text-headline-md">{title}</h2>
              <button type="button" onClick={onClose} aria-label="Close" className="btn-quiet min-h-[36px] px-2"><X className="h-4 w-4" /></button>
            </div>
            <div className="thin-scroll flex-1 overflow-y-auto p-5">{children}</div>
          </motion.aside>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export function Empty({ icon, title, text }: { icon: ReactNode; title: string; text?: string }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-line2 p-8 text-center">
      <div className="text-muted">{icon}</div>
      <p className="text-title-md">{title}</p>
      {text && <p className="max-w-xs text-body-sm text-muted">{text}</p>}
    </div>
  );
}

/** Page-entry wrapper: children fade/slide in with a small stagger. */
export const stagger = {
  container: { hidden: {}, show: { transition: { staggerChildren: 0.06 } } },
  item: { hidden: { opacity: 0, y: 10 }, show: { opacity: 1, y: 0, transition: { duration: 0.35, ease: [0.2, 0, 0, 1] } } },
};
export function Page({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <motion.div variants={stagger.container} initial="hidden" animate="show" className={cn('flex flex-col gap-6', className)}>
      {children}
    </motion.div>
  );
}
export function Reveal({ children, className }: { children: ReactNode; className?: string }) {
  return <motion.div variants={stagger.item} className={className}>{children}</motion.div>;
}
