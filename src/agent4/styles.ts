import type { AttentionItem, ItemKind, Tone } from './attention';

const BUTTON =
  'inline-flex shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-full font-medium transition-colors disabled:opacity-40';

/** Class strings the Today page shares, matching the tracker's buttons, fields, and chips. */
export const PRIMARY_BUTTON = `${BUTTON} h-8 bg-primary px-4 text-sm text-white hover:bg-primary-hover`;

export const SECONDARY_BUTTON = `${BUTTON} h-8 border border-outline bg-white px-3.5 text-sm text-text-primary hover:bg-surface-variant`;

/** For an option that is not the recommended one, and for actions in a header. */
export const SMALL_BUTTON = `${BUTTON} h-7 border border-outline bg-white px-3 text-[13px] text-text-primary hover:bg-surface-variant`;

export const LINK_BUTTON = 'text-xs font-medium text-primary hover:underline';

export const FIELD =
  'h-8 rounded-lg border border-outline bg-white px-3 text-[13px] text-text-primary outline-none placeholder:text-text-secondary focus:border-primary';

export const TONE_CHIP: Record<Tone, string> = {
  danger: 'bg-[#fde8e7] text-[#b3261e]',
  warning: 'bg-[#fff1d6] text-[#8a5a00]',
  primary: 'bg-[#e7eafd] text-primary',
  success: 'bg-[#e3f4e4] text-[#256b2a]',
  neutral: 'bg-[#efefef] text-text-secondary',
};

const KIND_TONE: Record<ItemKind, Tone> = {
  review: 'primary',
  stopped: 'danger',
  denied: 'danger',
  confirm: 'primary',
  patient_text: 'success',
  patient_replied: 'success',
  expiring: 'warning',
  extension_pending: 'warning',
  visit_before_decision: 'warning',
  visit_before_docs: 'warning',
  working: 'primary',
  with_payer: 'neutral',
  with_provider: 'neutral',
  with_patient: 'neutral',
  watching: 'neutral',
  done: 'success',
};

/** The color an item carries: its deadline's when it has one, and its kind's otherwise. */
export function toneOf(item: AttentionItem): Tone {
  if (item.kind === 'review' && item.agentCase.issue) return 'warning';
  if (item.section !== 'track' && item.due && item.due.tone !== 'neutral') return item.due.tone;
  return KIND_TONE[item.kind];
}
