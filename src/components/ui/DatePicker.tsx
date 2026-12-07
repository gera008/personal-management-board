import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { addDays, addMonths, addYears, isSameDay, isSameMonth, setMonth, startOfMonth, startOfWeek } from 'date-fns';
import { formatDate } from '@/lib/format';
import { useProfile } from '@/lib/profile';
import { fromDateKey, toDateKey } from '@/domain/dates';
import { Icon } from './Icon';

/*
 * The app's own date picker: a month grid in the app's colors that starts the
 * week on the profile's day. A bottom sheet on phones, a small dialog on
 * larger screens. Dates come and go as "YYYY-MM-DD" keys.
 */

type Bounds = { min?: string; max?: string };

const outOfBounds = (key: string, { min, max }: Bounds) => (!!min && key < min) || (!!max && key > max);

/** Overlay shared by the single date and the range picker. Sits above an open Sheet. */
function PickerShell({ label, onClose, children, footer }: { label: string; onClose: () => void; children: ReactNode; footer: ReactNode }) {
  useEffect(() => {
    // Capture phase: Escape closes only the picker, not the Sheet underneath.
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopImmediatePropagation();
      onClose();
    };
    window.addEventListener('keydown', onKey, true);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey, true);
      document.body.style.overflow = overflow;
    };
  }, [onClose]);
  return createPortal(
    <div className="fixed inset-0 z-[60] flex items-end justify-center sm:items-center" role="dialog" aria-modal="true" aria-label={label}>
      <div className="absolute inset-0 bg-black/50" onClick={onClose} />
      <div className="relative w-full rounded-t-3xl border border-border bg-card px-4 pb-[calc(env(safe-area-inset-bottom)+0.75rem)] pt-4 shadow-2xl sm:max-w-[22rem] sm:rounded-3xl sm:pb-3">
        <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-border sm:hidden" />
        {children}
        <div className="mt-2 flex items-center gap-2 border-t border-border pt-3">{footer}</div>
      </div>
    </div>,
    document.body,
  );
}

/** Month header with arrows; the month name switches to the month/year chooser. */
function MonthHeader({ view, onView, months, onToggle }: { view: Date; onView: (d: Date) => void; months: boolean; onToggle: () => void }) {
  const { t } = useTranslation();
  const step = (n: number) => onView(months ? addYears(view, n) : addMonths(view, n));
  const arrow = 'flex h-9 w-9 items-center justify-center rounded-full text-muted transition hover:bg-surface hover:text-fg';
  return (
    <div className="mb-2 flex items-center gap-1">
      <button type="button" onClick={onToggle} className="flex items-center gap-1 rounded-full px-2 py-1 text-[17px] font-semibold capitalize transition hover:bg-surface" aria-expanded={months}>
        {months ? formatDate(view, 'yyyy') : formatDate(view, 'MMMM yyyy')}
        <Icon name={months ? 'chevronDown' : 'chevronRight'} size={16} className="text-accent" />
      </button>
      <div className="flex-1" />
      <button type="button" className={arrow} onClick={() => step(-1)} aria-label={t('common.previous')}>
        <Icon name="chevronLeft" size={18} />
      </button>
      <button type="button" className={arrow} onClick={() => step(1)} aria-label={t('common.next')}>
        <Icon name="chevronRight" size={18} />
      </button>
    </div>
  );
}

/** Twelve months of `view`'s year; picking one goes back to the day grid. */
function MonthChooser({ view, onPick, bounds }: { view: Date; onPick: (d: Date) => void; bounds: Bounds }) {
  const now = new Date();
  return (
    <div className="grid grid-cols-3 gap-2 py-2">
      {Array.from({ length: 12 }, (_, i) => {
        const m = setMonth(startOfMonth(view), i);
        const last = toDateKey(addDays(addMonths(m, 1), -1));
        const off = (!!bounds.min && last < bounds.min) || (!!bounds.max && toDateKey(m) > bounds.max);
        const current = isSameMonth(m, view);
        return (
          <button
            key={i}
            type="button"
            disabled={off}
            onClick={() => onPick(m)}
            className={`h-12 rounded-2xl text-[15px] capitalize transition disabled:opacity-25 ${
              current ? 'bg-accent font-semibold text-bg' : isSameMonth(m, now) ? 'bg-surface font-semibold text-accent' : 'bg-surface hover:bg-border'
            }`}
          >
            {formatDate(m, 'MMM')}
          </button>
        );
      })}
    </div>
  );
}

type DayState = { selected: boolean; inRange: boolean; rangeStart: boolean; rangeEnd: boolean };

/**
 * Six weeks of days. Arrow keys move the focused day (and the month with it),
 * Enter or a tap picks it.
 */
function DayGrid({
  view,
  onView,
  focus,
  onFocus,
  onPick,
  state,
  bounds,
}: {
  view: Date;
  onView: (d: Date) => void;
  focus: Date;
  onFocus: (d: Date) => void;
  onPick: (key: string) => void;
  state: (key: string) => DayState;
  bounds: Bounds;
}) {
  const { weekStartsOn } = useProfile();
  const grid = useRef<HTMLDivElement>(null);
  const first = startOfWeek(startOfMonth(view), { weekStartsOn });
  const days = Array.from({ length: 42 }, (_, i) => addDays(first, i));
  const today = new Date();

  // Keep keyboard focus on the focused day once the grid has it.
  useEffect(() => {
    if (!grid.current?.contains(document.activeElement)) return;
    grid.current.querySelector<HTMLButtonElement>(`[data-key="${toDateKey(focus)}"]`)?.focus();
  }, [focus]);

  const move = (n: number) => {
    const d = addDays(focus, n);
    onFocus(d);
    if (!isSameMonth(d, view)) onView(startOfMonth(d));
  };
  const onKeyDown = (e: React.KeyboardEvent) => {
    const steps: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };
    if (e.key in steps) {
      e.preventDefault();
      move(steps[e.key]);
    }
  };

  return (
    <div>
      <div className="mb-1 grid grid-cols-7 text-center text-[12px] font-medium uppercase text-muted">
        {days.slice(0, 7).map((d) => (
          <span key={d.getDay()} className="py-1">
            {formatDate(d, 'EEEEE')}
          </span>
        ))}
      </div>
      <div ref={grid} className="grid grid-cols-7 gap-y-1" role="grid" onKeyDown={onKeyDown}>
        {days.map((d, i) => {
          const key = toDateKey(d);
          const s = state(key);
          const off = outOfBounds(key, bounds);
          const outside = !isSameMonth(d, view);
          const isToday = isSameDay(d, today);
          return (
            <div
              key={key}
              className={`flex justify-center ${s.inRange ? 'bg-accent/15' : ''} ${s.rangeStart || i % 7 === 0 ? 'rounded-l-full' : ''} ${s.rangeEnd || i % 7 === 6 ? 'rounded-r-full' : ''}`}
            >
              <button
                type="button"
                data-key={key}
                role="gridcell"
                aria-selected={s.selected}
                aria-label={formatDate(d, 'EEEE d MMMM yyyy')}
                tabIndex={isSameDay(d, focus) ? 0 : -1}
                disabled={off}
                onClick={() => onPick(key)}
                className={`flex h-10 w-10 items-center justify-center rounded-full text-[15px] tabular-nums transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:cursor-not-allowed disabled:opacity-20 ${
                  s.selected
                    ? 'bg-accent font-semibold text-bg'
                    : isToday
                      ? 'font-semibold text-accent ring-1 ring-inset ring-accent/60 hover:bg-surface'
                      : outside
                        ? 'text-muted/50 hover:bg-surface'
                        : 'text-fg hover:bg-surface'
                }`}
              >
                {formatDate(d, 'd')}
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** The day grid with its header and month chooser; owns which month is showing. */
function Calendar({ initial, onPick, state, bounds }: { initial: Date; onPick: (key: string) => void; state: (key: string) => DayState; bounds: Bounds }) {
  const [view, setView] = useState(() => startOfMonth(initial));
  const [focus, setFocus] = useState(initial);
  const [months, setMonths] = useState(false);
  return (
    <>
      <MonthHeader view={view} onView={setView} months={months} onToggle={() => setMonths(!months)} />
      {months ? (
        <MonthChooser
          view={view}
          bounds={bounds}
          onPick={(m) => {
            setView(m);
            setMonths(false);
          }}
        />
      ) : (
        <DayGrid view={view} onView={setView} focus={focus} onFocus={setFocus} onPick={onPick} state={state} bounds={bounds} />
      )}
    </>
  );
}

const footerBtn = 'rounded-full px-3.5 py-2 text-[15px] font-medium transition';

/** A picker for one date, opened by whatever the caller renders (a field, a page title…). */
export function DatePickerDialog({
  label,
  value,
  onChange,
  onClose,
  min,
  max,
  clearable,
}: {
  label: string;
  value: string;
  onChange: (d: string) => void;
  onClose: () => void;
  min?: string;
  max?: string;
  clearable?: boolean;
}) {
  const { t } = useTranslation();
  const bounds = { min, max };
  const todayKey = toDateKey(new Date());
  const pick = (key: string) => {
    onChange(key);
    onClose();
  };
  const none: DayState = { selected: false, inRange: false, rangeStart: false, rangeEnd: false };
  return (
    <PickerShell
      label={label}
      onClose={onClose}
      footer={
        <>
          <button type="button" className={`${footerBtn} bg-surface text-fg hover:bg-border disabled:opacity-30`} disabled={outOfBounds(todayKey, bounds)} onClick={() => pick(todayKey)}>
            {t('datePicker.today')}
          </button>
          {clearable && value && (
            <button type="button" className={`${footerBtn} text-muted hover:text-fg`} onClick={() => pick('')}>
              {t('datePicker.clear')}
            </button>
          )}
          <div className="flex-1" />
          <button type="button" className={`${footerBtn} text-muted hover:text-fg`} onClick={onClose}>
            {t('common.cancel')}
          </button>
        </>
      }
    >
      <p className="px-2 text-[13px] text-muted">{label}</p>
      <p className="mb-3 px-2 text-[22px] font-semibold tracking-tight first-letter:uppercase">{value ? formatDate(value, 'EEEE d MMMM') : t('datePicker.none')}</p>
      <Calendar initial={value ? fromDateKey(value) : new Date()} bounds={bounds} onPick={pick} state={(key) => (key === value ? { ...none, selected: true } : none)} />
    </PickerShell>
  );
}

/**
 * A date as the app writes it ("Vie 18 Dic 2026"); a tap opens the app's date
 * picker. Empty shows `placeholder` (or the label). `clearable` adds "Clear".
 */
export function DateField({
  label,
  value,
  onChange,
  min,
  max,
  placeholder,
  clearable,
  format = 'EEE d MMM yyyy',
  className = '',
}: {
  label: string;
  value: string;
  onChange: (d: string) => void;
  min?: string;
  max?: string;
  placeholder?: string;
  clearable?: boolean;
  format?: string;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className={`pill min-w-0 whitespace-nowrap ${value ? 'capitalize' : 'text-muted'} ${className}`} aria-label={label} aria-haspopup="dialog" onClick={() => setOpen(true)}>
        {value ? formatDate(value, format) : (placeholder ?? label)}
      </button>
      {open && <DatePickerDialog label={label} value={value} onChange={onChange} onClose={() => setOpen(false)} min={min} max={max} clearable={clearable} />}
    </>
  );
}

/** "1 – 6 dic 2026", "28 nov – 6 dic 2026" or "28 dic 2026 – 3 ene 2027". */
export function rangeLabel(from: string, to: string) {
  const a = fromDateKey(from);
  const b = fromDateKey(to);
  if (from === to) return formatDate(a, 'd MMM yyyy');
  if (a.getFullYear() !== b.getFullYear()) return `${formatDate(a, 'd MMM yyyy')} – ${formatDate(b, 'd MMM yyyy')}`;
  if (isSameMonth(a, b)) return `${formatDate(a, 'd')} – ${formatDate(b, 'd MMM yyyy')}`;
  return `${formatDate(a, 'd MMM')} – ${formatDate(b, 'd MMM yyyy')}`;
}

/**
 * Two dates (both included) in one picker: the first tap sets the start, the
 * second the end (a tap before the start begins again), then Apply.
 */
export function DateRangeField({ label, from, to, onChange, min, max }: { label: string; from: string; to: string; onChange: (r: { from: string; to: string }) => void; min?: string; max?: string }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<{ from: string; to: string | null }>({ from, to });
  const show = () => {
    setDraft({ from, to });
    setOpen(true);
  };
  const close = () => setOpen(false);
  const pick = (key: string) => setDraft((d) => (d.to == null && key >= d.from ? { from: d.from, to: key } : { from: key, to: null }));
  const state = (key: string): DayState => {
    const end = draft.to ?? draft.from;
    const edge = key === draft.from || key === draft.to;
    const span = draft.to != null && draft.to !== draft.from;
    return {
      selected: edge,
      inRange: span && key >= draft.from && key <= end,
      rangeStart: key === draft.from,
      rangeEnd: key === end,
    };
  };
  return (
    <>
      <button type="button" className="pill whitespace-nowrap" aria-label={label} aria-haspopup="dialog" onClick={show}>
        <Icon name="calendar" size={16} className="mr-1.5 text-muted" />
        {rangeLabel(from, to)}
      </button>
      {open && (
        <PickerShell
          label={label}
          onClose={close}
          footer={
            <>
              <div className="flex-1" />
              <button type="button" className={`${footerBtn} text-muted hover:text-fg`} onClick={close}>
                {t('common.cancel')}
              </button>
              <button
                type="button"
                className={`${footerBtn} bg-accent text-bg disabled:opacity-40`}
                disabled={draft.to == null}
                onClick={() => {
                  if (draft.to == null) return;
                  onChange({ from: draft.from, to: draft.to });
                  close();
                }}
              >
                {t('datePicker.apply')}
              </button>
            </>
          }
        >
          <p className="px-2 text-[13px] text-muted">{draft.to == null ? t('datePicker.pickEnd') : label}</p>
          <p className="mb-3 px-2 text-[20px] font-semibold tracking-tight">{draft.to == null ? `${formatDate(draft.from, 'd MMM yyyy')} – …` : rangeLabel(draft.from, draft.to)}</p>
          <Calendar initial={fromDateKey(to)} bounds={{ min, max }} onPick={pick} state={state} />
        </PickerShell>
      )}
    </>
  );
}
