import '@fontsource/geist-sans/400.css';
import '@fontsource/geist-sans/500.css';
import '@fontsource/geist-sans/600.css';
import '@fontsource/geist-mono/400.css';
import {
  useEffect,
  useId,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type InputHTMLAttributes,
  type KeyboardEvent,
  type ReactNode,
  type TextareaHTMLAttributes,
} from 'react';
import { createPortal } from 'react-dom';
import emblemA from '../assets/afd/emblem-a.svg';
import emblemB from '../assets/afd/emblem-b.svg';

/**
 * Design System 3.0 components, built to the specs in the Figma file. Each one is the smallest
 * version these screens need: the sizes, tones, and states that are used here and no others.
 */

export type Tone = 'neutral' | 'info' | 'success' | 'warning' | 'danger' | 'accent';

/** A Material Symbols Rounded glyph. Icons here are decoration: the text beside them carries the meaning. */
export function Icon({ name, size = 18, fill = false, className = '' }: { name: string; size?: number; fill?: boolean; className?: string }) {
  return (
    <span
      aria-hidden="true"
      translate="no"
      className={`ds-icon ${fill ? 'ds-icon-fill' : ''} ${className}`}
      style={{ fontSize: size, width: size, height: size }}
    >
      {name}
    </span>
  );
}

type ButtonKind = 'primary' | 'secondary' | 'tertiary' | 'neutral' | 'danger';

const BUTTON_KIND: Record<ButtonKind, string> = {
  primary: 'bg-ds-accent text-white hover:bg-ds-accent-hover active:bg-ds-accent-press',
  secondary: 'border border-ds-accent text-fg-accent hover:bg-ds-accent-5 active:bg-ds-accent-10',
  tertiary: 'text-fg-accent hover:bg-ds-accent-5 active:bg-ds-accent-10',
  neutral: 'border border-ds-line bg-ds-base text-fg-primary hover:bg-ds-2 active:bg-ds-3',
  danger: 'bg-ds-danger text-white hover:bg-ds-danger-hover',
};

const BUTTON_SIZE = { s: 'h-7 px-3.5', m: 'h-9 px-4' };

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  kind?: ButtonKind;
  size?: keyof typeof BUTTON_SIZE;
  /** A glyph before the label. */
  icon?: string;
}

/** Button: a pill, 28 px tall at S and 36 px at M, with the label in Label/S. */
export function Button({ kind = 'neutral', size = 's', icon, className = '', children, type = 'button', ...rest }: ButtonProps) {
  return (
    <button
      type={type}
      className={`ds-label-s inline-flex shrink-0 items-center justify-center gap-1 whitespace-nowrap rounded-full disabled:cursor-not-allowed disabled:border-transparent disabled:bg-ds-neutral-bg disabled:text-black/40 ${BUTTON_KIND[kind]} ${BUTTON_SIZE[size]} ${className}`}
      {...rest}
    >
      {icon && <Icon name={icon} size={18} className="-ml-0.5" />}
      {children}
    </button>
  );
}

/** A text button that sits in a sentence or a row of quiet actions. */
/** The hover line is drawn under the whole link, since an underline would break at an icon inside it. */
export function LinkButton({ className = '', children, type = 'button', ...rest }: ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type={type}
      className={`ds-label-s relative -mx-1 inline-flex min-h-6 items-center gap-1 rounded px-1 text-fg-accent after:pointer-events-none after:absolute after:inset-x-1 after:bottom-[3px] after:h-px after:bg-current after:opacity-0 hover:after:opacity-100 ${className}`}
      {...rest}
    >
      {children}
    </button>
  );
}

interface IconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  icon: string;
  /** Said aloud by a screen reader and shown on hover, since the button has no text of its own. */
  label: string;
  size?: 's' | 'xs';
}

export function IconButton({ icon, label, size = 's', className = '', type = 'button', ...rest }: IconButtonProps) {
  return (
    <button
      type={type}
      aria-label={label}
      title={label}
      className={`inline-flex shrink-0 items-center justify-center rounded-full text-fg-secondary hover:bg-ds-hover hover:text-fg-primary active:bg-ds-press disabled:opacity-40 ${
        size === 's' ? 'h-7 w-7' : 'h-6 w-6'
      } ${className}`}
      {...rest}
    >
      <Icon name={icon} size={size === 's' ? 18 : 16} />
    </button>
  );
}

const TAG_BG: Record<Tone, string> = {
  neutral: 'bg-ds-neutral-bg',
  info: 'bg-ds-info-bg',
  success: 'bg-ds-success-bg',
  warning: 'bg-ds-warning-bg',
  danger: 'bg-ds-danger-bg',
  accent: 'bg-ds-accent-10',
};

const TONE_TEXT: Record<Tone, string> = {
  neutral: 'text-fg-secondary',
  info: 'text-ds-info-fg',
  success: 'text-ds-success-fg',
  warning: 'text-ds-warning-fg',
  danger: 'text-ds-danger',
  accent: 'text-fg-accent',
};

/**
 * Tag: a static label for a status or a date. At S it is a tinted block with dark text. At XS it
 * is coloured text with no block, for a status that sits inside a line.
 */
export function Tag({
  tone = 'neutral',
  size = 's',
  icon,
  children,
  className = '',
  title,
}: {
  tone?: Tone;
  size?: 's' | 'xs';
  icon?: string;
  children: ReactNode;
  className?: string;
  title?: string;
}) {
  if (size === 'xs') {
    return (
      <span title={title} className={`ds-label-s inline-flex min-h-6 max-w-full shrink-0 items-center gap-1 ${TONE_TEXT[tone]} ${className}`}>
        {icon && <Icon name={icon} size={16} />}
        {children}
      </span>
    );
  }
  return (
    <span
      title={title}
      className={`ds-label-s inline-flex min-h-7 max-w-full shrink-0 items-center gap-1 rounded-lg px-2 py-0.5 text-fg-primary ${TAG_BG[tone]} ${className}`}
    >
      {icon && <Icon name={icon} size={18} className={TONE_TEXT[tone]} />}
      {children}
    </span>
  );
}

const DOT: Record<Tone, string> = {
  neutral: 'bg-fg-tertiary',
  info: 'bg-ds-info-fg',
  success: 'bg-ds-success-fg',
  warning: 'bg-ds-warning-fg',
  danger: 'bg-ds-danger',
  accent: 'bg-ds-accent',
};

/** Dot Status: a dot in a tinted ring with its label. The label says what the colour means. */
export function DotStatus({ tone = 'neutral', children, className = '' }: { tone?: Tone; children: ReactNode; className?: string }) {
  return (
    <span className={`ds-body-s inline-flex min-w-0 items-center gap-1.5 text-fg-primary ${className}`}>
      <span aria-hidden="true" className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full ${TAG_BG[tone]}`}>
        <span className={`h-1.5 w-1.5 rounded-full ${DOT[tone]}`} />
      </span>
      <span className="min-w-0 truncate">{children}</span>
    </span>
  );
}

/** Chip: a small control that is on or off, for a filter. */
export function Chip({
  selected = false,
  children,
  className = '',
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { selected?: boolean }) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      className={`ds-label-s inline-flex h-7 shrink-0 items-center gap-1 whitespace-nowrap rounded-lg px-2 ${
        selected ? 'bg-ds-accent-10 text-fg-accent' : 'bg-ds-fill text-fg-primary hover:bg-ds-press'
      } ${className}`}
      {...rest}
    >
      {children}
    </button>
  );
}

/** Moves focus along a row of tabs or segments with the arrow keys, as their roles promise. */
function arrowFocus(event: KeyboardEvent<HTMLElement>) {
  if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;
  const items = [...event.currentTarget.querySelectorAll<HTMLElement>('[role="tab"], [role="radio"]')];
  const at = items.indexOf(document.activeElement as HTMLElement);
  if (at < 0) return;
  event.preventDefault();
  const next = items[(at + (event.key === 'ArrowRight' ? 1 : items.length - 1)) % items.length];
  next.focus();
  next.click();
}

export interface Choice<T extends string> {
  id: T;
  label: string;
  icon?: string;
  /** A count beside the label. */
  count?: number;
  /** Marks the control for the tour. */
  tour?: string;
}

/** Tab Menu, filled style: the views of one thing. */
export function Tabs<T extends string>({
  label,
  tabs,
  value,
  onChange,
  className = '',
}: {
  label: string;
  tabs: Array<Choice<T>>;
  value: T;
  onChange: (value: T) => void;
  className?: string;
}) {
  return (
    <div role="tablist" aria-label={label} onKeyDown={arrowFocus} className={`flex min-w-0 items-center gap-1 ${className}`}>
      {tabs.map((tab) => {
        const selected = tab.id === value;
        return (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={selected}
            tabIndex={selected ? 0 : -1}
            data-tour={tab.tour}
            onClick={() => onChange(tab.id)}
            className={`ds-label-s inline-flex h-7 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-2 ${
              selected ? 'bg-ds-accent-10 text-fg-accent' : 'text-fg-secondary hover:bg-ds-hover hover:text-fg-primary'
            }`}
          >
            {tab.icon && <Icon name={tab.icon} size={16} />}
            {tab.label}
            {tab.count !== undefined && <span className="tabular-nums font-normal">{tab.count}</span>}
          </button>
        );
      })}
    </div>
  );
}

/** Segmented Control: one choice out of a few, shown side by side. */
export function Segmented<T extends string>({
  label,
  options,
  value,
  onChange,
  className = '',
}: {
  label: string;
  options: Array<Choice<T>>;
  value: T;
  onChange: (value: T) => void;
  className?: string;
}) {
  return (
    <div
      role="radiogroup"
      aria-label={label}
      onKeyDown={arrowFocus}
      className={`inline-flex h-8 shrink-0 items-center rounded-lg bg-ds-2 p-0.5 ${className}`}
    >
      {options.map((option) => {
        const selected = option.id === value;
        return (
          <button
            key={option.id}
            type="button"
            role="radio"
            aria-checked={selected}
            tabIndex={selected ? 0 : -1}
            data-tour={option.tour}
            onClick={() => onChange(option.id)}
            className={`ds-label-s inline-flex h-7 items-center gap-1.5 whitespace-nowrap rounded-md px-2.5 ${
              selected ? 'bg-ds-base text-fg-accent shadow-ds-xs' : 'text-fg-secondary hover:text-fg-primary'
            }`}
          >
            {option.icon && <Icon name={option.icon} size={16} />}
            {option.label}
            {option.count !== undefined && <span className="tabular-nums font-normal">{option.count}</span>}
          </button>
        );
      })}
    </div>
  );
}

/**
 * Checkbox: the system's 16 px box inside a 28 px target, so it can be hit without aiming. The
 * input itself is the control, which keeps the keyboard and screen readers on native behaviour.
 */
export function Checkbox({
  label,
  checked,
  indeterminate = false,
  onChange,
  className = '',
  disabled = false,
}: {
  /** Names the box for a screen reader. Shown beside the box when `children` is not given. */
  label: string;
  checked: boolean;
  indeterminate?: boolean;
  onChange: (checked: boolean) => void;
  className?: string;
  disabled?: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (input.current) input.current.indeterminate = indeterminate;
  }, [indeterminate]);
  const on = checked || indeterminate;
  return (
    <label
      className={`relative inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md ${
        disabled ? 'cursor-not-allowed opacity-40' : 'cursor-pointer hover:bg-ds-hover'
      } ${className}`}
    >
      <input
        ref={input}
        type="checkbox"
        aria-label={label}
        checked={checked}
        disabled={disabled}
        onChange={(event) => onChange(event.target.checked)}
        className="peer absolute inset-0 h-full w-full cursor-[inherit] opacity-0"
      />
      <span
        aria-hidden="true"
        className={`flex h-4 w-4 items-center justify-center rounded border-[1.5px] peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-ds-accent ${
          on ? 'border-ds-accent bg-ds-accent text-white' : 'border-fg-secondary bg-ds-base'
        }`}
      >
        {on && <Icon name={indeterminate ? 'remove' : 'check'} size={14} />}
      </span>
    </label>
  );
}

const ALERT_ICON: Record<Tone, string> = {
  neutral: 'info',
  info: 'info',
  success: 'check_circle',
  warning: 'error',
  danger: 'error',
  accent: 'info',
};

const ALERT_BORDER: Record<Tone, string> = {
  neutral: 'border-fg-tertiary',
  info: 'border-ds-info',
  success: 'border-ds-success',
  warning: 'border-ds-warning',
  danger: 'border-ds-danger',
  accent: 'border-ds-accent',
};

/**
 * Inline Alert, and Banner when it has no title: a tinted block with a strong left edge. It draws
 * the eye to something without stopping the work around it.
 */
export function Alert({
  tone = 'info',
  title,
  children,
  actions,
  className = '',
  live = false,
}: {
  tone?: Tone;
  title?: string;
  children?: ReactNode;
  /** Buttons that answer the alert. */
  actions?: ReactNode;
  className?: string;
  /** Announces the alert to a screen reader when it appears. */
  live?: boolean;
}) {
  return (
    <div
      role={live ? 'status' : undefined}
      aria-live={live ? 'polite' : undefined}
      className={`flex items-start gap-3 rounded border-l-4 px-3 py-2 ${TAG_BG[tone]} ${ALERT_BORDER[tone]} ${className}`}
    >
      <Icon name={ALERT_ICON[tone]} size={20} className={`mt-0.5 ${TONE_TEXT[tone]}`} />
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        {title && <p className="ds-label-m text-fg-primary">{title}</p>}
        {children && <div className="ds-body-s text-fg-primary">{children}</div>}
        {actions && <div className="flex flex-wrap items-center gap-2 pt-1">{actions}</div>}
      </div>
    </div>
  );
}

/** Infocon: a small "i" that opens a short explanation, such as where a figure comes from. */
export function Infocon({ label, children, align = 'left' }: { label: string; children: ReactNode; align?: 'left' | 'right' }) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLSpanElement>(null);
  const id = useId();

  useEffect(() => {
    if (!open) return;
    const onDown = (event: MouseEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <span ref={root} className="relative inline-flex">
      <button
        type="button"
        aria-label={label}
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onClick={() => setOpen((before) => !before)}
        className="inline-flex h-6 w-6 items-center justify-center rounded-full text-fg-tertiary hover:bg-ds-hover hover:text-fg-primary"
      >
        <Icon name="info" size={18} />
      </button>
      {open && (
        <span
          id={id}
          role="note"
          className={`ds-body-s absolute top-full z-30 mt-1 block w-[280px] rounded-xl border border-ds-line bg-ds-base px-3 py-2 text-left font-normal text-fg-primary shadow-ds-m ${
            align === 'right' ? 'right-0' : 'left-0'
          }`}
        >
          {children}
        </span>
      )}
    </span>
  );
}

/** Score Card: one figure about the work, with what it counts and what it is measured against. */
export function ScoreCard({
  title,
  subtitle,
  value,
  unit,
  info,
  children,
  className = '',
  heading: Heading = 'h3',
}: {
  title: string;
  subtitle: string;
  value: string;
  unit?: string;
  /** Where the figure comes from, behind the card's "i". */
  info?: ReactNode;
  /** The line under the figure: a tag and a few words. */
  children?: ReactNode;
  className?: string;
  /** The heading level the title takes, so the page's outline has no gaps. */
  heading?: 'h2' | 'h3';
}) {
  return (
    <section aria-label={title} className={`flex min-w-0 flex-col gap-2 rounded-[10px] border border-ds-line bg-ds-base p-5 ${className}`}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <Heading className="ds-label-m truncate text-fg-primary">{title}</Heading>
          <p className="ds-support text-fg-tertiary">{subtitle}</p>
        </div>
        {info && (
          <Infocon label={`About ${title}`} align="right">
            {info}
          </Infocon>
        )}
      </div>
      <p className="flex items-baseline gap-2 text-fg-primary">
        <span className="ds-num-m">{value}</span>
        {unit && <span className="ds-num-s">{unit}</span>}
      </p>
      {children && <div className="ds-body-s flex min-h-7 flex-wrap items-center gap-2 text-fg-tertiary">{children}</div>}
    </section>
  );
}

/** Disclosure: secondary content that stays folded until it is asked for. */
export function Disclosure({
  label,
  count,
  defaultOpen = false,
  children,
  className = '',
}: {
  label: string;
  count?: number;
  defaultOpen?: boolean;
  children: ReactNode;
  className?: string;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const id = useId();
  return (
    <div className={`flex flex-col ${className}`}>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen((before) => !before)}
        className="ds-label-s -mx-1 inline-flex min-h-7 items-center gap-1 self-start rounded px-1 text-fg-primary hover:bg-ds-hover"
      >
        {label}
        {count !== undefined && <span className="font-normal tabular-nums text-fg-tertiary">{count}</span>}
        <Icon name={open ? 'keyboard_arrow_up' : 'keyboard_arrow_down'} size={18} className="text-fg-secondary" />
      </button>
      {/* Kept in the page while closed, so the button always has the region it controls. */}
      <div id={id} hidden={!open} className="pt-2">
        {open && children}
      </div>
    </div>
  );
}

/** The Assistant Emblem: the mark for anything an agent did or is doing. It is built from the system's own two shapes. */
export function Emblem({ size = 18, className = '' }: { size?: number; className?: string }) {
  const long = size * 1.1111;
  const short = size * 0.6201;
  return (
    <span aria-hidden="true" className={`relative inline-block shrink-0 ${className}`} style={{ width: size, height: size }}>
      <img
        src={emblemA}
        alt=""
        width={short}
        height={long}
        className="absolute left-1/2 top-1/2 max-w-none -translate-x-1/2 -translate-y-1/2 -rotate-45"
        style={{ width: short, height: long }}
      />
      <img
        src={emblemB}
        alt=""
        width={long}
        height={short}
        className="absolute left-1/2 top-1/2 max-w-none -translate-x-1/2 -translate-y-1/2 -rotate-45"
        style={{ width: long, height: short }}
      />
    </span>
  );
}

function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/);
  return ((parts[0]?.[0] ?? '') + (parts.length > 1 ? parts.at(-1)![0] : '')).toUpperCase();
}

/** Assignment: who an authorization is assigned to, as initials with the name beside or behind them. */
export function Assignee({ name, showName = false, size = 24 }: { name: string; showName?: boolean; size?: number }) {
  const none = !name || name === 'Unassigned';
  return (
    <span className="ds-body-s inline-flex min-w-0 items-center gap-1.5 text-fg-primary" title={none ? 'Unassigned' : name}>
      {none ? (
        <span
          aria-hidden="true"
          className="flex shrink-0 items-center justify-center rounded-full border border-dashed border-ds-line-strong text-fg-tertiary"
          style={{ width: size, height: size }}
        >
          <Icon name="person_add" size={size * 0.6} />
        </span>
      ) : (
        <span
          aria-hidden="true"
          className="flex shrink-0 items-center justify-center rounded-full bg-ds-violet font-medium text-white"
          style={{ width: size, height: size, fontSize: Math.max(11, size * 0.46) }}
        >
          {initialsOf(name)}
        </span>
      )}
      {showName ? <span className="min-w-0 truncate">{none ? 'Unassigned' : name}</span> : <span className="sr-only">{none ? 'Unassigned' : name}</span>}
    </span>
  );
}

const FIELD = 'ds-body-s w-full rounded-md bg-ds-fill px-2 text-fg-primary placeholder:text-ds-placeholder';

interface FieldShell {
  label: string;
  /** What is wrong with the value and how to fix it. Shown under the field and read out when it appears. */
  error?: string;
  hint?: string;
  className?: string;
}

function FieldWrap({ id, label, error, hint, className = '', children }: FieldShell & { id: string; children: ReactNode }) {
  return (
    <div className={`flex flex-col gap-0.5 ${className}`}>
      <label htmlFor={id} className="ds-label-s text-fg-secondary">
        {label}
      </label>
      {children}
      {hint && !error && (
        <p id={`${id}-hint`} className="ds-support text-fg-tertiary">
          {hint}
        </p>
      )}
      {error && (
        <p id={`${id}-error`} role="alert" className="ds-support text-ds-danger">
          {error}
        </p>
      )}
    </div>
  );
}

/** Field, filled style: a labelled text input. */
export function TextField({ label, error, hint, className, ...rest }: FieldShell & Omit<InputHTMLAttributes<HTMLInputElement>, 'className'>) {
  const id = useId();
  return (
    <FieldWrap id={id} label={label} error={error} hint={hint} className={className}>
      <input
        id={id}
        autoComplete="off"
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-error` : hint ? `${id}-hint` : undefined}
        className={`${FIELD} h-7 ${error ? 'outline outline-1 outline-ds-danger' : ''}`}
        {...rest}
      />
    </FieldWrap>
  );
}

export function TextArea({ label, error, hint, className, ...rest }: FieldShell & Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, 'className'>) {
  const id = useId();
  return (
    <FieldWrap id={id} label={label} error={error} hint={hint} className={className}>
      <textarea
        id={id}
        autoComplete="off"
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-error` : hint ? `${id}-hint` : undefined}
        className={`${FIELD} resize-none py-1.5 ${error ? 'outline outline-1 outline-ds-danger' : ''}`}
        {...rest}
      />
    </FieldWrap>
  );
}

/** Modal: a decision that has to be made before anything else. It keeps the keyboard inside it until it closes. */
export function Modal({
  title,
  children,
  footer,
  onClose,
  width = 520,
}: {
  title: string;
  children: ReactNode;
  footer: ReactNode;
  onClose: () => void;
  width?: number;
}) {
  const panel = useRef<HTMLDivElement>(null);
  const titleId = useId();

  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    panel.current?.querySelector<HTMLElement>('[data-autofocus], button, input, textarea')?.focus();
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        onClose();
        return;
      }
      if (event.key !== 'Tab' || !panel.current) return;
      const items = [...panel.current.querySelectorAll<HTMLElement>('button, input, textarea, select, a[href]')].filter(
        (item) => !item.hasAttribute('disabled'),
      );
      if (items.length === 0) return;
      const first = items[0];
      const last = items.at(-1)!;
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKey, true);
    return () => {
      document.removeEventListener('keydown', onKey, true);
      before?.focus();
    };
  }, [onClose]);

  return createPortal(
    <div className="afd fixed inset-0 z-[9980] flex items-center justify-center overscroll-contain bg-ds-scrim p-6" onMouseDown={onClose}>
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onMouseDown={(event) => event.stopPropagation()}
        style={{ width }}
        className="flex max-h-full max-w-full flex-col overflow-hidden rounded-2xl bg-ds-base shadow-ds-l"
      >
        <div className="flex shrink-0 items-start justify-between gap-3 px-5 pb-2 pt-4">
          <h2 id={titleId} className="ds-h4 text-pretty text-fg-primary">
            {title}
          </h2>
          <IconButton icon="close" label="Close" onClick={onClose} className="-mr-1.5 -mt-0.5" />
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-4">{children}</div>
        <div className="flex shrink-0 flex-wrap items-center justify-end gap-2 border-t border-ds-line px-5 py-3">{footer}</div>
      </div>
    </div>,
    document.body,
  );
}

export type StepState = 'done' | 'active' | 'future' | 'error';

/** Stepper, horizontal and compact: where something is along a path that always runs in the same order. */
export function Stepper({ label, steps }: { label: string; steps: Array<{ label: string; state: StepState }> }) {
  return (
    <ol aria-label={label} className="flex min-w-0 items-center gap-2">
      {steps.map((step, index) => (
        <li
          key={step.label}
          aria-current={step.state === 'active' || step.state === 'error' ? 'step' : undefined}
          className={`flex min-w-0 items-center gap-2 ${index < steps.length - 1 ? 'flex-1' : ''}`}
        >
          <span
            className={`ds-label-s inline-flex shrink-0 items-center gap-1 ${
              step.state === 'active'
                ? 'text-fg-accent'
                : step.state === 'error'
                  ? 'text-ds-danger'
                  : step.state === 'done'
                    ? 'text-fg-primary'
                    : 'font-normal text-fg-tertiary'
            }`}
          >
            <Icon
              name={step.state === 'done' ? 'check' : step.state === 'error' ? 'error' : 'circle'}
              fill={step.state === 'active'}
              size={step.state === 'done' ? 16 : 14}
              className={step.state === 'done' ? 'text-fg-accent' : ''}
            />
            {step.label}
            {step.state === 'done' && <span className="sr-only">, done</span>}
          </span>
          {index < steps.length - 1 && (
            <span aria-hidden="true" className={`h-px min-w-3 flex-1 ${step.state === 'done' ? 'bg-ds-accent' : 'bg-ds-line-strong'}`} />
          )}
        </li>
      ))}
    </ol>
  );
}

/** A turning ring for work that is under way. It always sits beside words that say what is happening. */
export function Spinner({ size = 16, className = '' }: { size?: number; className?: string }) {
  return <Icon name="progress_activity" size={size} className={`animate-spin text-fg-accent ${className}`} />;
}
