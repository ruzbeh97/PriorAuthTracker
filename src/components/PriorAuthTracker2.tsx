import { useState, useCallback, useMemo, useRef, useEffect, useLayoutEffect, Fragment, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { ChartLine, ChevronDown, ChevronUp, Filter, SlidersHorizontal, Download, Plus, X, User, UserPlus, Circle, Pencil, Trash2, MessageSquare } from 'lucide-react';
import { mockAuthRecords } from '../data';
import { groupRecords, formatAuthDate, formatStateSince, parseAuthDateSortValue, stateSinceFor } from '../utils';
import type { GroupingKey, GroupOrderField, PatientGroup } from '../utils';
import FilterDropdown from './FilterDropdown';
import DisplayMenu, { DEFAULT_VISIBLE_COLUMNS } from './DisplayMenu';
import type { DisplayColumn, OrderField } from './DisplayMenu';
import { applyFilters, EMPTY_FILTERS, isFiltersEmpty } from './FilterPanel';
import type { Filters } from './FilterPanel';
import BulkActions from './BulkActions';
import AuthDetailPanel from './AuthDetailPanel';
import {
  agent7Home,
  agentsLookAhead,
  hasAgentCasePage,
  hasAgentDashboard,
  hasAgentToday,
  hasAgentsHome,
  hasAgentList,
  hasFullDay,
  hasQueueHome,
  hasReviewFixes,
  hasSettingsPage,
  isRedesign,
  usePrototypeVersion,
} from '../prototypeVersion';
import { OPEN_CREATE_AUTH_EVENT } from './CreateAuthDrawer';
import type { AuthRecord, AuthState, TimelineEntry } from '../types';
import { migrateAuthState } from '../types';
import { EXPIRING_WITHIN_DAYS, LOW_VISITS_REMAINING, isPreAuth, withDerivedStatus } from '../lifecycle';
import UtilizationBar from './UtilizationBar';
import { parseAssigneeNames } from '../tasks';
import { isAssigneeGroup } from '../assignees';
import { stateChipStyle, useAuthStateConfig } from '../authStates';
import { useAgent } from '../agent/agentStore';
import AgentSettingsPage from '../agent/AgentSettingsPage';
import { agentUpdateLanded, applyAgentUpdates } from '../agent/records';
import { bucketFor } from '../agent/scripts';
import AuthPackagePage from '../cart/AuthPackagePage';
import AgentCasePage, { type DecisionHandlers } from '../agent2/AgentCasePage';
import AgentDashboard, { AgentListLayoutSwitch, AgentViewSwitch, type AgentListLayout } from '../agent3/AgentDashboard';
import type { AgentId, DashboardView } from '../agent3/model';
import { attentionFor } from '../agent4/attention';
import { BriefCard } from '../agent4/Brief';
import { Standing, TodayStatusCell } from '../agent4/parts';
import { bookedVisits, onDay } from '../agent4/schedule';
import TodayPage from '../agent4/TodayPage';
import { INITIAL_TODAY, TODAY_HOME, markDone, type TodayView } from '../agent4/view';
import AgentsHome from '../agent5/AgentsHome';
import { groupOf } from '../agent5/model';
import { AGENT_LIST_TAB, INITIAL_AGENTS_VIEW, groupKey, type AgentsView } from '../agent5/view';
import AfdBoard from '../afd/Board';
import { CaseBrief, CaseStatus } from '../afd/CaseBrief';
import AfdConsole from '../afd/Console';
import AfdToday from '../afd/Today';
import { INITIAL_AFD_VIEW, markDone as markAfdDone, type AfdView } from '../afd/view';
import { workItems } from '../afd/work';
import { reviewedRecords } from '../afd42/demo';
import AfdReviewedPage from '../afd42/Page';
import { Owners } from '../afd42/parts';
import { queueOf } from '../afd42/queue';
import { busyDayRecords, isBusyRecord } from '../agent/busyDay';
import { initialPackage, type PackageState, type PackageUpdate, type PortalSubmission } from '../cart/packageState';
import { AgentStatusCell, AgentTrackerHeader } from '../agent/TrackerAgent';
import { oneAgentName } from '../agent/voice';
import Agent7Home from '../agent7/Agent7Home';
import { itemFor, rankOf, type Section } from '../agent7/model';
import { TrackerBar, TrackerCell, TrackerPanel } from '../agent7/TrackerHome';
import type { AgentCase, AgentStage, RecordUpdate } from '../agent/types';
import QueueHome from '../agent61/QueueHome';
import { INITIAL_QUEUE_VIEW, type QueueView } from '../agent61/model';
import { DASHBOARD_TAB, QUEUE_TAB } from '../agent61/view';

// Agent edits to note-driven authorizations are handed to the app shell once. The shell keeps
// those records, so replaying an edit after the tracker remounts would undo later changes.
const publishedAgentUpdates = new Set<string>();

type Scorecard = 'needs-auth' | 'auth-requested' | 'expiring-soon' | 'expired';

const SCORECARD_MATCH: Record<Scorecard, (record: AuthRecord) => boolean> = {
  'needs-auth': (record) => record.status === 'Needs Auth' && record.state !== 'Auth Requested',
  'auth-requested': (record) => record.state === 'Auth Requested',
  'expiring-soon': (record) => record.status === 'Expiring Soon',
  expired: (record) => record.status === 'Expired',
};

const AUTH_TIMELINE_KEY = 'prior-auth:auth-timelines';
const AUTH_TIMELINE_EVENT = 'prior-auth:auth-timelines';

function publishAuthTimelines(records: AuthRecord[]) {
  let byOrderId: Record<string, AuthRecord['timeline']> = {};
  let byAuthNumber: Record<string, AuthRecord['timeline']> = {};
  try {
    const parsed = window.localStorage.getItem(AUTH_TIMELINE_KEY);
    const snapshot = parsed ? JSON.parse(parsed) : null;
    if (snapshot && typeof snapshot === 'object') {
      byOrderId = snapshot.byOrderId ?? {};
      byAuthNumber = snapshot.byAuthNumber ?? {};
    }
  } catch {
    byOrderId = {};
    byAuthNumber = {};
  }
  for (const record of records) {
    const timeline = record.timeline ?? [];
    for (const cpt of record.orderCpts ?? []) {
      if (cpt.orderId) byOrderId[cpt.orderId] = timeline;
    }
    const number = record.authNumber?.trim();
    if (number) byAuthNumber[number] = timeline;
  }
  const snapshot = { byOrderId, byAuthNumber };
  try {
    window.localStorage.setItem(AUTH_TIMELINE_KEY, JSON.stringify(snapshot));
  } catch {
    // Storage can be unavailable in private browsing; the live event still updates an open note.
  }
  window.dispatchEvent(new CustomEvent(AUTH_TIMELINE_EVENT, { detail: snapshot }));
}

function StateChip({ state, since }: { state: string; since: string }) {
  const states = useAuthStateConfig();
  // States carry the color set in Preferences; anything unconfigured stays neutral.
  const style = stateChipStyle(states.find((entry) => entry.name === state)?.color);
  const when = formatStateSince(since);
  return (
    <span
      className={`inline-flex rounded-lg px-2 text-[12px] font-medium leading-[18px] whitespace-nowrap ${
        when ? 'flex-col justify-center py-0.5' : 'h-7 items-center'
      } ${style ? '' : 'bg-outline text-text-primary'}`}
      style={style}
      title={when ? `${state} since ${when}` : undefined}
    >
      {state}
      {when && <span className="text-[11px] font-normal leading-4 opacity-80">{when}</span>}
    </span>
  );
}

function approvedUnitTotal(record: AuthRecord) {
  return (record.approvedUnitEntries ?? []).reduce(
    (sum, entry) => sum + (parseInt(entry.units, 10) || 0),
    0,
  );
}

function OrderCptChips({ record }: { record: AuthRecord }) {
  // A custom order is identified by its template, not by a procedure code.
  if (record.customOrder) {
    const label = record.customOrder.templateName || record.customOrder.orderType || 'Custom order';
    return (
      <div className="flex max-w-[190px] flex-wrap gap-1">
        <span
          title={record.orderCpts?.[0]?.orderTitle || label}
          className="inline-flex h-6 items-center rounded-md bg-primary/10 px-2 text-xs font-medium text-primary"
        >
          {label}
        </span>
      </div>
    );
  }

  return (
    <div className="flex max-w-[190px] flex-wrap gap-1">
      {(record.orderCpts ?? []).map((entry) => (
        <span
          key={entry.orderId}
          title={entry.orderTitle}
          className="inline-flex h-6 items-center rounded-md bg-primary/10 px-2 text-xs font-medium text-primary"
        >
          {entry.code || 'No CPT'}
        </span>
      ))}
    </div>
  );
}

function StatusDot({ status }: { status: string }) {
  const color = status === 'Active' ? 'bg-[#479e4c]' : status === 'Expired' ? 'bg-[#ee4744]' : 'bg-[#f59e0b]';
  return (
    <div className="flex items-center gap-2">
      <div className={`w-[10px] h-[10px] rounded-full ${color}`} />
      <span className="text-sm font-medium text-text-primary whitespace-nowrap">{status}</span>
    </div>
  );
}

function trackingTypeLabel(record: AuthRecord) {
  return record.orderBased ? 'CPTs' : 'Visits';
}

function TrackingTypeChip({ record }: { record: AuthRecord }) {
  const cpt = record.orderBased;
  return (
    <span
      className={`inline-flex items-center rounded-md px-2 py-0.5 text-sm text-text-primary ${
        cpt ? 'bg-[#f3e6d4]' : 'bg-[#e6e9fb]'
      }`}
    >
      {cpt ? 'CPTs' : 'Visits'}
    </span>
  );
}

function sortValue(record: AuthRecord, field: OrderField) {
  switch (field) {
    case 'startDate':
      return parseAuthDateSortValue(record.startDate);
    case 'endDate':
      return parseAuthDateSortValue(record.endDate);
    case 'patient':
      return record.patient.name.toLowerCase();
    case 'authNumber':
      return record.authNumber.toLowerCase();
    case 'payer':
      return record.payer.name.toLowerCase();
    case 'state':
      return record.state.toLowerCase();
    case 'stateDate':
      return Date.parse(stateSinceFor(record)) || 0;
    case 'status':
      return record.status.toLowerCase();
    case 'type':
      return trackingTypeLabel(record).toLowerCase();
  }
}

function formatNoteTimestamp(iso: string): string {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return iso;
  const month = d.getMonth() + 1;
  const day = d.getDate();
  const h = d.getHours();
  const m = d.getMinutes();
  const ampm = h >= 12 ? 'pm' : 'am';
  const hour = h % 12 || 12;
  const min = m.toString().padStart(2, '0');
  return `${month}/${day} ${hour}:${min}${ampm}`;
}

const TEAM_MEMBERS = [
  { name: 'Ashton Roy', color: 'bg-[#d1e6fa]' },
  { name: 'Ashton Lee', color: 'bg-[#d1e6fa]' },
  { name: 'Bailey Moon', color: 'bg-[#e2daf1]' },
  { name: 'Brad Hope', color: 'bg-[#ffd099]' },
  { name: 'Leo Wood', color: 'bg-[#e2daf1]' },
  { name: 'Olivia Grace', color: 'bg-[#e2daf1]' },
  { name: 'Ethan Sky', color: 'bg-[#e2daf1]' },
  { name: 'Sophia Sun', color: 'bg-[#e2daf1]' },
  { name: 'Noah Rain', color: 'bg-[#e2daf1]' },
  { name: 'Isabella Star', color: 'bg-[#e2daf1]' },
  { name: 'Caleb Stone', color: 'bg-[#e2daf1]' },
  { name: 'Ava Brooks', color: 'bg-[#e2daf1]' },
  { name: 'Ryan Field', color: 'bg-[#e2daf1]' },
  { name: 'Hazel Cloud', color: 'bg-[#e2daf1]' },
  { name: 'Dylan River', color: 'bg-[#e2daf1]' },
  { name: 'Piper West', color: 'bg-[#e2daf1]' },
  { name: 'Gavin Lake', color: 'bg-[#e2daf1]' },
  { name: 'Violet Ash', color: 'bg-[#e2daf1]' },
  { name: 'James Harden', color: 'bg-[#ffd099]' },
  { name: 'Molly Harden', color: 'bg-[#d1e6fa]' },
  { name: 'James Franco', color: 'bg-[#e2daf1]' },
  { name: 'Natasha Smith', color: 'bg-[#ffd099]' },
  { name: 'Ronald Regin', color: 'bg-[#d1e6fa]' },
];

const TEAM_COLOR_MAP = Object.fromEntries(TEAM_MEMBERS.map((m) => [m.name, m.color]));
const FALLBACK_COLORS = ['bg-[#d1e6fa]', 'bg-[#e2daf1]', 'bg-[#ffd099]', 'bg-[#d1fae5]'];

function AvatarGroup({ assignedTo }: { assignedTo: string }) {
  const people = assignedTo ? assignedTo.split(', ').filter(Boolean) : [];

  if (people.length === 0) {
    return (
      <div className="flex items-center justify-center">
        <div className="w-[26px] h-[26px] rounded-full border-2 border-dashed border-black/20 flex items-center justify-center text-text-secondary">
          <UserPlus className="w-3.5 h-3.5" strokeWidth={1.5} />
        </div>
      </div>
    );
  }

  return (
    <div className="flex items-center justify-center -space-x-2">
      {people.map((name, i) => {
        const initial = name.charAt(0).toUpperCase();
        const color = TEAM_COLOR_MAP[name] || (isAssigneeGroup(name) ? 'bg-[#d1fae5]' : FALLBACK_COLORS[i % FALLBACK_COLORS.length]);
        return (
          <div
            key={name}
            className={`w-[26px] h-[26px] rounded-full border-2 border-white flex items-center justify-center ${color}`}
          >
            <span className="text-sm font-medium text-[#0f0f0f]">{initial}</span>
          </div>
        );
      })}
    </div>
  );
}

function AssignmentMessageModal({
  assigneeNames,
  patientName,
  onSubmit,
  onClose,
}: {
  assigneeNames: string[];
  patientName: string;
  onSubmit: (message: string) => void;
  onClose: () => void;
}) {
  const [message, setMessage] = useState('');
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    textareaRef.current?.focus();
  }, []);

  useEffect(() => {
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', handleKey);
    return () => document.removeEventListener('keydown', handleKey);
  }, [onClose]);

  const submit = () => {
    const trimmed = message.trim();
    if (!trimmed) return;
    onSubmit(trimmed);
  };

  const assigneeLabel = assigneeNames.join(', ');

  return createPortal(
    <div
      className="fixed inset-0 z-[10000] flex items-center justify-center bg-black/40"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="flex w-full max-w-[480px] flex-col overflow-hidden rounded-xl bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-outline px-5 py-4">
          <div className="flex items-center gap-2.5">
            <MessageSquare className="h-5 w-5 text-primary" strokeWidth={1.5} />
            <div>
              <h2 className="text-base font-medium text-text-primary">New task</h2>
              <p className="text-xs text-text-secondary">
                Assigning {assigneeLabel}
                {patientName ? ` · ${patientName}` : ''}
              </p>
            </div>
          </div>
          <button type="button" onClick={onClose} className="rounded-full p-1.5 hover:bg-surface-variant">
            <X className="h-5 w-5 text-text-secondary" strokeWidth={1.5} />
          </button>
        </div>
        <div className="flex flex-col gap-3 px-5 py-4">
          <label className="text-sm text-text-secondary">Message</label>
          <textarea
            ref={textareaRef}
            value={message}
            onChange={(event) => setMessage(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
                event.preventDefault();
                submit();
              }
            }}
            placeholder="Write the task name that will appear in Tasks..."
            rows={4}
            className="min-h-[96px] w-full resize-none rounded-md bg-[#f3f4f6] px-3 py-2 text-sm leading-[22px] text-text-primary outline-none placeholder:text-text-secondary"
          />
        </div>
        <div className="flex justify-end gap-2 border-t border-outline px-5 py-3">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg px-3 py-1.5 text-sm text-text-secondary hover:bg-surface-variant"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={!message.trim()}
            onClick={submit}
            className="rounded-lg bg-primary px-3 py-1.5 text-sm font-medium text-white disabled:opacity-40"
          >
            Create task
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

function AssigneeDropdown({
  assignedTo,
  onAssign,
  onClose,
  triggerRef,
  onSelectionChange,
}: {
  assignedTo: string;
  onAssign: (names: string[]) => void;
  onClose: () => void;
  triggerRef: React.RefObject<HTMLButtonElement | null>;
  onSelectionChange: (selected: Set<string>) => void;
}) {
  const [search, setSearch] = useState('');
  const assigned = useMemo(() => new Set(assignedTo ? assignedTo.split(', ') : []), [assignedTo]);
  const [selected, setSelected] = useState<Set<string>>(new Set(assigned));
  const ref = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [pos, setPos] = useState({ top: 0, left: 0 });

  useLayoutEffect(() => {
    if (triggerRef.current) {
      const rect = triggerRef.current.getBoundingClientRect();
      const dropdownWidth = 240;
      let left = rect.right - dropdownWidth;
      if (left < 8) left = 8;
      const spaceBelow = window.innerHeight - rect.bottom;
      const top = spaceBelow < 420 ? Math.max(8, rect.top - 420) : rect.bottom + 4;
      setPos({ top, left });
    }
  }, [triggerRef]);

  useEffect(() => { inputRef.current?.focus(); }, []);

  useEffect(() => {
    const handle = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        onAssign([...selected]);
        onClose();
      }
    };
    document.addEventListener('mousedown', handle);
    return () => document.removeEventListener('mousedown', handle);
  }, [selected, onAssign, onClose]);

  const extraMembers = useMemo(() => {
    const teamNames = new Set(TEAM_MEMBERS.map((m) => m.name));
    return [...assigned]
      .filter((name) => !teamNames.has(name))
      .map((name, i) => ({ name, color: FALLBACK_COLORS[i % FALLBACK_COLORS.length] }));
  }, [assigned]);

  const allMembers = useMemo(() => [...extraMembers, ...TEAM_MEMBERS], [extraMembers]);

  const filtered = allMembers.filter((m) =>
    m.name.toLowerCase().includes(search.toLowerCase())
  );

  const toggle = (name: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      onSelectionChange(next);
      return next;
    });
  };

  return createPortal(
    <div
      ref={ref}
      style={{ position: 'fixed', top: pos.top, left: pos.left, zIndex: 9999 }}
      className="bg-white border border-black/10 rounded-lg shadow-[0px_4px_12px_rgba(0,0,0,0.08)] w-[240px] overflow-hidden"
      onClick={(event) => event.stopPropagation()}
      onMouseDown={(event) => event.stopPropagation()}
    >
      <div className="flex items-start pb-1.5 pl-[18px] pr-2.5 pt-2.5 border-b border-black/10">
        <input
          ref={inputRef}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Assign to..."
          className="flex-1 text-sm text-text-primary placeholder:text-text-tertiary leading-9 h-9 focus:outline-none bg-transparent"
        />
      </div>
      <div className="flex flex-col gap-1 px-2 pt-2.5 pb-2 max-h-[360px] overflow-y-auto">
        {filtered.map((member) => {
          const isSelected = selected.has(member.name);
          const initial = member.name.charAt(0);
          return (
            <button
              key={member.name}
              onClick={() => toggle(member.name)}
              className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg w-full hover:bg-surface-variant transition-colors"
            >
              <div className={`w-7 h-7 rounded-full flex items-center justify-center shrink-0 ${member.color}`}>
                <span className="text-sm font-medium text-[#0f0f0f]">{initial}</span>
              </div>
              <span className="flex-1 text-sm text-text-secondary truncate text-left">{member.name}</span>
              {isSelected ? (
                <div className="w-[18px] h-[18px] rounded-sm bg-primary flex items-center justify-center shrink-0">
                  <svg width="12" height="10" viewBox="0 0 12 10" fill="none">
                    <path d="M1 5L4.5 8.5L11 1.5" stroke="white" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </div>
              ) : (
                <div className="w-[18px] h-[18px] rounded-sm border-2 border-black/40 bg-white shrink-0" />
              )}
            </button>
          );
        })}
      </div>
    </div>,
    document.body
  );
}

function AssigneeCell({
  record,
  isOpen,
  onToggle,
  onAssign,
  onClose,
  avatar,
}: {
  record: AuthRecord;
  isOpen: boolean;
  onToggle: () => void;
  onAssign: (names: string[]) => void;
  onClose: () => void;
  /** Draws the people assigned in place of the tracker's own avatars, for a page with its own. */
  avatar?: (assignedTo: string) => ReactNode;
}) {
  const btnRef = useRef<HTMLButtonElement>(null);
  const initial = useMemo(() => new Set(record.assignedTo ? record.assignedTo.split(', ') : []), [record.assignedTo]);
  const [liveSelected, setLiveSelected] = useState<Set<string>>(initial);

  useEffect(() => {
    setLiveSelected(new Set(record.assignedTo ? record.assignedTo.split(', ') : []));
  }, [record.assignedTo]);

  const displayName = [...liveSelected].join(', ');

  return (
    <div className="relative flex justify-center">
      <button
        ref={btnRef}
        type="button"
        onClick={(event) => {
          event.stopPropagation();
          onToggle();
        }}
        aria-label={avatar ? `Change who ${record.patient.name}’s authorization is assigned to` : undefined}
        className={avatar ? 'cursor-pointer rounded-full' : 'cursor-pointer'}
      >
        {avatar ? avatar(isOpen ? displayName : record.assignedTo) : <AvatarGroup assignedTo={isOpen ? displayName : record.assignedTo} />}
      </button>
      {isOpen && (
        <AssigneeDropdown
          assignedTo={record.assignedTo}
          onAssign={onAssign}
          onClose={onClose}
          triggerRef={btnRef}
          onSelectionChange={setLiveSelected}
        />
      )}
    </div>
  );
}

const FILTER_CATEGORY_LABELS: Record<keyof Filters, string> = {
  status: 'Status',
  state: 'State',
  payer: 'Payer',
  provider: 'Provider',
  facility: 'Facility',
  assignedTo: 'Assignee',
  tags: 'Tags',
};

function FilterCategoryIcon({ category }: { category: keyof Filters }) {
  switch (category) {
    case 'assignedTo':
      return <User className="w-3.5 h-3.5" />;
    case 'status':
      return <Circle className="w-3.5 h-3.5" />;
    default:
      return <Filter className="w-3.5 h-3.5" />;
  }
}

function SurfacedFilterPill({
  category,
  value,
  onRemove,
}: {
  category: keyof Filters;
  value: string;
  onRemove: () => void;
}) {
  return (
    <div className="flex items-center h-7 border border-outline rounded-full bg-white overflow-hidden">
      <div className="flex items-center gap-1.5 pl-2.5 pr-3 py-1.5">
        <FilterCategoryIcon category={category} />
        <span className="text-xs font-bold text-text-primary tracking-[0.1px]">
          {FILTER_CATEGORY_LABELS[category]}
        </span>
      </div>
      <div className="w-px h-full bg-[#d9d9d9]" />
      <div className="flex items-center gap-1 pl-2.5 pr-1.5 py-1.5">
        <span className="text-xs font-medium text-text-primary tracking-[0.1px]">is</span>
        <ChevronDown className="w-4 h-4 text-text-secondary" />
      </div>
      <div className="w-px h-full bg-[#d9d9d9]" />
      <div className="flex items-center gap-1 pl-2.5 pr-1.5 py-1.5">
        <span className="text-xs font-medium text-text-primary tracking-[0.1px]">{value}</span>
        <ChevronDown className="w-4 h-4 text-text-secondary" />
      </div>
      <div className="w-px h-full bg-[#d9d9d9]" />
      <button
        onClick={onRemove}
        className="flex items-center justify-center px-1 h-full hover:bg-surface-variant transition-colors"
      >
        <X className="w-[18px] h-[18px] text-text-secondary" />
      </button>
    </div>
  );
}

const TABLE_COLUMNS_FULL = [
  { key: 'patient', label: 'Patient', width: 'w-[145px]', always: true },
  { key: 'authNumber', label: 'Auth #', width: 'w-[160px]', always: true },
  { key: 'payer', label: 'Payer', width: 'w-[105px]' },
  { key: 'start', label: 'Start', width: 'w-[93px]' },
  { key: 'end', label: 'End', width: 'w-[93px]' },
  { key: 'utilization', label: 'Utilization/Orders', width: 'w-[210px]' },
  { key: 'state', label: 'State', width: 'w-[107px]' },
  { key: 'status', label: 'Status', width: 'w-[92px]' },
  { key: 'type', label: 'Type', width: 'w-[140px]' },
  { key: 'facility', label: 'Facility', width: 'w-[160px]' },
  { key: 'provider', label: 'Provider', width: 'w-[132px]' },
  { key: 'tags', label: 'Tags', width: 'w-[167px]' },
  { key: 'notes', label: 'Notes', width: 'flex-1 min-w-[120px]', always: true },
] as const;

function groupLabel(groupKey: string, grouping: GroupingKey) {
  // Patient keys carry the DOB so same-name patients stay separate.
  return grouping === 'patient' ? groupKey.split('|')[0] : groupKey;
}

interface SavedView {
  id: string;
  name: string;
  filters: Filters;
}

interface PriorAuthTracker2Props {
  orderAuthRecords?: AuthRecord[];
  onAuthorizationAssigned?: (
    record: AuthRecord,
    previousAssignedTo: string,
    nextAssignedTo: string,
    taskName?: string,
  ) => void;
  onOrderAuthRecordUpdate?: (record: AuthRecord) => void;
  onSelectedRecordChange?: (record: AuthRecord | null, index: number, total: number) => void;
  registerNavigate?: (fn: (dir: 'prev' | 'next') => void) => void;
  registerClearSelection?: (fn: () => void) => void;
}

export default function PriorAuthTracker2({
  orderAuthRecords = [],
  onAuthorizationAssigned,
  onOrderAuthRecordUpdate,
  onSelectedRecordChange,
  registerNavigate,
  registerClearSelection,
}: PriorAuthTracker2Props) {
  const version = usePrototypeVersion().version;
  const isP00 = version === 'P00';
  const [storedRecords, setRecords] = useState<AuthRecord[]>(mockAuthRecords);
  const records = useMemo(() => storedRecords.map(withDerivedStatus), [storedRecords]);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [collapsedGroups, setCollapsedGroups] = useState<Set<string>>(new Set());
  const [activeTab, setActiveTab] = useState<'pre-certs' | 'referrals'>('pre-certs');
  const [filterOpen, setFilterOpen] = useState(false);
  const [filters, setFilters] = useState<Filters>(EMPTY_FILTERS);
  const [savedViews, setSavedViews] = useState<SavedView[]>([]);
  const [activeViewId, setActiveViewId] = useState<string | null>(null);
  const [saveViewMode, setSaveViewMode] = useState(false);
  const [viewName, setViewName] = useState('');
  const [contextMenuViewId, setContextMenuViewId] = useState<string | null>(null);
  const [renamingViewId, setRenamingViewId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [editingViewId, setEditingViewId] = useState<string | null>(null);
  const [activeScorecard, setActiveScorecard] = useState<Scorecard | null>(null);
  const [assigneeDropdownId, setAssigneeDropdownId] = useState<string | null>(null);
  const [selectedRecordId, setSelectedRecordId] = useState<string | null>(null);
  const [tableCollapsed, setTableCollapsed] = useState(false);
  // Agent 3 opens on the agents dashboard. The table is the other half of the same page.
  const [dashboardView, setDashboardView] = useState<DashboardView>({ kind: 'home' });
  // The redesigned versions have pages of their own, so the original pages below are for the original versions only.
  const redesign = isRedesign(version);
  // Agent 4.2 is Agent 4.1 with the design review's fixes. Its three tabs are one page, so it never shows the table below.
  const fixes = hasReviewFixes(version);
  const [afdView, setAfdView] = useState<AfdView>(INITIAL_AFD_VIEW);
  // In the redesigned Agent 4 and Agent 5 a request is read and acted on where it is listed. In Agent 3 it has its own page.
  const afdInPlace = redesign && !hasAgentDashboard(version);
  // Agent 4 opens on Today instead. What is open there outlives a trip to a request's page or the table.
  const today = hasAgentToday(version) && !redesign;
  const [todayView, setTodayView] = useState<TodayView>(INITIAL_TODAY);
  // Agent 5 opens on the agents list, where a request is read and acted on in place.
  const agentsHome = hasAgentsHome(version) && !redesign;
  const [agentsView, setAgentsView] = useState<AgentsView>(INITIAL_AGENTS_VIEW);
  // Agent 6 has Agent 5's agents list as a tab beside Agent 3's dashboard. The tour walks the dashboard, so it
  // shows the dashboard while it runs.
  const [listTab, setListTab] = useState(false);
  // The tab can show an agent as the dashboard's page for it instead of as a card in the list.
  const [listLayout, setListLayout] = useState<AgentListLayout>('list');
  // The Agent 7 versions have one agent and a home of their own. 7.4 has no home: the table is where its agent lives.
  const a7 = agent7Home(version);
  const a7Tracker = a7 === 'tracker';
  const [a7Open, setA7Open] = useState<string | null>(null);
  // Agent 6.1's home is one queue: which step it lists, and the request open beside it.
  const queueHome = hasQueueHome(version);
  const [queueView, setQueueView] = useState<QueueView>(INITIAL_QUEUE_VIEW);
  // There a request opens beside the table, or in place on the home. Its own page is one more step.
  const [a7Page, setA7Page] = useState(false);
  // 7.4's table starts on what needs the authorizer, until they choose otherwise.
  const [a7Picked, setA7Picked] = useState<Section | null | undefined>(undefined);
  const a7Filter = a7Picked === undefined ? (a7Tracker ? 'needs' : null) : a7Picked;
  const [displayOpen, setDisplayOpen] = useState(false);
  const [orderBy, setOrderBy] = useState<OrderField>('startDate');
  const [orderDir, setOrderDir] = useState<'asc' | 'desc'>('desc');
  const [grouping, setGrouping] = useState<GroupingKey>('none');
  const [groupOrder, setGroupOrder] = useState<GroupOrderField>('default');
  const [groupDir, setGroupDir] = useState<'asc' | 'desc'>('asc');
  const [includeArchived, setIncludeArchived] = useState(false);
  const [visibleColumns, setVisibleColumns] = useState<Set<DisplayColumn>>(() => new Set(DEFAULT_VISIBLE_COLUMNS));
  const [assignmentPrompt, setAssignmentPrompt] = useState<{
    record: AuthRecord;
    previousAssignedTo: string;
    nextAssignedTo: string;
    addedNames: string[];
  } | null>(null);

  useEffect(() => {
    // Only rows synced from a note carry orderSource; seeded CPT rows must survive.
    setRecords((current) => [
      ...orderAuthRecords.map((record) => ({ ...record, state: migrateAuthState(record.state) })),
      ...current.filter((record) => !record.orderSource).map((record) => ({ ...record, state: migrateAuthState(record.state) })),
    ]);
    setSelectedRecordId((current) =>
      current?.startsWith('order-auth-') &&
      !orderAuthRecords.some((record) => record.id === current)
        ? null
        : current,
    );
  }, [orderAuthRecords]);

  useEffect(() => {
    publishAuthTimelines(records);
  }, [records]);

  const agent = useAgent();
  const agentOn = agent.on;
  const agentActions = agent.actions;
  const agentLog = agent.state.recordLog;
  const agentCases = agent.state.cases;
  const agentLevel = agent.level;
  const agentSetup = agent.state.setup;
  // Agent 4 has no queue cards above its table to filter with, so a filter left on in another version is ignored there.
  const agentFilter = agentOn && !today && !redesign && !a7 ? agent.state.filter : null;
  const agentFocus = agent.state.focus;
  const agentList = hasAgentList(version) && listTab && !agent.state.tutorial.active;
  const agentListRows = agentList && listLayout === 'list';
  const agentPage = (id: AgentId): DashboardView => ({ kind: 'agent', agent: id, stages: null, selected: null, tab: 'requests' });
  const openListAgent = (id: AgentId, stages?: AgentStage[] | null) => {
    setListTab(true);
    // A step of the pipeline opens the list with just the groups that hold its requests.
    const groups = (stages ?? []).map((stage) => groupKey(id, groupOf(stage, true)));
    setAgentsView((before) => ({
      ...before,
      openAgent: id,
      openRow: null,
      openGroups: [
        ...new Set([...(stages ? before.openGroups.filter((key) => !key.startsWith(`${id}:`)) : before.openGroups), ...groups]),
      ],
    }));
    if (stages) setListLayout('list');
    setDashboardView(listLayout === 'page' && !stages ? agentPage(id) : { kind: 'home' });
  };
  const openListRow = (recordId: string) => {
    setListTab(true);
    setListLayout('list');
    setAgentsView((before) => ({ ...before, openRow: recordId }));
    setDashboardView({ kind: 'home' });
  };
  const changeListLayout = (next: AgentListLayout) => {
    setListLayout(next);
    if (next === 'page') {
      setDashboardView(agentPage(agentsView.openAgent ?? 'drafting'));
    } else {
      if (dashboardView.kind === 'agent') {
        const id = dashboardView.agent;
        setAgentsView((before) => ({ ...before, openAgent: id, openRow: null }));
      }
      setDashboardView({ kind: 'home' });
    }
  };
  const listLayoutSwitch = <AgentListLayoutSwitch layout={listLayout} onChange={changeListLayout} />;

  // Agent 4.2's busy day puts its extra records on the tracker while it is on, and takes them off after.
  // The agents already hold a request for each, so they arrive ready to be worked.
  // Agent 6's full day is the busy day with ten more, and it is always on there.
  const busyDay = (fixes || hasFullDay(version)) && agent.state.busyDay;
  const busyFull = busyDay && agent.state.busyFull;
  const busyKey = busyFull ? 'full' : busyDay ? 'busy' : 'off';
  const [seenBusyDay, setSeenBusyDay] = useState<'full' | 'busy' | 'off'>('off');
  if (busyKey !== seenBusyDay) {
    setSeenBusyDay(busyKey);
    setRecords((current) => {
      // Records already on the tracker keep whatever has happened to them. Only what is missing is added.
      const wanted = busyDay ? busyDayRecords(busyFull) : [];
      const wantedIds = new Set(wanted.map((record) => record.id));
      const there = new Set(current.map((record) => record.id));
      return [
        ...current.filter((record) => !isBusyRecord(record.id) || wantedIds.has(record.id)),
        ...wanted.filter((record) => !there.has(record.id)),
      ];
    });
    if (!busyDay) {
      // Whatever was open from the busy day closes with it.
      if (isBusyRecord(selectedRecordId ?? undefined)) setSelectedRecordId(null);
      if (isBusyRecord(afdView.open ?? undefined)) setAfdView((before) => ({ ...before, open: null, spot: null }));
    }
  }

  // Agent 4.2 reads the records with its demo corrections, and with Denied as a state. The tracker's
  // own copy stays as it is, which is what every other version reads.
  const shownRecords = useMemo(() => (fixes ? reviewedRecords(records, agentCases) : records), [fixes, records, agentCases]);

  // Every record in the tracker needs authorization, so the agent takes each one on.
  useEffect(() => {
    if (agentOn) agentActions.ensureCases(records);
  }, [agentOn, agentActions, records]);

  // Agent 4's agents read the schedule as well, so they know which visits an approval has to cover.
  // So do the agents of every redesigned version. The others do not, and forget what they saw if the
  // version changes mid-session.
  const lookAhead = agentsLookAhead(version);
  useEffect(() => {
    if (!agentOn) return;
    agentActions.observeVisits(
      Object.fromEntries(
        records.map((record) => {
          const [next] = lookAhead ? bookedVisits(record) : [];
          return [record.id, next ? onDay(next) : null];
        }),
      ),
    );
  }, [agentOn, lookAhead, agentActions, records]);

  // The agent writes to records the way a person would: fields, a note, and an activity entry.
  const appliedAgentUpdates = useRef(new Set<string>());
  const agentUpdatesToPublish = useRef<RecordUpdate[]>([]);
  useEffect(() => {
    if (!agentOn) return;
    const pending = agentLog.filter(
      (update) =>
        !appliedAgentUpdates.current.has(update.id) &&
        !publishedAgentUpdates.has(update.id) &&
        records.some((record) => record.id === update.recordId),
    );
    if (pending.length === 0) return;
    for (const update of pending) {
      appliedAgentUpdates.current.add(update.id);
      if (records.find((record) => record.id === update.recordId)?.orderSource) {
        agentUpdatesToPublish.current.push(update);
      }
    }
    setRecords((current) => applyAgentUpdates(current, pending, oneAgentName(version)));
  }, [agentOn, agentLog, records, version]);

  // Note-driven authorizations also live in the app shell, which syncs them back to the chart.
  useEffect(() => {
    if (agentUpdatesToPublish.current.length === 0) return;
    const waiting: RecordUpdate[] = [];
    for (const update of agentUpdatesToPublish.current) {
      const record = records.find((entry) => entry.id === update.recordId);
      if (!record) continue;
      if (!agentUpdateLanded(record, update)) {
        waiting.push(update);
        continue;
      }
      publishedAgentUpdates.add(update.id);
      onOrderAuthRecordUpdate?.(record);
    }
    agentUpdatesToPublish.current = waiting;
  }, [records, onOrderAuthRecordUpdate]);

  // "Open authorization" from an email, fax, text, or toast lands here.
  const [seenAgentFocus, setSeenAgentFocus] = useState<typeof agentFocus>(null);
  if (agentFocus !== seenAgentFocus) {
    setSeenAgentFocus(agentFocus);
    if (agentFocus) {
      const { recordId } = agentFocus;
      if (afdInPlace && agentCases[recordId]) {
        // A request opens where it is listed, with what it needs spelled out. It stays on screen while it
        // is open even when it is someone else's.
        if (selectedRecordId !== recordId) {
          setSelectedRecordId(null);
          setDashboardView({ kind: 'home' });
        }
        setAfdView((before) => ({
          ...before,
          open: recordId,
          // Agent 4.2's Measures tab lists no requests, so one that is asked for opens beside Today's list.
          tab: fixes && before.tab === 'measures' ? 'today' : before.tab,
          spot: fixes ? null : before.spot,
        }));
      } else if (today && agentCases[recordId]) {
        // In Agent 4 a request opens in Today, where what it needs is spelled out. A request whose
        // own page is already on screen stays where it is.
        if (selectedRecordId !== recordId) {
          setSelectedRecordId(null);
          setDashboardView({ kind: 'home' });
        }
        setTodayView((before) => ({ ...before, selected: recordId }));
      } else if ((agentsHome || (agentListRows && dashboardView.kind !== 'table')) && agentCases[recordId]) {
        // In Agent 5, and on Agent 6's agents list, a request opens in place in its agent's table, for the same reason.
        if (selectedRecordId !== recordId) {
          setSelectedRecordId(null);
          setDashboardView({ kind: 'home' });
        }
        setAgentsView((before) => ({ ...before, openRow: recordId }));
      } else if (queueHome && dashboardView.kind !== 'table' && agentCases[recordId]) {
        // In Agent 6.1 a request opens beside the queue, where it is worked. One whose page is open stays there.
        if (selectedRecordId !== recordId) setSelectedRecordId(null);
        setQueueView((before) => ({ ...before, screen: 'queue', open: recordId, reveal: undefined }));
      } else if (a7 && !a7Tracker && dashboardView.kind !== 'table' && agentCases[recordId]) {
        // On an Agent 7 home a request opens in place too.
        if (selectedRecordId !== recordId) setSelectedRecordId(null);
        setA7Open(recordId);
      } else {
        setSelectedRecordId(recordId);
      }
    }
  }
  useEffect(() => {
    if (agentFocus) agentActions.consumeFocus();
  }, [agentFocus, agentActions]);

  // The tutorial follows along with whichever request is on screen: on its own page, open in Today,
  // or open in place on the agents list.
  const todayOnScreen = today && dashboardView.kind !== 'table';
  const agentsOnScreen = (agentsHome || agentListRows) && dashboardView.kind !== 'table';
  // Agent 4.2 has its own All Authorizations tab, so the table view left open in another version does not apply to it.
  const afdOnScreen = redesign && (fixes || dashboardView.kind !== 'table');
  const queueOnScreen = queueHome && dashboardView.kind !== 'table';
  const openRecordId =
    selectedRecordId ??
    (todayOnScreen
      ? todayView.selected
      : agentsOnScreen
        ? agentsView.openRow
        : afdOnScreen && afdInPlace
          ? afdView.open
          : a7 && !a7Tracker && dashboardView.kind !== 'table'
            ? a7Open
            : queueOnScreen && queueView.screen === 'queue'
              ? queueView.open
              : null);
  useEffect(() => {
    agentActions.setOpenRecord(openRecordId);
    return () => agentActions.setOpenRecord(null);
  }, [agentActions, openRecordId]);

  const contextMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handle = (e: MouseEvent) => {
      if (contextMenuRef.current && !contextMenuRef.current.contains(e.target as Node)) {
        setContextMenuViewId(null);
      }
    };
    if (contextMenuViewId) document.addEventListener('mousedown', handle);
    return () => document.removeEventListener('mousedown', handle);
  }, [contextMenuViewId]);

  const baseFilteredRecords = useMemo(() => {
    const filtered = applyFilters(records, filters);
    return includeArchived ? filtered : filtered.filter((record) => record.state !== 'Archived');
  }, [records, filters, includeArchived]);

  // The dashboard counts every authorization on the tracker, whatever the table is filtered to.
  const dashboardRecords = useMemo(() => shownRecords.filter((record) => record.state !== 'Archived'), [shownRecords]);

  const needsAuth = baseFilteredRecords.filter(SCORECARD_MATCH['needs-auth']).length;
  const authRequested = baseFilteredRecords.filter(SCORECARD_MATCH['auth-requested']).length;
  const expiringSoon = baseFilteredRecords.filter(SCORECARD_MATCH['expiring-soon']).length;
  const expired = baseFilteredRecords.filter(SCORECARD_MATCH.expired).length;

  const filteredRecords = useMemo(() => {
    if (agentOn && a7) {
      if (!a7Filter) return baseFilteredRecords;
      return baseFilteredRecords.filter((r) => {
        if (r.id === selectedRecordId) return true;
        const agentCase = agentCases[r.id];
        return !!agentCase && itemFor(r, agentCase, agentLevel, agentSetup).section === a7Filter;
      });
    }
    if (agentOn) {
      // With the agent on, the scorecards group by who has the next move.
      if (!agentFilter) return baseFilteredRecords;
      return baseFilteredRecords.filter((r) => {
        // Acting on a request moves it to another pile. It stays listed while it is open,
        // so the authorizer does not lose their place.
        if (r.id === selectedRecordId) return true;
        const agentCase = agentCases[r.id];
        return !!agentCase && bucketFor(agentCase.stage) === agentFilter;
      });
    }
    if (!activeScorecard) return baseFilteredRecords;
    return baseFilteredRecords.filter(SCORECARD_MATCH[activeScorecard]);
  }, [baseFilteredRecords, activeScorecard, agentOn, agentFilter, agentCases, selectedRecordId, a7, a7Filter, agentLevel, agentSetup]);

  // 7.4's table is the agent's home, so it lists what is most pressing first, as the other homes do.
  // The open request keeps the place it was opened from, so deciding it doesn't move it out from under the reader.
  const a7Ranks = useMemo(() => {
    const ranks = new Map<string, number>();
    if (!agentOn || !a7Tracker) return ranks;
    for (const record of filteredRecords) {
      const agentCase = agentCases[record.id];
      if (agentCase) ranks.set(record.id, rankOf(itemFor(record, agentCase, agentLevel, agentSetup)));
    }
    return ranks;
  }, [agentOn, a7Tracker, filteredRecords, agentCases, agentLevel, agentSetup]);
  const [a7Pin, setA7Pin] = useState<{ id: string; rank: number } | null>(null);
  const [a7PinFor, setA7PinFor] = useState<string | null>(null);
  if (a7PinFor !== selectedRecordId) {
    const rank = selectedRecordId ? a7Ranks.get(selectedRecordId) : undefined;
    setA7PinFor(selectedRecordId);
    setA7Pin(selectedRecordId && rank !== undefined ? { id: selectedRecordId, rank } : null);
  }

  const displayedRecords = useMemo(() => {
    const next = [...filteredRecords];
    const rank = (record: AuthRecord) => (a7Pin?.id === record.id ? a7Pin.rank : (a7Ranks.get(record.id) ?? Number.MAX_SAFE_INTEGER));
    next.sort((a, b) => {
      if (a7Ranks.size > 0 && rank(a) !== rank(b)) return rank(a) - rank(b);
      const left = sortValue(a, orderBy);
      const right = sortValue(b, orderBy);
      const compared =
        typeof left === 'number' && typeof right === 'number'
          ? left - right
          : String(left).localeCompare(String(right));
      return orderDir === 'asc' ? compared : -compared;
    });
    return next;
  }, [filteredRecords, orderBy, orderDir, a7Ranks, a7Pin]);

  const groups = useMemo(
    () => groupRecords(displayedRecords, grouping, groupOrder, groupDir, orderBy === 'stateDate'),
    [displayedRecords, grouping, groupOrder, groupDir, orderBy],
  );
  const flatRecordIds = useMemo(() => {
    const ids: string[] = [];
    groups.forEach((g) => {
      ids.push(g.primary.id);
      g.children.forEach((c) => ids.push(c.id));
    });
    return ids;
  }, [groups]);
  const selectedRecord = useMemo(() => selectedRecordId ? records.find((r) => r.id === selectedRecordId) ?? null : null, [selectedRecordId, records]);

  const selectedRecordIndex = selectedRecordId ? flatRecordIds.indexOf(selectedRecordId) : -1;

  useEffect(() => {
    onSelectedRecordChange?.(selectedRecord, selectedRecordIndex + 1, flatRecordIds.length);
  }, [selectedRecord, selectedRecordIndex, flatRecordIds.length, onSelectedRecordChange]);

  useEffect(() => {
    if (!selectedRecord) return;
    const group = groups.find(
      (g) => g.primary.id === selectedRecord.id || g.children.some((c) => c.id === selectedRecord.id),
    );
    if (!group) return;
    setCollapsedGroups((prev) => {
      if (!prev.has(group.patientKey)) return prev;
      const next = new Set(prev);
      next.delete(group.patientKey);
      return next;
    });
  }, [selectedRecord, groups]);

  const navigateRecord = useCallback((direction: 'prev' | 'next') => {
    if (selectedRecordIndex < 0) return;
    const newIndex = direction === 'prev' ? selectedRecordIndex - 1 : selectedRecordIndex + 1;
    if (newIndex >= 0 && newIndex < flatRecordIds.length) {
      setSelectedRecordId(flatRecordIds[newIndex]);
    }
  }, [selectedRecordIndex, flatRecordIds]);

  useEffect(() => {
    registerNavigate?.(navigateRecord);
  }, [registerNavigate, navigateRecord]);

  useEffect(() => {
    registerClearSelection?.(() => { setSelectedRecordId(null); setTableCollapsed(false); });
  }, [registerClearSelection]);

  const handleToggleSelect = useCallback((id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const handleToggleSelectAll = useCallback(() => {
    setSelectedIds((prev) => {
      if (prev.size === filteredRecords.length) return new Set();
      return new Set(filteredRecords.map((r) => r.id));
    });
  }, [filteredRecords]);

  /** Selects or clears a set of rows together, for a table that lists only some of the records. */
  const handleSelectMany = useCallback((ids: string[], selected: boolean) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      for (const id of ids) {
        if (selected) next.add(id);
        else next.delete(id);
      }
      return next;
    });
  }, []);

  const handleToggleExpand = useCallback((groupKey: string) => {
    setCollapsedGroups((prev) => {
      const next = new Set(prev);
      if (next.has(groupKey)) next.delete(groupKey);
      else next.add(groupKey);
      return next;
    });
  }, []);

  const handleAssignRecord = useCallback((recordId: string, names: string[]) => {
    const nextAssignedTo = names.join(', ');
    const record = records.find((entry) => entry.id === recordId);
    if (record) {
      const addedNames = parseAssigneeNames(nextAssignedTo).filter(
        (name) => !parseAssigneeNames(record.assignedTo).includes(name),
      );
      if (addedNames.length > 0) {
        setAssignmentPrompt({
          record,
          previousAssignedTo: record.assignedTo,
          nextAssignedTo,
          addedNames,
        });
      }
    }
    setRecords((prev) => prev.map((r) => (r.id === recordId ? { ...r, assignedTo: nextAssignedTo } : r)));
  }, [records]);

  const handleAssignmentMessage = useCallback((message: string) => {
    if (!assignmentPrompt) return;
    onAuthorizationAssigned?.(
      assignmentPrompt.record,
      assignmentPrompt.previousAssignedTo,
      assignmentPrompt.nextAssignedTo,
      message,
    );
    setAssignmentPrompt(null);
  }, [assignmentPrompt, onAuthorizationAssigned]);

  const handleReassignVisit = useCallback((
    fromRecordId: string,
    toAuthNumber: string,
    type: 'completed' | 'scheduled',
    apptDateTime?: string,
  ) => {
    const now = new Date().toISOString();
    setRecords((prev) => {
      const fromRecord = prev.find((r) => r.id === fromRecordId);
      if (!fromRecord) return prev;
      const toRecord = prev.find((r) =>
        r.patient.name === fromRecord.patient.name &&
        r.patient.dob === fromRecord.patient.dob &&
        (toAuthNumber === '--' ? !r.authNumber : r.authNumber === toAuthNumber) &&
        r.id !== fromRecordId
      );
      if (!toRecord) return prev;
      const fromEntry: TimelineEntry = { id: `tl-${Date.now()}-f`, timestamp: now, author: 'Adam Smith', action: { kind: 'appointment_moved', apptDateTime: apptDateTime || '', apptType: type, fromAuth: fromRecord.authNumber || '--', toAuth: toAuthNumber } };
      const toEntry: TimelineEntry = { id: `tl-${Date.now()}-t`, timestamp: now, author: 'Adam Smith', action: { kind: 'appointment_moved', apptDateTime: apptDateTime || '', apptType: type, fromAuth: fromRecord.authNumber || '--', toAuth: toAuthNumber } };
      const next = prev.map((r) => {
        if (r.id === fromRecord.id) {
          return { ...r, ...(type === 'completed' ? { visitsCompleted: Math.max(0, r.visitsCompleted - 1) } : { visitsScheduled: Math.max(0, r.visitsScheduled - 1) }), timeline: [...(r.timeline || []), fromEntry] };
        }
        if (r.id === toRecord.id) {
          return { ...r, ...(type === 'completed' ? { visitsCompleted: r.visitsCompleted + 1 } : { visitsScheduled: r.visitsScheduled + 1 }), timeline: [...(r.timeline || []), toEntry] };
        }
        return r;
      });
      next.forEach((record) => {
        if ((record.id === fromRecord.id || record.id === toRecord.id) && record.orderSource) {
          onOrderAuthRecordUpdate?.(record);
        }
      });
      return next;
    });
  }, [onOrderAuthRecordUpdate]);

  // The detail panel applies edits silently while they are unsaved; saving replays them so the
  // activity timeline and assignment tasks only reflect changes the user committed.
  const handleDetailChange = useCallback((recordId: string, field: string, from: string, to: string, options?: { silent?: boolean }) => {
    const silent = options?.silent === true;
    const now = new Date().toISOString();
    const entry: TimelineEntry = { id: `tl-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, timestamp: now, author: 'Adam Smith', action: { kind: 'detail_changed', field, from, to } };
    if (!silent && field === 'Assigned To') {
      const record = records.find((item) => item.id === recordId);
      if (record) {
        const addedNames = parseAssigneeNames(to).filter(
          (name) => !parseAssigneeNames(from).includes(name),
        );
        if (addedNames.length > 0) {
          setAssignmentPrompt({
            record,
            previousAssignedTo: from,
            nextAssignedTo: to,
            addedNames,
          });
        }
      }
    }
    setRecords((prev) => {
      const next = prev.map((r) => {
        if (r.id !== recordId) return r;
        const updated = silent ? { ...r } : { ...r, timeline: [...(r.timeline || []), entry] };
        switch (field) {
          case 'Authorization Number':
            updated.authNumber = to;
            // A payer only issues an auth number on approval, so a pending request becomes authorized.
            if (to.trim() && isPreAuth(r)) {
              updated.state = 'Authorized';
              updated.stateChangedAt = now;
              if (!silent) {
                updated.timeline = [...(updated.timeline || []), { ...entry, id: `${entry.id}-state`, action: { kind: 'detail_changed', field: 'State', from: r.state, to: 'Authorized' } }];
              }
            }
            break;
          case 'Assigned To': updated.assignedTo = to; break;
          case 'Provider': updated.provider = to; break;
          case 'Facility': updated.facility = to; break;
          case 'Start Date': updated.startDate = to; break;
          case 'End Date': updated.endDate = to; break;
          case 'Payer':
          case 'Insurance': updated.payer = { ...r.payer, name: to }; break;
          case 'Tags': updated.tags = to ? [to] : []; break;
          case 'State':
            updated.state = migrateAuthState(to);
            if (updated.state !== r.state) updated.stateChangedAt = now;
            break;
          case 'Visits Authorized': updated.visitsAuthorized = parseInt(to, 10) || 0; break;
          case 'Auth Notes': updated.authNotes = to; break;
          case 'Tracking Type':
            if (to === 'Visits' || to === 'CPTs') updated.trackingMode = to;
            break;
          case 'Approved Units':
            try {
              updated.approvedUnitEntries = JSON.parse(to) as AuthRecord['approvedUnitEntries'];
            } catch {
              // Ignore a malformed units payload; the previous allowance stays in place.
            }
            break;
        }
        return updated;
      });
      const updated = next.find((r) => r.id === recordId);
      if (updated?.orderSource) onOrderAuthRecordUpdate?.(updated);
      return next;
    });
  }, [onOrderAuthRecordUpdate, records]);

  const handleClearSelection = useCallback(() => setSelectedIds(new Set()), []);

  const handleAddNote = useCallback((recordId: string, text: string) => {
    const now = new Date().toISOString();
    const noteId = `n${Date.now()}`;
    setRecords((prev) => {
      const next = prev.map((r) => {
        if (r.id !== recordId) return r;
        const entry: TimelineEntry = { id: `tl-${Date.now()}`, timestamp: now, author: 'Adam Smith', action: { kind: 'note_added', text } };
        return { ...r, notes: [...r.notes, { id: noteId, text, author: 'Adam Smith', timestamp: now }], timeline: [...(r.timeline || []), entry] };
      });
      const updated = next.find((r) => r.id === recordId);
      if (updated?.orderSource) onOrderAuthRecordUpdate?.(updated);
      return next;
    });
  }, [onOrderAuthRecordUpdate]);

  const handleDeleteNote = useCallback((recordId: string, noteId: string) => {
    setRecords((prev) =>
      prev.map((r) => {
        if (r.id !== recordId) return r;
        return { ...r, notes: r.notes.filter((n) => n.id !== noteId) };
      })
    );
  }, []);

  const [packages, setPackages] = useState<Record<string, PackageState>>({});
  const handlePackageChange = useCallback((recordId: string, update: PackageUpdate) => {
    setPackages((prev) => ({ ...prev, [recordId]: update(prev[recordId] ?? initialPackage()) }));
  }, []);
  const handlePackageSubmitted = useCallback((recordId: string, submission: PortalSubmission) => {
    const record = records.find((item) => item.id === recordId);
    if (!record) return;
    const portal = `the ${record.payer.name} portal`;
    handleAddNote(
      recordId,
      `Submitted to ${portal}. Reference ${submission.reference}. ${submission.documents} document${submission.documents === 1 ? '' : 's'} attached.`,
    );
  }, [records, handleAddNote]);

  const handleBulkAssignOwner = useCallback((owner: string) => {
    const selected = records.filter((record) => selectedIds.has(record.id));
    selected.forEach((record) => onAuthorizationAssigned?.(record, record.assignedTo, owner));
    setRecords((prev) => prev.map((r) => (selectedIds.has(r.id) ? { ...r, assignedTo: owner } : r)));
  }, [onAuthorizationAssigned, records, selectedIds]);

  const handleBulkChangeState = useCallback((state: AuthState) => {
    setRecords((prev) => {
      const next = prev.map((r) => (selectedIds.has(r.id) ? { ...r, state } : r));
      next.forEach((record) => {
        if (selectedIds.has(record.id) && record.orderSource) onOrderAuthRecordUpdate?.(record);
      });
      return next;
    });
  }, [onOrderAuthRecordUpdate, selectedIds]);

  const handleBulkAddTags = useCallback((tags: string[]) => {
    setRecords((prev) => prev.map((r) => {
      if (!selectedIds.has(r.id)) return r;
      return { ...r, tags: [...new Set([...r.tags, ...tags])] };
    }));
  }, [selectedIds]);

  const handleBulkAddNote = useCallback((text: string) => {
    setRecords((prev) => prev.map((r) => {
      if (!selectedIds.has(r.id)) return r;
      return { ...r, notes: [...r.notes, { id: `n${Date.now()}-${r.id}`, text, author: 'Adam Smith', timestamp: new Date().toISOString() }] };
    }));
  }, [selectedIds]);

  const handleBulkArchive = useCallback(() => {
    setRecords((prev) => {
      const archivedAt = new Date().toISOString();
      const next = prev.map((r) =>
        selectedIds.has(r.id) ? { ...r, state: 'Archived' as AuthState, stateChangedAt: archivedAt } : r,
      );
      next.forEach((record) => {
        if (selectedIds.has(record.id) && record.orderSource) onOrderAuthRecordUpdate?.(record);
      });
      return next;
    });
    setSelectedIds(new Set());
  }, [onOrderAuthRecordUpdate, selectedIds]);

  const handleBulkDelete = useCallback(() => {
    setRecords((prev) => prev.filter((r) => !selectedIds.has(r.id)));
    setSelectedIds(new Set());
  }, [selectedIds]);

  const allOwners = useMemo(() => [...new Set(records.map((r) => r.assignedTo).filter(Boolean))].sort(), [records]);
  const allTags = useMemo(() => [...new Set(records.flatMap((r) => r.tags))].sort(), [records]);

  const isDetailOpen = !!selectedRecord;
  const visibleTableColumns = TABLE_COLUMNS_FULL.filter((col) =>
    'always' in col && col.always ? true : visibleColumns.has(col.key as DisplayColumn),
  );
  const ordersColumn = { key: 'orders', label: 'Orders', width: 'w-[210px]' };
  const labeledColumns = visibleTableColumns.map((col) =>
    isP00 && col.key === 'utilization' ? { ...col, label: 'Utilization' } : col,
  );
  const utilizationVisible = labeledColumns.some((col) => col.key === 'utilization');
  const agentColumn = { key: 'agent', label: 'Agent', width: a7 ? 'w-[380px]' : 'w-[250px]' };
  const TABLE_COLUMNS = isP00
    ? labeledColumns.flatMap((col) => {
        if (col.key === 'utilization') return [col, ordersColumn];
        if (!utilizationVisible && col.key === 'end') return [col, ordersColumn];
        return [col];
      })
    : agentOn
      ? labeledColumns.flatMap((col) => (col.key === 'authNumber' ? [col, agentColumn] : [col]))
      : labeledColumns;

  const isGrouped = grouping !== 'none';
  // Expand + checkbox columns, the visible data columns, and the sticky assignee column.
  const tableColumnCount = 2 + TABLE_COLUMNS.length + (visibleColumns.has('assignee') ? 1 : 0);

  const allSelected = filteredRecords.length > 0 && selectedIds.size === filteredRecords.length;
  const someSelected = selectedIds.size > 0 && !allSelected;

  // In Agent 4 a request's page opens with the same brief Today gives: what happened, what it means, what to do.
  const renderBrief = (agentCase: AgentCase, record: AuthRecord, handlers: DecisionHandlers) => {
    const item = attentionFor(record, agentCase, agent.state, agent.level, agent.proactive);
    return <BriefCard item={item} handlers={handlers} onActed={() => setTodayView((before) => markDone(before, item))} />;
  };
  // Its header says whose turn it is, the way the Today list does. A request the agents hold keeps its stage chip.
  const renderStanding = (agentCase: AgentCase, record: AuthRecord) => {
    const item = attentionFor(record, agentCase, agent.state, agent.level, agent.proactive);
    return item.section === 'track' ? null : <Standing item={item} />;
  };

  // The redesigned versions tell a request the same way on its own page as where it is listed.
  // Agent 4.2 reads it through its own queue, so the chip and the State on the page are the list's.
  const afdItem = (record: AuthRecord) => (fixes ? queueOf([record], agent.state, agent.level) : workItems([record], agent.state, agent.level))[0];
  const renderAfdBrief = (_agentCase: AgentCase, record: AuthRecord, handlers: DecisionHandlers) => {
    const item = afdItem(record);
    return item ? <CaseBrief item={item} handlers={handlers} onActed={() => setAfdView((before) => markAfdDone(before, item))} /> : null;
  };
  const renderAfdStatus = (_agentCase: AgentCase, record: AuthRecord) => {
    const item = afdItem(record);
    return item ? <CaseStatus item={item} /> : null;
  };

  if (hasSettingsPage(version) && agent.state.setupModal.open && agent.state.setup.complete) {
    return (
      <main className="flex flex-1 min-w-0 min-h-0 relative overflow-hidden p-2">
        <AgentSettingsPage />
      </main>
    );
  }

  if (hasAgentCasePage(version) && selectedRecord && (!a7 || a7Page)) {
    const a7Beside = a7Tracker || dashboardView.kind === 'table';
    return (
      <main className="flex flex-1 min-w-0 min-h-0 relative overflow-hidden p-2">
        <AgentCasePage
          key={selectedRecord.id}
          record={shownRecords.find((record) => record.id === selectedRecord.id) ?? selectedRecord}
          allRecords={shownRecords}
          onDetailChange={handleDetailChange}
          onReassignVisit={handleReassignVisit}
          onAddNote={handleAddNote}
          onDeleteNote={handleDeleteNote}
          onBack={() => {
            setA7Page(false);
            // In an Agent 7 table the request stays open beside it, where it was before its page was opened.
            if (a7 && a7Beside) return;
            setSelectedRecordId(null);
            setTableCollapsed(false);
          }}
          backLabel={
            a7
              ? a7Beside
                ? 'Back to authorizations'
                : 'Back to the agent'
              : afdOnScreen
              ? fixes && afdView.tab === 'table'
                ? 'Back to All Authorizations'
                : hasAgentToday(version)
                ? 'Back to Today'
                : 'Back to Agents'
              : todayOnScreen
                ? 'Back to Today'
                : agentsOnScreen
                  ? 'Back to agents'
                  : queueOnScreen
                    ? 'Back to the queue'
                    : undefined
          }
          renderDecision={redesign ? renderAfdBrief : today ? renderBrief : undefined}
          renderStatus={redesign ? renderAfdStatus : today ? renderStanding : undefined}
          redesign={redesign}
        />
      </main>
    );
  }

  if (afdOnScreen) {
    const page = {
      records: dashboardRecords,
      view: afdView,
      onViewChange: setAfdView,
      onOpenTable: () => setDashboardView({ kind: 'table' }),
      onOpenRecord: setSelectedRecordId,
    };
    return (
      <main className="flex flex-1 min-w-0 min-h-0 relative overflow-hidden p-2">
        {fixes ? (
          <AfdReviewedPage
            records={dashboardRecords}
            view={afdView}
            onViewChange={setAfdView}
            onOpenRecord={setSelectedRecordId}
            renderAssignee={(record) => (
              <AssigneeCell
                record={record}
                isOpen={assigneeDropdownId === record.id}
                onToggle={() => setAssigneeDropdownId((prev) => (prev === record.id ? null : record.id))}
                onAssign={(names) => handleAssignRecord(record.id, names)}
                onClose={() => setAssigneeDropdownId(null)}
                avatar={(assignedTo) => <Owners names={parseAssigneeNames(assignedTo)} />}
              />
            )}
          />
        ) : hasAgentToday(version) ? (
          <AfdToday {...page} />
        ) : hasAgentsHome(version) ? (
          <AfdConsole
            {...page}
            renderAssignee={(record) => (
              <AssigneeCell
                record={record}
                isOpen={assigneeDropdownId === record.id}
                onToggle={() => setAssigneeDropdownId((prev) => (prev === record.id ? null : record.id))}
                onAssign={(names) => handleAssignRecord(record.id, names)}
                onClose={() => setAssigneeDropdownId(null)}
              />
            )}
          />
        ) : (
          <AfdBoard {...page} />
        )}
        {assignmentPrompt && (
          <AssignmentMessageModal
            assigneeNames={assignmentPrompt.addedNames}
            patientName={assignmentPrompt.record.patient.name}
            onSubmit={handleAssignmentMessage}
            onClose={() => setAssignmentPrompt(null)}
          />
        )}
      </main>
    );
  }

  if (agentsOnScreen) {
    return (
      <main className="flex flex-1 min-w-0 min-h-0 relative overflow-hidden p-2">
        <AgentsHome
          records={dashboardRecords}
          view={agentsView}
          onViewChange={setAgentsView}
          onOpenTable={() => setDashboardView({ kind: 'table' })}
          onOpenDashboard={agentList ? () => setListTab(false) : undefined}
          layoutSwitch={agentList ? listLayoutSwitch : undefined}
          onOpenRecord={(recordId) => {
            // The request is left open in place, so Back returns to it where it was.
            setAgentsView((before) => ({ ...before, openRow: recordId }));
            setSelectedRecordId(recordId);
          }}
          selectedIds={selectedIds}
          onToggleSelect={handleToggleSelect}
          onSelectMany={handleSelectMany}
          renderAssignee={(record) => (
            <AssigneeCell
              record={record}
              isOpen={assigneeDropdownId === record.id}
              onToggle={() => setAssigneeDropdownId((prev) => (prev === record.id ? null : record.id))}
              onAssign={(names) => handleAssignRecord(record.id, names)}
              onClose={() => setAssigneeDropdownId(null)}
            />
          )}
        />
        <BulkActions
          selectedCount={selectedIds.size}
          onClear={handleClearSelection}
          onAssignOwner={handleBulkAssignOwner}
          onChangeState={handleBulkChangeState}
          onAddTags={handleBulkAddTags}
          onAddNote={handleBulkAddNote}
          onArchive={handleBulkArchive}
          onDelete={handleBulkDelete}
          owners={allOwners}
          allTags={allTags}
        />
        {assignmentPrompt && (
          <AssignmentMessageModal
            assigneeNames={assignmentPrompt.addedNames}
            patientName={assignmentPrompt.record.patient.name}
            onSubmit={handleAssignmentMessage}
            onClose={() => setAssignmentPrompt(null)}
          />
        )}
      </main>
    );
  }

  if (todayOnScreen) {
    return (
      <main className="flex flex-1 min-w-0 min-h-0 relative overflow-hidden p-2">
        <TodayPage
          records={dashboardRecords}
          view={todayView}
          onViewChange={setTodayView}
          onOpenTable={() => setDashboardView({ kind: 'table' })}
          onOpenRecord={setSelectedRecordId}
        />
      </main>
    );
  }

  if (a7 && !a7Tracker && dashboardView.kind !== 'table') {
    return (
      <main className="flex flex-1 min-w-0 min-h-0 relative overflow-hidden p-2">
        <Agent7Home
          records={dashboardRecords}
          open={a7Open}
          onOpen={setA7Open}
          onOpenRequest={(recordId) => {
            setSelectedRecordId(recordId);
            setA7Page(true);
          }}
          onOpenTable={() => setDashboardView({ kind: 'table' })}
        />
      </main>
    );
  }

  if (queueOnScreen) {
    return (
      <main className="flex flex-1 min-w-0 min-h-0 relative overflow-hidden p-2">
        <QueueHome
          records={dashboardRecords}
          view={queueView}
          onViewChange={setQueueView}
          onOpenRequest={setSelectedRecordId}
          onOpenTable={() => setDashboardView({ kind: 'table' })}
          selectedIds={selectedIds}
          onToggleSelect={handleToggleSelect}
          onSelectMany={handleSelectMany}
          renderAssignee={(record) => (
            <AssigneeCell
              record={record}
              isOpen={assigneeDropdownId === record.id}
              onToggle={() => setAssigneeDropdownId((prev) => (prev === record.id ? null : record.id))}
              onAssign={(names) => handleAssignRecord(record.id, names)}
              onClose={() => setAssigneeDropdownId(null)}
            />
          )}
        />
        <BulkActions
          selectedCount={selectedIds.size}
          onClear={handleClearSelection}
          onAssignOwner={handleBulkAssignOwner}
          onChangeState={handleBulkChangeState}
          onAddTags={handleBulkAddTags}
          onAddNote={handleBulkAddNote}
          onArchive={handleBulkArchive}
          onDelete={handleBulkDelete}
          owners={allOwners}
          allTags={allTags}
        />
        {assignmentPrompt && (
          <AssignmentMessageModal
            assigneeNames={assignmentPrompt.addedNames}
            patientName={assignmentPrompt.record.patient.name}
            onSubmit={handleAssignmentMessage}
            onClose={() => setAssignmentPrompt(null)}
          />
        )}
      </main>
    );
  }

  if (hasAgentDashboard(version) && dashboardView.kind !== 'table') {
    return (
      <main className="flex flex-1 min-w-0 min-h-0 relative overflow-hidden p-2">
        {agentList ? (
          <AgentDashboard
            records={dashboardRecords}
            view={dashboardView.kind === 'agent' ? dashboardView : agentPage(agentsView.openAgent ?? 'drafting')}
            onViewChange={(next) => {
              // Leaving the agent's page by its "Agents" link goes back to the dashboard, off this tab.
              if (next.kind === 'home') setListTab(false);
              if (next.kind === 'agent') setAgentsView((before) => ({ ...before, openAgent: next.agent, openRow: null }));
              setDashboardView(next);
            }}
            onOpenRecord={setSelectedRecordId}
            second={{ ...AGENT_LIST_TAB, onSelect: () => {} }}
            listLayoutSwitch={listLayoutSwitch}
          />
        ) : (
          <AgentDashboard
            records={dashboardRecords}
            view={dashboardView}
            onViewChange={setDashboardView}
            onOpenRecord={setSelectedRecordId}
            second={hasAgentList(version) ? { ...AGENT_LIST_TAB, onSelect: () => setListTab(true) } : undefined}
            onSeeAll={hasAgentList(version) ? openListAgent : undefined}
            onOpenInList={hasAgentList(version) ? openListRow : undefined}
          />
        )}
      </main>
    );
  }

  if (version === 'Shopping Cart' && selectedRecord) {
    return (
      <main className="flex flex-1 min-w-0 min-h-0 relative overflow-hidden p-2">
        <AuthPackagePage
          key={selectedRecord.id}
          record={selectedRecord}
          allRecords={records}
          pkg={packages[selectedRecord.id] ?? initialPackage()}
          onChange={handlePackageChange}
          onDetailChange={handleDetailChange}
          onReassignVisit={handleReassignVisit}
          onAddNote={handleAddNote}
          onDeleteNote={handleDeleteNote}
          onBack={() => { setSelectedRecordId(null); setTableCollapsed(false); }}
          onSubmitted={handlePackageSubmitted}
        />
      </main>
    );
  }

  return (
    <main className="flex flex-1 min-w-0 min-h-0 relative overflow-hidden p-2">
      <div className={`flex flex-col min-h-0 min-w-0 bg-white border border-outline overflow-hidden relative ${version === 'Shopping Cart' ? 'transition-opacity duration-200' : 'transition-all duration-200'} ${isDetailOpen ? 'rounded-l-lg border-r-0' : 'rounded-lg'} ${isDetailOpen ? (tableCollapsed ? 'w-0 opacity-0 pointer-events-none p-0 border-0' : 'flex-1') : 'flex-1'}`}>
      {isDetailOpen && (
        <div className="flex items-center px-4 py-3 border-b border-outline shrink-0">
          <span className="text-base font-medium text-text-primary">Authorization Table</span>
        </div>
      )}

      {!isDetailOpen && (
      <>
      {(hasAgentDashboard(version) || today || agentsHome || redesign) && (
        <div className="flex items-center px-4 pt-3">
          <AgentViewSwitch
            view="table"
            home={hasAgentToday(version) ? TODAY_HOME : queueHome ? DASHBOARD_TAB : undefined}
            // The redesigned Agent 3 has a Measures view beside its Agents view, so the table offers both.
            second={
              queueHome
                ? {
                    ...QUEUE_TAB,
                    onSelect: () => {
                      setQueueView((before) => ({ ...before, screen: 'queue', reveal: undefined }));
                      setDashboardView({ kind: 'home' });
                    },
                  }
                : hasAgentList(version)
                ? {
                    ...AGENT_LIST_TAB,
                    onSelect: () => {
                      setListTab(true);
                      setDashboardView({ kind: 'home' });
                    },
                  }
                : redesign && hasAgentDashboard(version)
                ? {
                    label: 'Measures',
                    Icon: ChartLine,
                    onSelect: () => {
                      setAfdView((before) => ({ ...before, boardTab: 'measures' }));
                      setDashboardView({ kind: 'home' });
                    },
                  }
                : undefined
            }
            onChange={(next) => {
              if (next !== 'agents') return;
              // "Agents" means the Agents view, not whichever view of the home was last open.
              if (redesign) setAfdView((before) => ({ ...before, boardTab: 'agents' }));
              if (queueHome) setQueueView((before) => ({ ...before, screen: 'dashboard', reveal: undefined }));
              setListTab(false);
              setDashboardView({ kind: 'home' });
            }}
          />
        </div>
      )}
      {/* The redesigned versions keep their decisions on the home page, as Agent 4 does, so the table has no queue cards. */}
      {/* Agent 6.1 counts its requests on the dashboard, so the table doesn't count them a second way. */}
      {agent.enabled &&
        (a7 ? (
          <TrackerBar
            records={dashboardRecords}
            filter={a7Filter}
            onFilter={setA7Picked}
            onOpenHome={a7Tracker ? undefined : () => setDashboardView({ kind: 'home' })}
            onOpenRecord={setSelectedRecordId}
          />
        ) : (
          <AgentTrackerHeader records={baseFilteredRecords} cards={!today && !redesign && !queueHome} />
        ))}

      {/* Scorecards */}
      {!agentOn && (
      <div className={`flex gap-3 items-start pb-4 px-4 ${agent.enabled ? 'pt-4' : 'pt-8'}`}>
        {([
          { key: 'needs-auth' as const, label: 'Needs Authorization', count: needsAuth, sub: 'Not yet requested' },
          { key: 'auth-requested' as const, label: 'Auth Requested', count: authRequested, sub: 'Awaiting payer decision' },
          { key: 'expiring-soon' as const, label: 'Expiring Soon', count: expiringSoon, sub: `≤${EXPIRING_WITHIN_DAYS} days or ≤${LOW_VISITS_REMAINING} visits left` },
          { key: 'expired' as const, label: 'Expired', count: expired, sub: 'Needs Authorization' },
        ]).map((card) => (
          <button
            key={card.key}
            onClick={() => setActiveScorecard((prev) => (prev === card.key ? null : card.key))}
            className={`flex flex-col gap-1 items-start p-5 rounded-[10px] shadow-[0px_4px_10px_0px_rgba(0,0,0,0.06)] w-[217px] text-left transition-colors ${
              activeScorecard === card.key
                ? 'bg-[#e7eafd] border-2 border-primary'
                : 'bg-white border border-outline hover:border-primary/40'
            }`}
          >
            <span className="text-sm font-medium text-text-primary">{card.label}</span>
            <span className="text-[32px] leading-[38px] text-text-primary">{card.count}</span>
            <span className="text-sm font-medium text-text-secondary">{card.sub}</span>
          </button>
        ))}
      </div>
      )}

      {/* Tab Bar / Top Header */}
      <div className="flex items-center justify-between border-b border-outline px-3 pr-4">
        <div className="flex items-center py-3">
          <div className="flex gap-2 items-center">
            <button
              onClick={() => { setActiveTab('pre-certs'); setActiveViewId(null); setEditingViewId(null); setFilters(EMPTY_FILTERS); setActiveScorecard(null); }}
              className={`px-2 py-0.5 rounded-lg text-sm font-medium leading-6 ${
                activeTab === 'pre-certs' && !activeViewId
                  ? 'bg-[#e7eafd] text-primary'
                  : 'text-text-secondary hover:bg-surface-variant'
              }`}
            >
              Pre-Certification
            </button>
            <button
              onClick={() => { setActiveTab('referrals'); setActiveViewId(null); setEditingViewId(null); setFilters(EMPTY_FILTERS); setActiveScorecard(null); }}
              className={`px-2 py-0.5 rounded-lg text-sm font-medium leading-6 ${
                activeTab === 'referrals' && !activeViewId
                  ? 'bg-[#e7eafd] text-primary'
                  : 'text-text-secondary hover:bg-surface-variant'
              }`}
            >
              Referrals
            </button>
            <div className="w-px h-7 bg-outline" />
            {savedViews.map((view) => (
              <div key={view.id} className="relative">
                {renamingViewId === view.id ? (
                  <input
                    autoFocus
                    value={renameValue}
                    onChange={(e) => setRenameValue(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && renameValue.trim()) {
                        setSavedViews((prev) => prev.map((v) => v.id === view.id ? { ...v, name: renameValue.trim() } : v));
                        setRenamingViewId(null);
                      }
                      if (e.key === 'Escape') setRenamingViewId(null);
                    }}
                    onBlur={() => {
                      if (renameValue.trim()) {
                        setSavedViews((prev) => prev.map((v) => v.id === view.id ? { ...v, name: renameValue.trim() } : v));
                      }
                      setRenamingViewId(null);
                    }}
                    className="px-2 py-0.5 rounded-lg text-sm font-medium leading-6 border border-primary w-24 focus:outline-none"
                  />
                ) : (
                  <button
                    onClick={() => {
                      if (activeViewId === view.id) {
                        setContextMenuViewId(contextMenuViewId === view.id ? null : view.id);
                      } else {
                        setActiveViewId(view.id);
                        setFilters(view.filters);
                        setEditingViewId(null);
                        setContextMenuViewId(null);
                        setActiveScorecard(null);
                      }
                    }}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      setContextMenuViewId(view.id);
                    }}
                    className={`px-2 py-0.5 rounded-lg text-sm font-medium leading-6 ${
                      activeViewId === view.id
                        ? 'bg-[#e7eafd] text-primary'
                        : 'text-text-secondary hover:bg-surface-variant'
                    }`}
                  >
                    {view.name}
                  </button>
                )}
                {contextMenuViewId === view.id && (
                  <div
                    ref={contextMenuRef}
                    className="absolute top-full left-0 mt-1 z-50 bg-white border border-black/10 rounded-lg shadow-[0px_4px_12px_rgba(0,0,0,0.08)] min-w-[160px] overflow-hidden"
                  >
                    <div className="flex flex-col gap-1 px-2 py-2.5">
                      <button
                        onClick={() => {
                          setActiveViewId(view.id);
                          setFilters(view.filters);
                          setEditingViewId(view.id);
                          setViewName(view.name);
                          setContextMenuViewId(null);
                        }}
                        className="flex items-center gap-2 pl-2.5 pr-1 py-1.5 rounded-lg w-full hover:bg-surface-variant transition-colors"
                      >
                        <Pencil className="w-5 h-5 text-text-secondary" />
                        <span className="text-sm font-medium text-text-secondary">Edit View</span>
                      </button>
                      <button
                        onClick={() => {
                          const id = `view-${Date.now()}`;
                          setSavedViews((prev) => [...prev, { id, name: `${view.name} (copy)`, filters: { ...view.filters } }]);
                          setContextMenuViewId(null);
                        }}
                        className="flex items-center gap-2 pl-2.5 pr-1 py-1.5 rounded-lg w-full hover:bg-surface-variant transition-colors"
                      >
                        <svg className="w-5 h-5 text-text-secondary" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="9" y="9" width="13" height="13" rx="2" /><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" /></svg>
                        <span className="text-sm font-medium text-text-secondary">Duplicate</span>
                      </button>
                      <div className="h-px bg-black/10 -mx-0.5 my-1" />
                      <button
                        onClick={() => {
                          setSavedViews((prev) => prev.filter((v) => v.id !== view.id));
                          if (activeViewId === view.id) {
                            setActiveViewId(null);
                            setFilters(EMPTY_FILTERS);
                          }
                          setContextMenuViewId(null);
                        }}
                        className="flex items-center gap-2 pl-2.5 pr-1 py-1.5 rounded-lg w-full hover:bg-surface-variant transition-colors"
                      >
                        <Trash2 className="w-5 h-5 text-text-secondary" />
                        <span className="text-sm font-medium text-text-secondary">Delete</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
        <div className="flex items-center gap-2">
          <div className="flex items-center">
            <button className="flex items-center gap-1 h-7 pl-3.5 pr-2.5 py-[3px] border border-primary rounded-l-full text-sm font-medium text-primary">
              <Download className="w-4 h-4" />
              <span>Download Filtered View</span>
            </button>
            <button className="flex items-center justify-center w-7 h-7 border border-l-0 border-primary rounded-r-full">
              <ChevronDown className="w-[18px] h-[18px] text-primary" />
            </button>
          </div>
          <button
            onClick={() => {
              setSelectedRecordId(null);
              window.dispatchEvent(new CustomEvent(OPEN_CREATE_AUTH_EVENT));
            }}
            className="flex items-center gap-1.5 h-7 px-3.5 py-[3px] bg-primary rounded-full text-sm font-medium text-white"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Create Authorization</span>
          </button>
        </div>
      </div>

      {/* Save/Edit View Inline Bar */}
      {(saveViewMode || editingViewId) && (
        <div className="flex items-center justify-between border-b border-outline px-3 pr-4 py-3">
          <div className="flex items-center">
            <input
              type="text"
              autoFocus
              value={viewName}
              onChange={(e) => setViewName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && viewName.trim()) {
                  if (editingViewId) {
                    setSavedViews((prev) => prev.map((v) => v.id === editingViewId ? { ...v, name: viewName.trim(), filters } : v));
                    setEditingViewId(null);
                  } else {
                    const id = `view-${Date.now()}`;
                    setSavedViews((prev) => [...prev, { id, name: viewName.trim(), filters }]);
                    setActiveViewId(id);
                    setSaveViewMode(false);
                  }
                }
                if (e.key === 'Escape') { setSaveViewMode(false); setEditingViewId(null); }
              }}
              placeholder="Name your view..."
              className="h-7 w-[212px] px-2 border border-text-primary rounded text-sm placeholder:text-[#b3b3b3] focus:outline-none focus:border-primary"
            />
          </div>
          <div className="flex items-center gap-3">
            <button
              onClick={() => { setSaveViewMode(false); setEditingViewId(null); }}
              className="flex items-center h-7 px-3.5 py-[3px] border border-primary rounded-full text-sm font-medium text-primary hover:bg-[#e7eafd] transition-colors"
            >
              Cancel
            </button>
            <button
              onClick={() => {
                if (!viewName.trim()) return;
                if (editingViewId) {
                  setSavedViews((prev) => prev.map((v) => v.id === editingViewId ? { ...v, name: viewName.trim(), filters } : v));
                  setEditingViewId(null);
                } else {
                  const id = `view-${Date.now()}`;
                  setSavedViews((prev) => [...prev, { id, name: viewName.trim(), filters }]);
                  setActiveViewId(id);
                  setSaveViewMode(false);
                }
              }}
              className="flex items-center h-7 px-3.5 py-[3px] bg-primary rounded-full text-sm font-medium text-white hover:bg-primary-hover transition-colors"
            >
              Save View
            </button>
          </div>
        </div>
      )}

      {/* Filter / Display Bar — only show when no saved view is active, or when editing a view */}
      {(!activeViewId || editingViewId) && (
      <div className="flex items-center justify-between border-b border-outline px-3 pr-4 py-3">
        <div className="flex items-center gap-2 flex-wrap">
          <div className="relative">
            <button
              onClick={() => setFilterOpen((o) => !o)}
              className={`flex items-center gap-1.5 px-3 py-0.5 border rounded-full text-xs font-bold tracking-[0.1px] transition-colors ${
                filterOpen
                  ? 'border-primary bg-[#e7eafd] text-primary'
                  : 'border-[#f0f0f0] bg-white text-text-primary'
              }`}
            >
              <Filter className="w-[18px] h-[18px]" />
              <span>Filter</span>
            </button>
            <FilterDropdown
              open={filterOpen}
              onClose={() => setFilterOpen(false)}
              records={records}
              filters={filters}
              onChange={setFilters}
            />
          </div>

          {/* Active Filter Pills */}
          {(Object.keys(filters) as (keyof Filters)[]).map((key) =>
            filters[key].map((value) => (
              <SurfacedFilterPill
                key={`${key}-${value}`}
                category={key}
                value={value}
                onRemove={() => {
                  const next = filters[key].filter((v) => v !== value);
                  setFilters({ ...filters, [key]: next });
                }}
              />
            ))
          )}
        </div>
        <div className="flex items-center gap-3">
          <div className="relative">
            <button
              onClick={() => setDisplayOpen((current) => !current)}
              className={`flex items-center gap-1.5 h-7 px-3.5 py-[3px] border rounded-full text-sm font-medium ${
                displayOpen
                  ? 'border-primary bg-[#e7eafd] text-primary'
                  : 'border-outline bg-white text-text-primary'
              }`}
              data-display-trigger="true"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>Display</span>
            </button>
            <DisplayMenu
              open={displayOpen}
              onClose={() => setDisplayOpen(false)}
              orderBy={orderBy}
              onOrderByChange={setOrderBy}
              orderDir={orderDir}
              onOrderDirChange={setOrderDir}
              grouping={grouping}
              onGroupingChange={setGrouping}
              groupOrder={groupOrder}
              onGroupOrderChange={setGroupOrder}
              groupDir={groupDir}
              onGroupDirChange={setGroupDir}
              includeArchived={includeArchived}
              onIncludeArchivedChange={setIncludeArchived}
              visibleColumns={visibleColumns}
              onVisibleColumnsChange={setVisibleColumns}
            />
          </div>
          {!isFiltersEmpty(filters) && (
            <>
              <div className="w-px h-7 bg-outline" />
              <button
                onClick={() => { setFilters(EMPTY_FILTERS); setEditingViewId(null); }}
                className="text-xs font-bold text-primary tracking-[0.1px] px-2.5 py-0.5 rounded-full hover:bg-[#e7eafd] transition-colors"
              >
                Clear
              </button>
              {!editingViewId && (
                <button
                  onClick={() => { setSaveViewMode(true); setViewName(''); }}
                  className="flex items-center h-7 px-3.5 py-[3px] border border-outline rounded-full bg-white text-sm font-medium text-text-primary hover:bg-surface-variant transition-colors"
                >
                  Save View
                </button>
              )}
            </>
          )}
        </div>
      </div>
      )}

      </>
      )}

      {/* Data Table */}
      <div className="flex flex-1 min-h-0 min-w-0 overflow-hidden">
        <div className="flex-1 min-w-0 overflow-auto">
          <table className="w-full border-collapse min-w-max">
            <thead className="sticky top-0 z-10">
              <tr>
                <th className="bg-surface-variant border-b border-outline w-11 h-9" />
                <th className="bg-surface-variant border-b border-outline h-9 pl-2 pr-1 text-left">
                  <input
                    type="checkbox"
                    checked={allSelected}
                    ref={(el) => { if (el) el.indeterminate = someSelected; }}
                    onChange={handleToggleSelectAll}
                    className="w-[18px] h-[18px] rounded-sm border-2 border-[#666] accent-primary cursor-pointer"
                  />
                </th>
                {TABLE_COLUMNS.map((col) => (
                  <th
                    key={col.key}
                    aria-sort={
                      col.key === 'state' && orderBy === 'stateDate'
                        ? orderDir === 'asc' ? 'ascending' : 'descending'
                        : undefined
                    }
                    className={`bg-surface-variant border-b border-outline ${col.width} h-9 px-4 py-2 text-left text-sm font-medium text-text-primary whitespace-nowrap`}
                  >
                    {col.key === 'state' ? (
                      <button
                        type="button"
                        title="Sort by the date each record entered its state"
                        onClick={() => {
                          if (orderBy === 'stateDate') {
                            setOrderDir(orderDir === 'asc' ? 'desc' : 'asc');
                          } else {
                            setOrderBy('stateDate');
                            setOrderDir('desc');
                          }
                        }}
                        className="-mx-1 inline-flex items-center gap-1 rounded px-1 hover:bg-black/5"
                      >
                        {col.label}
                        {orderBy === 'stateDate' ? (
                          orderDir === 'asc' ? (
                            <ChevronUp className="h-3.5 w-3.5 text-primary" />
                          ) : (
                            <ChevronDown className="h-3.5 w-3.5 text-primary" />
                          )
                        ) : (
                          <ChevronDown className="h-3.5 w-3.5 text-text-secondary/50" />
                        )}
                      </button>
                    ) : (
                      col.label
                    )}
                  </th>
                ))}
                {visibleColumns.has('assignee') && (
                  <th className="relative bg-surface-variant border-b border-l border-outline w-[100px] h-9 px-4 py-2 text-center text-sm font-medium text-text-primary whitespace-nowrap sticky right-0 z-20">
                    <span className="pointer-events-none absolute top-0 bottom-0 right-full w-2.5 bg-linear-to-l from-black/12 to-transparent" />
                    Assignee
                  </th>
                )}
              </tr>
            </thead>
            <tbody>
              {groups.map((group: PatientGroup) => {
                const groupKey = group.patientKey;
                const allRecords = [group.primary, ...group.children];
                const isCollapsed = isGrouped && collapsedGroups.has(groupKey);

                return (
                <Fragment key={groupKey}>
                {isGrouped && (
                  <tr
                    onClick={() => handleToggleExpand(groupKey)}
                    className="bg-surface-variant border-b border-outline h-8 cursor-pointer hover:bg-outline/40 transition-colors"
                  >
                    <td colSpan={tableColumnCount} className="px-2 py-1">
                      <div className="flex items-center gap-2">
                        {isCollapsed ? (
                          <ChevronDown className="w-5 h-5 shrink-0 text-text-primary" />
                        ) : (
                          <ChevronUp className="w-5 h-5 shrink-0 text-text-primary" />
                        )}
                        <span className="text-sm text-text-primary">{groupLabel(groupKey, grouping)}</span>
                        <span className="inline-flex h-5 items-center rounded bg-outline px-1.5 text-xs font-medium text-text-primary">
                          {allRecords.length}
                        </span>
                      </div>
                    </td>
                  </tr>
                )}
                {!isCollapsed && allRecords.map((record) => {
                  const isSelected = selectedRecordId === record.id;

                  return (
                    <tr
                      key={record.id}
                      data-tour={agentOn ? `agent-row-${record.id}` : undefined}
                      ref={isSelected ? (el) => el?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }) : undefined}
                      onClick={() => setSelectedRecordId((prev) => prev === record.id ? null : record.id)}
                      className={`bg-white border-b border-outline h-12 hover:bg-[#f0f4ff] transition-colors cursor-pointer ${isSelected ? 'bg-[#f0f4ff]!' : ''}`}
                    >
                      <td className="px-2 py-4 w-11" />

                      {/* Checkbox */}
                      <td className="pl-2 pr-1 py-4" onClick={(e) => e.stopPropagation()}>
                        <input
                          type="checkbox"
                          checked={selectedIds.has(record.id)}
                          onChange={() => handleToggleSelect(record.id)}
                          className="w-[18px] h-[18px] rounded-sm border-2 border-[#666] accent-primary cursor-pointer"
                        />
                      </td>

                      {/* Patient */}
                      <td className="pl-2 pr-4 py-4 w-[145px]">
                        <span className="text-sm text-[#1566b7] truncate block">{record.patient.name}</span>
                      </td>

                      {/* Auth # */}
                      <td className="px-4 py-4 w-[160px]">
                        <div className="flex items-center gap-2">
                          <span className="text-sm text-text-primary truncate">
                            {record.authNumber || '-------------------'}
                          </span>
                          {record.authNumber && (
                            <svg width="10" height="12" viewBox="0 0 10 12" fill="none" className="shrink-0 opacity-60">
                              <path d="M7 0H1C0.45 0 0 0.45 0 1V8.5H1V1H7V0ZM9 2H3C2.45 2 2 2.45 2 3V11C2 11.55 2.45 12 3 12H9C9.55 12 10 11.55 10 11V3C10 2.45 9.55 2 9 2ZM9 11H3V3H9V11Z" fill="#666"/>
                            </svg>
                          )}
                        </div>
                      </td>

                      {agentOn && (
                      <td className={`px-4 py-2 ${a7 ? 'w-[380px]' : 'w-[250px]'}`}>
                        {a7 ? <TrackerCell record={record} /> : today || redesign ? <TodayStatusCell record={record} /> : <AgentStatusCell record={record} />}
                      </td>
                      )}

                      {/* Payer */}
                      {visibleColumns.has('payer') && (
                      <td className="px-4 py-4 w-[105px]">
                        <span className="text-sm text-[#1566b7] truncate block">{record.payer.name}</span>
                      </td>
                      )}

                      {/* Start */}
                      {visibleColumns.has('start') && (
                      <td className="px-4 py-4 w-[93px]">
                        <span className="text-sm text-text-primary truncate block">
                          {formatAuthDate(record.startDate)}
                        </span>
                      </td>
                      )}

                      {/* End */}
                      {visibleColumns.has('end') && (
                      <td className="px-4 py-4 w-[93px]">
                        <span className="text-sm text-text-primary truncate block">
                          {formatAuthDate(record.endDate)}
                        </span>
                      </td>
                      )}

                      {/* Utilization */}
                      {visibleColumns.has('utilization') && (
                      <td className="px-4 py-4 w-[210px]">
                        {record.orderBased && !isP00 ? (
                          <OrderCptChips record={record} />
                        ) : record.orderBased ? (
                          <UtilizationBar
                            authorized={approvedUnitTotal(record)}
                            completed={record.serviceUnitsCompleted ?? 0}
                            scheduled={record.serviceUnitsScheduled ?? 0}
                          />
                        ) : (
                          <UtilizationBar
                            authorized={record.visitsAuthorized}
                            completed={record.visitsCompleted}
                            scheduled={record.visitsScheduled}
                          />
                        )}
                      </td>
                      )}

                      {isP00 && (
                      <td className="px-4 py-4 w-[210px]">
                        {record.orderBased ? <OrderCptChips record={record} /> : null}
                      </td>
                      )}

                      {visibleColumns.has('state') && (
                      <td className="px-4 py-2 w-[107px]">
                        <StateChip state={record.state} since={stateSinceFor(record)} />
                      </td>
                      )}
                      {visibleColumns.has('status') && (
                      <td className="px-4 py-4 w-[92px]">
                        <StatusDot status={record.status} />
                      </td>
                      )}
                      {visibleColumns.has('type') && (
                      <td className="px-4 py-4 w-[140px]">
                        <TrackingTypeChip record={record} />
                      </td>
                      )}
                      {visibleColumns.has('facility') && (
                      <td className="px-4 py-4 w-[160px]">
                        <span className="text-sm text-text-primary truncate block">{record.facility}</span>
                      </td>
                      )}
                      {visibleColumns.has('provider') && (
                      <td className="px-4 py-4 w-[132px]">
                        <span className="text-sm text-text-primary truncate block w-[100px]">{record.provider}</span>
                      </td>
                      )}
                      {visibleColumns.has('tags') && (
                      <td className="px-4 py-4 w-[167px]">
                        <div className="flex items-center gap-1 flex-wrap">
                          {record.tags.map((tag) => (
                            <span
                              key={tag}
                              className="inline-flex items-center px-2 h-7 rounded-lg bg-outline text-[12px] font-medium leading-[18px] text-text-primary whitespace-nowrap"
                            >
                              {tag}
                            </span>
                          ))}
                        </div>
                      </td>
                      )}
                      <td className="px-4 py-4 flex-1 min-w-[120px]">
                        <span className="text-sm text-text-primary truncate block">
                          {record.notes.length > 0
                            ? `${record.notes[record.notes.length - 1].text} - ${formatNoteTimestamp(record.notes[record.notes.length - 1].timestamp)}`
                            : ''}
                        </span>
                      </td>

                      {visibleColumns.has('assignee') && (
                      <td
                        className="relative px-4 py-2 w-[100px] text-center sticky right-0 z-10 bg-white border-l border-outline"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <span className="pointer-events-none absolute top-0 bottom-0 right-full w-2.5 bg-linear-to-l from-black/12 to-transparent" />
                        <AssigneeCell
                          record={record}
                          isOpen={assigneeDropdownId === record.id}
                          onToggle={() => setAssigneeDropdownId((prev) => (prev === record.id ? null : record.id))}
                          onAssign={(names) => handleAssignRecord(record.id, names)}
                          onClose={() => setAssigneeDropdownId(null)}
                        />
                      </td>
                      )}
                    </tr>
                  );
                })}
                </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      <BulkActions
        selectedCount={selectedIds.size}
        onClear={handleClearSelection}
        onAssignOwner={handleBulkAssignOwner}
        onChangeState={handleBulkChangeState}
        onAddTags={handleBulkAddTags}
        onAddNote={handleBulkAddNote}
        onArchive={handleBulkArchive}
        onDelete={handleBulkDelete}
        owners={allOwners}
        allTags={allTags}
      />
      </div>

      {selectedRecord && (
        <AuthDetailPanel
          record={selectedRecord}
          allRecords={records}
          onClose={() => { setSelectedRecordId(null); setTableCollapsed(false); }}
          onReassignVisit={handleReassignVisit}
          onDetailChange={handleDetailChange}
          onAddNote={handleAddNote}
          onDeleteNote={handleDeleteNote}
          tableCollapsed={tableCollapsed}
          onExpandTable={() => setTableCollapsed(false)}
          agentPanel={
            a7 ? (
              <TrackerPanel record={selectedRecord} records={dashboardRecords} onOpen={setSelectedRecordId} onOpenRequest={() => setA7Page(true)} />
            ) : undefined
          }
        />
      )}

      {assignmentPrompt && (
        <AssignmentMessageModal
          assigneeNames={assignmentPrompt.addedNames}
          patientName={assignmentPrompt.record.patient.name}
          onSubmit={handleAssignmentMessage}
          onClose={() => setAssignmentPrompt(null)}
        />
      )}

    </main>
  );
}
