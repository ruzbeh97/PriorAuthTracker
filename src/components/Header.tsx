import { Bell, ChevronDown, ChevronUp, PanelLeft, Search } from 'lucide-react';
import type { ReactNode } from 'react';

/** A person with sound coming out, filled. */
function DictationIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]" fill="currentColor" aria-hidden="true">
      <circle cx="9" cy="8" r="3.6" />
      <path d="M2.5 19.2c0-3 2.9-5 6.5-5s6.5 2 6.5 5c0 .6-.4 1-1 1h-11c-.6 0-1-.4-1-1Z" />
      <path d="M15.6 5.2a4.2 4.2 0 0 1 0 5.6" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      <path d="M18.2 3a7.4 7.4 0 0 1 0 10" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

/** A microphone with a sparkle at its shoulder. */
function ScribeIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="7.5" y="7" width="6" height="10" rx="3" />
      <path d="M4.5 12.5a6 6 0 0 0 12 0" />
      <path d="M10.5 18.5V22" />
      <path d="M8 22h5" />
      <path d="M18 2.2c.4 2 1 2.6 3 3-2 .4-2.6 1-3 3-.4-2-1-2.6-3-3 2-.4 2.6-1 3-3Z" fill="currentColor" stroke="none" />
    </svg>
  );
}

/** Two soft, overlapping four-point shapes. */
function AthelasAiIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-[22px] w-[22px]" aria-hidden="true">
      <defs>
        <filter id="athelas-ai-soft" x="-30%" y="-30%" width="160%" height="160%">
          <feGaussianBlur stdDeviation="0.75" />
        </filter>
      </defs>
      <g filter="url(#athelas-ai-soft)" fill="currentColor">
        <rect x="5.5" y="5.5" width="13" height="13" rx="3.5" transform="rotate(45 12 12)" opacity="0.55" />
        <rect x="7.5" y="7.5" width="9" height="9" rx="2.5" opacity="0.7" />
      </g>
    </svg>
  );
}

interface DetailHeaderInfo {
  patientName: string;
  authNumber: string;
  index: number;
  total: number;
}

interface HeaderProps {
  onToggleSidebar: () => void;
  activePage: string;
  detailHeaderInfo?: DetailHeaderInfo | null;
  onNavigateRecord?: (dir: 'prev' | 'next') => void;
  onBackToTable?: () => void;
  /** Extra controls shown just before Dictation. */
  actions?: ReactNode;
  aiOpen?: boolean;
  onToggleAi?: () => void;
}

export default function Header({
  onToggleSidebar,
  activePage,
  detailHeaderInfo,
  onNavigateRecord,
  onBackToTable,
  actions,
  aiOpen = false,
  onToggleAi,
}: HeaderProps) {
  const patientsPage = activePage === 'Patients';
  const orderManagerPage = activePage === 'Order Manager';
  const tasksPage = activePage === 'Tasks';
  const preferencesPage = activePage === 'Preferences';
  const sectionLabel = patientsPage || orderManagerPage ? 'Medical Records' : 'Daily Operations';
  const pageLabel = patientsPage
    ? 'Patients'
    : orderManagerPage
      ? 'Order Manager'
      : tasksPage
        ? 'Tasks'
        : preferencesPage
          ? 'Preferences'
          : 'Prior Authorizations';

  return (
    <header className="flex items-center gap-2 h-9 px-2 bg-shell shrink-0">
      <button
        onClick={onToggleSidebar}
        title="Toggle sidebar"
        className="flex items-center justify-center w-7 h-7 shrink-0 rounded-lg text-shell-fg-subtle hover:bg-black/5 transition-colors"
      >
        <PanelLeft className="w-4 h-4" strokeWidth={1.75} />
      </button>

      <nav className="flex items-center gap-1.5 shrink-0 text-[13px]">
        {patientsPage || orderManagerPage ? (
          <span className="text-shell-fg-subtle">{sectionLabel}</span>
        ) : (
          <button
            onClick={onBackToTable}
            className="text-shell-fg-subtle hover:text-shell-fg transition-colors"
          >
            Daily Operations
          </button>
        )}
        <span className="text-shell-fg-subtle/60">/</span>
        {detailHeaderInfo ? (
          <>
            <button
              onClick={onBackToTable}
              className="text-shell-fg-subtle hover:text-shell-fg transition-colors"
            >
              Prior Authorizations
            </button>
            <span className="text-shell-fg-subtle/60">/</span>
            <span className="font-medium text-shell-fg">{detailHeaderInfo.patientName}</span>
            <span className="text-shell-fg-subtle">{detailHeaderInfo.authNumber}</span>
          </>
        ) : (
          <span className="font-medium text-shell-fg">
            {pageLabel}
          </span>
        )}
      </nav>

      {detailHeaderInfo ? (
        <div className="flex-1" />
      ) : (
        <div className="flex flex-1 items-center justify-center gap-1 min-w-0">
          <button
            title="Notifications"
            className="flex items-center justify-center w-7 h-7 shrink-0 rounded-lg text-shell-fg-subtle hover:bg-black/5 transition-colors"
          >
            <Bell className="w-4 h-4" strokeWidth={1.75} />
          </button>
          <button className="relative flex items-center justify-center gap-1.5 h-7 w-[320px] max-w-full px-2.5 rounded-lg bg-black/5 hover:bg-black/10 transition-colors">
            <Search className="w-3.5 h-3.5 text-shell-fg-subtle" strokeWidth={1.75} />
            <span className="text-[13px] text-shell-fg-subtle">Global Search</span>
            <span className="absolute right-2.5 text-[12px] text-shell-fg-subtle/70">ctrl+K</span>
          </button>
        </div>
      )}

      <div className="flex items-center gap-1 ml-auto shrink-0">
        {detailHeaderInfo && (
          <>
            <span className="text-[13px] text-shell-fg-subtle">
              {detailHeaderInfo.index}
              <span className="text-shell-fg-subtle/60">/{detailHeaderInfo.total}</span>
            </span>
            <button
              onClick={() => onNavigateRecord?.('next')}
              disabled={detailHeaderInfo.index >= detailHeaderInfo.total}
              className="flex items-center justify-center w-7 h-7 rounded-lg text-shell-fg-subtle hover:bg-black/5 transition-colors disabled:opacity-30"
            >
              <ChevronDown className="w-4 h-4" strokeWidth={1.75} />
            </button>
            <button
              onClick={() => onNavigateRecord?.('prev')}
              disabled={detailHeaderInfo.index <= 1}
              className="flex items-center justify-center w-7 h-7 rounded-lg text-shell-fg-subtle hover:bg-black/5 transition-colors disabled:opacity-30"
            >
              <ChevronUp className="w-4 h-4" strokeWidth={1.75} />
            </button>
          </>
        )}
        {actions}
        <button
          title="Dictation"
          aria-label="Dictation"
          className="flex items-center justify-center w-8 h-7 rounded-lg text-primary hover:bg-black/5 transition-colors"
        >
          <DictationIcon />
        </button>
        <button className="flex items-center gap-1.5 h-7 px-2 rounded-lg text-primary hover:bg-black/5 transition-colors">
          <ScribeIcon />
          <span className="text-[13px] font-medium">Scribe</span>
        </button>
        <button
          type="button"
          data-tour="athelas-button"
          aria-pressed={aiOpen}
          onClick={onToggleAi}
          className={`flex items-center gap-1.5 h-7 px-2 rounded-lg text-primary transition-colors ${
            aiOpen ? 'bg-primary/10' : 'hover:bg-black/5'
          }`}
        >
          <AthelasAiIcon />
          <span className="text-[13px] font-medium">Athelas AI</span>
        </button>
      </div>
    </header>
  );
}
