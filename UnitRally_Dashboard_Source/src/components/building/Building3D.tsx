/**
 * Rotating 3D building, drawn from real units (see pages/Properties.tsx).
 * Units are laid out in rows of `perFloor`; floors are layout only because the
 * backend does not store a floor number for units yet.
 */
import { Layers, Pause, Play, RotateCcw, RotateCw } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { cn, prefersReducedMotion } from '@/lib/utils';
import { Badge, type Tone } from '@/components/ui';

const UNIT_W = 46, UNIT_H = 30, GAP = 6, PAD = 10, FLOOR_H = 44, DEPTH = 124;

export type UnitStatus = 'occupied' | 'maintenance' | 'emergency' | 'vacant';
export interface BuildingUnit { id: string; label: string; floor: number; status: UnitStatus }

export const statusMeta: Record<UnitStatus, { label: string; tone: Tone }> = {
  occupied: { label: 'Occupied', tone: 'ok' },
  maintenance: { label: 'Open maintenance', tone: 'warn' },
  emergency: { label: 'Emergency maintenance', tone: 'bad' },
  vacant: { label: 'Vacant', tone: 'neutral' },
};

/** Assigns floors bottom-up in rows of perFloor (max 4 wide). */
export function layoutUnits<T extends { id: string; label: string; status: UnitStatus }>(units: T[], perFloorMax = 4) {
  const perFloor = Math.max(1, Math.min(perFloorMax, units.length));
  const floors = Math.max(1, Math.ceil(units.length / perFloor));
  return { perFloor, floors, units: units.map((u, i) => ({ ...u, floor: Math.floor(i / perFloor) + 1 })) };
}

function UnitWindow({ u, selected, onSelect }: { u: BuildingUnit; selected: boolean; onSelect: (u: BuildingUnit) => void }) {
  const emergency = u.status === 'emergency';
  return (
    <button
      type="button" onClick={(e) => { e.stopPropagation(); onSelect(u); }}
      aria-label={`Unit ${u.label}, ${statusMeta[u.status].label}`} aria-pressed={selected}
      style={{ width: UNIT_W, height: UNIT_H }}
      className={cn(
        'relative shrink-0 rounded-[5px] text-[11px] font-bold transition-[transform,box-shadow] duration-200 hover:scale-110 focus-visible:scale-110',
        u.status === 'occupied' && 'bg-forest text-cream shadow-[inset_0_-3px_0_#D2FB3B] dark:bg-[#1A2219]',
        u.status === 'maintenance' && !emergency && 'bg-warn text-forest',
        emergency && 'bg-bad text-white',
        u.status === 'vacant' && 'border-[1.5px] border-dashed border-line2 bg-transparent text-muted',
        selected && 'z-10 scale-110 ring-[3px] ring-lime ring-offset-2 ring-offset-white dark:ring-offset-[#2E3A2D]',
      )}
    >
      {emergency && <span className="absolute inset-0 animate-ping rounded-[5px] bg-bad/60" aria-hidden="true" />}
      <span className="relative">{u.label}</span>
    </button>
  );
}

function Floor({ floor, units, y, selected, onSelect, top, bottom, highlight }: {
  floor: number; units: BuildingUnit[]; y: number; selected?: string; onSelect: (u: BuildingUnit) => void; top: boolean; bottom: boolean; highlight: boolean;
}) {
  const W = units.length * UNIT_W + (units.length - 1) * GAP + PAD * 2;
  const face = (w: number, h: number) => ({ width: w, height: h, marginLeft: -w / 2, marginTop: -h / 2 });
  const sideWindows = [0, 1, 2];
  return (
    <div className="p3d absolute left-1/2 top-1/2" style={{ transform: `translateY(${y}px)`, transition: 'transform .65s cubic-bezier(.2,.8,.2,1)' }}>
      {/* front: clickable units */}
      <div className={cn('face flex items-center justify-center border bg-white dark:bg-[#2E3A2D]', highlight ? 'border-lime' : 'border-line dark:border-[#3F4A3D]')}
        style={{ ...face(W, FLOOR_H), gap: GAP, transform: `translateZ(${DEPTH / 2}px)` }}>
        {units.map((u) => <UnitWindow key={u.id} u={u} selected={selected === u.id} onSelect={onSelect} />)}
      </div>
      {/* back */}
      <div className="face flex items-center justify-center border border-line bg-[#F1F4EC] dark:border-[#3F4A3D] dark:bg-[#263125]"
        style={{ ...face(W, FLOOR_H), gap: GAP, transform: `rotateY(180deg) translateZ(${DEPTH / 2}px)` }}>
        {units.map((u) => <span key={u.id} style={{ width: UNIT_W, height: UNIT_H - 6 }} className="rounded-[4px] bg-forest/15 dark:bg-black/25" />)}
      </div>
      {/* sides */}
      {[90, -90].map((r) => (
        <div key={r} className="face flex items-center justify-around border border-line bg-[#E6EBE0] px-2 dark:border-[#3F4A3D] dark:bg-[#222C21]"
          style={{ ...face(DEPTH, FLOOR_H), transform: `rotateY(${r}deg) translateZ(${W / 2}px)` }}>
          <span className="text-[10px] font-bold text-muted">F{floor}</span>
          {sideWindows.map((i) => <span key={i} className="h-5 w-6 rounded-[3px] bg-forest/15 dark:bg-black/25" />)}
        </div>
      ))}
      {/* top + bottom slabs */}
      <div className={cn('face border', top ? 'border-forest bg-forest dark:border-lime/40 dark:bg-[#1A2219]' : 'border-line bg-[#DCE2D5] dark:border-[#3F4A3D] dark:bg-[#384537]')}
        style={{ ...face(W, DEPTH), transform: `rotateX(90deg) translateZ(${FLOOR_H / 2}px)` }}>
        {top && (
          <div className="flex h-full items-center justify-center gap-3">
            <span className="h-10 w-14 rounded-md border border-lime/50" />
            <span className="h-6 w-6 rounded-full bg-lime/80 shadow-[0_0_18px_rgb(210_251_59/.7)]" />
          </div>
        )}
      </div>
      <div className="face border border-line bg-[#CBD3C3] dark:border-[#3F4A3D] dark:bg-[#1E271D]"
        style={{ ...face(W, DEPTH), transform: `rotateX(-90deg) translateZ(${FLOOR_H / 2}px)` }} />
      {bottom && null}
    </div>
  );
}

export function Building3D({ id, name, units, floors, perFloor, selected, onSelect, height = 440 }: {
  id: string; name: string; units: BuildingUnit[]; floors: number; perFloor: number;
  selected?: string; onSelect: (u: BuildingUnit) => void; height?: number;
}) {
  const [exploded, setExploded] = useState(false);
  const [auto, setAuto] = useState(() => !prefersReducedMotion());
  const spinRef = useRef<HTMLDivElement>(null);
  const rot = useRef(-28);
  const drag = useRef<{ x: number; r: number; moved: boolean } | null>(null);
  const hovering = useRef(false);
  const gap = exploded ? 22 : 0;
  const total = floors * FLOOR_H + (floors - 1) * gap;
  const selectedFloor = units.find((u) => u.id === selected)?.floor;
  const W = perFloor * UNIT_W + (perFloor - 1) * GAP + PAD * 2;

  const apply = (smooth = false) => {
    const el = spinRef.current;
    if (!el) return;
    el.style.transition = smooth ? 'transform .6s cubic-bezier(.2,.8,.2,1)' : 'none';
    el.style.transform = `rotateY(${rot.current}deg)`;
  };
  useEffect(() => { apply(); }, []);
  useEffect(() => {
    if (!auto) return;
    let raf = 0, last = performance.now();
    const tick = (t: number) => {
      if (!hovering.current) rot.current += ((t - last) / 1000) * 14; // 14°/s ≈ one turn every 25s; pauses under the pointer so windows are easy to click
      last = t;
      apply();
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [auto]);

  const nudge = (d: number) => { setAuto(false); rot.current += d; apply(true); };

  return (
    <div className="relative flex flex-col">
      <div
        className="relative cursor-grab touch-pan-y select-none overflow-hidden active:cursor-grabbing"
        style={{ height, perspective: 1300, perspectiveOrigin: '50% 30%' }}
        onPointerDown={(e) => { drag.current = { x: e.clientX, r: rot.current, moved: false }; }}
        onPointerMove={(e) => {
          const d = drag.current;
          if (!d) return;
          const dx = e.clientX - d.x;
          if (Math.abs(dx) > 3) { d.moved = true; if (auto) setAuto(false); rot.current = d.r + dx * 0.45; apply(); }
        }}
        onPointerUp={() => { drag.current = null; }}
        onPointerEnter={() => { hovering.current = true; }}
        onPointerLeave={() => { drag.current = null; hovering.current = false; }}
        aria-label={`3D view of ${name}. Drag to rotate.`}
      >
        <div className="p3d absolute inset-0" style={{ transform: 'rotateX(-18deg) translateY(18px)' }}>
          <div ref={spinRef} className="p3d absolute inset-0">
            {/* ground */}
            <div className="absolute left-1/2 top-1/2 rounded-full bg-[radial-gradient(closest-side,rgb(33_43_32/.16),transparent)] dark:bg-[radial-gradient(closest-side,rgb(0_0_0/.45),transparent)]"
              style={{ width: W + 200, height: W + 200, marginLeft: -(W + 200) / 2, marginTop: -(W + 200) / 2, transform: `translateY(${total / 2 + 2}px) rotateX(90deg)`, transition: 'transform .65s cubic-bezier(.2,.8,.2,1)' }} />
            {Array.from({ length: floors }, (_, i) => i + 1).map((f) => (
              <Floor key={`${id}-${f}`} floor={f} units={units.filter((u) => u.floor === f)}
                y={total / 2 - FLOOR_H / 2 - (f - 1) * (FLOOR_H + gap)} selected={selected} onSelect={onSelect}
                top={f === floors} bottom={f === 1} highlight={f === selectedFloor} />
            ))}
          </div>
        </div>
        <div className="pointer-events-none absolute left-3 top-3 rounded-full bg-card/80 px-2.5 py-1 text-label-sm text-muted backdrop-blur">
          Drag to rotate · click a window
        </div>
      </div>
      <div className="mt-1 flex flex-wrap items-center justify-between gap-2">
        <Legend />
        <div className="flex items-center gap-1.5">
          <button type="button" className="btn-ghost h-9 min-h-0 w-9 px-0" aria-label="Rotate left" onClick={() => nudge(-45)}><RotateCcw className="h-4 w-4" /></button>
          <button type="button" className="btn-ghost h-9 min-h-0 w-9 px-0" aria-label="Rotate right" onClick={() => nudge(45)}><RotateCw className="h-4 w-4" /></button>
          <button type="button" className="btn-ghost h-9 min-h-0 w-9 px-0" aria-label={auto ? 'Pause rotation' : 'Auto rotate'} aria-pressed={auto} onClick={() => setAuto(!auto)}>
            {auto ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
          </button>
          <button type="button" aria-pressed={exploded} onClick={() => setExploded(!exploded)} className={cn(exploded ? 'btn-primary' : 'btn-ghost', 'min-h-[36px]')}>
            <Layers className="h-4 w-4" /> {exploded ? 'Stack floors' : 'Explode floors'}
          </button>
        </div>
      </div>
    </div>
  );
}

export function Legend() {
  return (
    <div className="flex flex-wrap items-center gap-3 text-label-sm text-muted">
      <span className="flex items-center gap-1.5"><span className="h-3 w-4 rounded-[3px] bg-forest shadow-[inset_0_-2px_0_#D2FB3B]" />Occupied</span>
      <span className="flex items-center gap-1.5"><span className="h-3 w-4 rounded-[3px] bg-warn" />Maintenance</span>
      <span className="flex items-center gap-1.5"><span className="h-3 w-4 rounded-[3px] bg-bad" />Emergency</span>
      <span className="flex items-center gap-1.5"><span className="h-3 w-4 rounded-[3px] border-[1.5px] border-dashed border-line2" />Vacant</span>
    </div>
  );
}

export interface PickerItem { id: string; name: string; subtitle: string; badges: { tone: Tone; text: string }[]; floors: number }

/** Small rotating 3D blocks used to switch between buildings. */
export function BuildingPicker({ items, value, onChange }: { items: PickerItem[]; value: string; onChange: (id: string) => void }) {
  return (
    <div role="tablist" aria-label="Choose a building" className="grid grid-cols-1 gap-3 sm:grid-cols-3">
      {items.map((p) => {
        const active = p.id === value;
        const h = Math.max(2, Math.min(p.floors, 8)) * 9, s = 30;
        const face = (w: number, hh: number) => ({ width: w, height: hh, marginLeft: -w / 2, marginTop: -hh / 2 });
        return (
          <button key={p.id} type="button" role="tab" aria-selected={active} onClick={() => onChange(p.id)}
            className={cn('group flex items-center gap-3 rounded-lg border p-3 text-left transition',
              active ? 'border-forest bg-forest text-cream shadow-lift dark:border-lime/60 dark:bg-forest-900' : 'border-line bg-card hover:-translate-y-0.5 hover:border-forest dark:hover:border-lime/60')}>
            <div className="relative h-[72px] w-[64px] shrink-0" style={{ perspective: 400 }}>
              <div className="p3d absolute inset-0" style={{ transform: 'rotateX(-20deg)' }}>
                <div className="p3d absolute left-1/2 top-1/2 h-0 w-0">
                <div className={cn('p3d absolute left-0 top-0 h-0 w-0', active ? 'spin-y-fast' : 'group-hover:spin-y-fast')} style={{ transform: 'rotateY(-30deg)' }}>
                  {[0, 90, 180, 270].map((r) => (
                    <div key={r} className={cn('face border', active ? 'border-lime/50 bg-[#2E3A2D]' : 'border-line2 bg-white dark:bg-[#2E3A2D]')}
                      style={{ ...face(s, h), transform: `translateY(4px) rotateY(${r}deg) translateZ(${s / 2}px)`,
                        backgroundImage: `repeating-linear-gradient(to bottom, transparent 0 5px, ${active ? 'rgb(210 251 59 / .55)' : 'rgb(33 43 32 / .22)'} 5px 7px)` }} />
                  ))}
                  <div className={cn('face', active ? 'bg-lime' : 'bg-forest')} style={{ ...face(s, s), transform: `translateY(${4 - h / 2}px) rotateX(90deg)` }} />
                </div>
                </div>
              </div>
            </div>
            <div className="min-w-0">
              <p className="truncate font-display text-title-md">{p.name}</p>
              <p className={cn('truncate text-body-sm', active ? 'text-cream/70' : 'text-muted')}>{p.subtitle}</p>
              <div className="mt-1.5 flex flex-wrap gap-1">
                {p.badges.map((b) => <Badge key={b.text} tone={active && b.tone === 'neutral' ? 'lime' : b.tone}>{b.text}</Badge>)}
              </div>
            </div>
          </button>
        );
      })}
    </div>
  );
}
