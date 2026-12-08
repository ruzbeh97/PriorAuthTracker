import { useEffect, useState } from 'react';
import { DASHBOARD_VERSIONS, UNGROUPED_VERSIONS, VERSION_GROUPS, hasReviewFixes, hasSplitDashboard, usePrototypeVersion, type PrototypeVersion } from '../prototypeVersion';
import { useAgent } from '../agent/agentStore';
import { ME } from '../afd/work';
import {
  BarChart3,
  Calendar,
  ChartSpline,
  Check,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Circle,
  CircleCheck,
  CircleHelp,
  CreditCard,
  FileText,
  FileX2,
  House,
  Inbox,
  PackagePlus,
  RotateCcw,
  Settings,
  ShieldCheck,
  Sprout,
  Users,
  Waves,
} from 'lucide-react';

type IconType = React.ComponentType<{ className?: string; strokeWidth?: number }>;

interface NavItem {
  label: string;
  icon?: IconType;
  page?: string;
}

interface NavGroup {
  label: string;
  textOnly?: boolean;
  items: NavItem[];
}

const topLevelItems: NavItem[] = [
  { label: 'Home', icon: House },
  { label: 'Visits', icon: Calendar },
  { label: 'Tasks', icon: CircleCheck },
  { label: 'Preferences', icon: Settings },
];

const navGroups: NavGroup[] = [
  {
    label: 'Medical Records',
    items: [
      { label: 'Patients', icon: Users },
      { label: 'Inbox', icon: Inbox },
      { label: 'Order Manager', icon: FileText },
      { label: 'Interventions', icon: Sprout },
      { label: 'Pharmacy Requests', icon: PackagePlus },
    ],
  },
  {
    label: 'Daily Operations',
    textOnly: true,
    items: [
      { label: 'Onboarding' },
      { label: 'Appointments' },
      { label: 'Prior Authorizations', icon: ShieldCheck, page: 'Prior Auth Tracker 2' },
      { label: 'Call Center' },
      { label: 'Claim Details' },
      { label: 'Encounter Details' },
      { label: 'Patient Responsibility' },
    ],
  },
  {
    label: 'Revenue Cycle',
    items: [
      { label: 'Encounters', icon: Users },
      { label: 'Claims', icon: FileText },
      { label: 'Denials', icon: FileX2 },
      { label: 'Remittances', icon: CreditCard },
    ],
  },
  {
    label: 'Reporting',
    items: [
      { label: 'Practice Pulse', icon: Waves },
      { label: 'EMR Reports', icon: BarChart3 },
      { label: 'AI Report Builder', icon: ChartSpline },
    ],
  },
];

// The Air logo's own artwork, drawn in a 66 by 40 box: the mark's two strokes, then the letters A, i and r.
const AIR_MARK_PATHS = [
  'M16.8243 14.7113C16.8243 16.2469 18.0572 17.4918 19.5781 17.4918H24.1036C25.4444 17.4918 26.5314 18.5894 26.5314 19.9433C26.5314 21.2972 25.4444 22.3947 24.1036 22.3947H22.8431C16.0856 22.3947 10.6077 16.8634 10.6077 10.0401C10.6077 8.3611 11.9556 7 13.6184 7L13.716 7C15.4327 7 16.8243 8.40521 16.8243 10.1386V14.7113Z',
  'M11.1671 25.2887C11.1671 23.7531 9.93423 22.5082 8.41337 22.5082H3.8878C2.54696 22.5082 1.46 21.4106 1.46 20.0567C1.46 18.7028 2.54696 17.6053 3.8878 17.6053H5.14836C11.9058 17.6053 17.3837 23.1366 17.3837 29.9599C17.3837 31.6389 16.0358 33 14.373 33H14.2754C12.5587 33 11.1671 31.5948 11.1671 29.8614V25.2887Z',
];
const AIR_WORD_PATHS = [
  'M31.4064 27.8748L38.5872 12.2572H42.4538L49.6566 27.8748H45.9006L44.3761 24.3497H36.444L34.9195 27.8748H31.4064ZM37.6813 21.5162L37.5046 21.9401H43.3155L43.1387 21.5162L40.4211 15.1129L37.6813 21.5162Z',
  'M51.1678 14.6444V12.1679H54.3714V14.6444H51.1678ZM51.1678 27.8748V15.693H54.3714V27.8748H51.1678Z',
  'M56.6255 27.8748V15.693H59.8295V17.9241C60.7572 16.34 62.2155 15.4476 64.1822 15.4476C64.3145 15.4476 64.3809 15.4476 64.4914 15.4699V18.2811C64.1599 18.2365 63.8284 18.2142 63.4969 18.2142C61.9504 18.2142 60.5144 18.8389 59.8295 20.0214V27.8748H56.6255Z',
];

/** The mark on its own, for the collapsed sidebar. Cropped to the mark at the logo's own scale. */
function AirMark() {
  return (
    <svg viewBox="0 6 28 28" fill="currentColor" className="h-7 w-7 shrink-0 text-shell-fg" role="img" aria-label="Air">
      {AIR_MARK_PATHS.map((d) => (
        <path key={d} fillRule="evenodd" clipRule="evenodd" d={d} />
      ))}
    </svg>
  );
}

function AirLogo() {
  return (
    <div className="flex h-8 items-center px-2">
      {/* Pulled left by the artwork's own margin, so the mark lines up with the menu below. */}
      <svg
        viewBox="0 0 66 40"
        fill="currentColor"
        className="-ml-[1.5px] h-10 w-[66px] shrink-0 text-shell-fg"
        role="img"
        aria-label="Air"
      >
        {AIR_MARK_PATHS.map((d) => (
          <path key={d} fillRule="evenodd" clipRule="evenodd" d={d} />
        ))}
        {AIR_WORD_PATHS.map((d) => (
          <path key={d} d={d} />
        ))}
      </svg>
    </div>
  );
}

function VersionOption({
  label,
  selected,
  nested = false,
  onSelect,
}: {
  label: string;
  selected: boolean;
  /** Sits under a group's heading, set in from the versions above it. */
  nested?: boolean;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      onClick={onSelect}
      className={`flex h-7 items-center gap-2 rounded-lg pr-2 text-left text-[13px] transition-colors ${nested ? 'pl-7' : 'pl-2'} ${
        selected ? 'bg-primary/10 font-medium text-primary' : 'text-shell-fg hover:bg-black/5'
      }`}
    >
      <span className="min-w-0 truncate">{label}</span>
      {selected && <Check className="ml-auto h-4 w-4 shrink-0" strokeWidth={1.75} />}
    </button>
  );
}

/**
 * A demo control for Agent 4.2: a day with about 22 decisions instead of 4, to see how the queue
 * holds up. It sits with the version picker because, like the version, it is about the prototype
 * and not something the product would offer.
 */
function BusyDaySwitch() {
  const { on, state, actions } = useAgent();
  // The tour follows one request through the standard day, and the agents hold nothing until they are set up.
  const blocked = !on || state.tutorial.active;
  return (
    <div className="mt-1 flex flex-col gap-1 border-t border-black/10 px-2 pb-1 pt-2">
      <div className="flex items-center gap-2">
        <button
          type="button"
          role="switch"
          id="busy-day-switch"
          aria-checked={state.busyDay}
          aria-describedby="busy-day-hint"
          disabled={blocked}
          onClick={() => actions.setBusyDay(!state.busyDay)}
          className="flex h-6 w-9 shrink-0 items-center rounded-full disabled:cursor-not-allowed disabled:opacity-50"
        >
          <span className={`relative h-5 w-9 rounded-full ${state.busyDay ? 'bg-primary' : 'bg-black/45'}`}>
            <span className={`absolute top-0.5 size-4 rounded-full bg-white shadow ${state.busyDay ? 'left-[18px]' : 'left-0.5'}`} />
          </span>
        </button>
        <label htmlFor="busy-day-switch" className={`text-[13px] text-shell-fg ${blocked ? '' : 'cursor-pointer'}`}>
          Busy day (22 decisions)
        </label>
      </div>
      <p id="busy-day-hint" className="text-xs leading-4 text-shell-fg-muted">
        {blocked
          ? 'Turn the agents on and finish the tour to use this.'
          : state.busyDay
            ? 'On. 18 more authorizations need you in Agent 4.2.'
            : 'Adds 18 authorizations that need you to Agent 4.2.'}
      </p>
    </div>
  );
}

function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/);
  return ((parts[0]?.[0] ?? '') + (parts.length > 1 ? parts.at(-1)![0] : '')).toUpperCase();
}

/**
 * Who is signed in. Agent 4.2 greets Jaime and lists Jaime's work under Mine, so the avatar is
 * Jaime's there. The other versions keep the initials they have always shown.
 */
function UserAvatar() {
  const { version } = usePrototypeVersion();
  const signedIn = hasReviewFixes(version);
  return (
    <div
      title={signedIn ? `Signed in as ${ME}` : undefined}
      className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary font-semibold text-white ${
        signedIn ? 'text-[12px]' : 'text-[11px]'
      }`}
    >
      {signedIn ? initialsOf(ME) : 'RI'}
    </div>
  );
}

/** Agent 6.2 only: which of its dashboards is showing. It sits above the version picker and is gone on every other version. */
function DashboardVersionPicker() {
  const { dashboard, setDashboard } = usePrototypeVersion();
  const [open, setOpen] = useState(false);
  const current = DASHBOARD_VERSIONS.find((entry) => entry.id === dashboard) ?? DASHBOARD_VERSIONS[0];

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open]);

  return (
    <div className="pb-1.5">
      <button
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen(true)}
        title={current.about}
        className="flex h-7 w-full min-w-0 items-center gap-2 rounded-lg border border-black/15 bg-white px-2 text-[12px] text-shell-fg transition-colors hover:bg-black/5"
      >
        <span className="truncate font-medium">{current.label}</span>
        <ChevronUp className="ml-auto h-3.5 w-3.5 shrink-0 text-shell-fg-subtle" strokeWidth={1.75} />
      </button>

      {open && (
        <div className="fixed inset-0 z-50" onClick={() => setOpen(false)}>
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Dashboard version"
            onClick={(event) => event.stopPropagation()}
            className="absolute bottom-[120px] left-2 flex max-h-[calc(100vh-136px)] w-[224px] flex-col overflow-y-auto overscroll-contain rounded-xl border border-black/10 bg-white p-1.5 shadow-lg"
          >
            <div className="px-2 pb-1 pt-1 text-[11px] font-medium text-shell-fg-subtle">Agent 6.2 dashboard</div>
            <div role="radiogroup" aria-label="Dashboard version" className="flex flex-col gap-0.5">
              {DASHBOARD_VERSIONS.map((entry) => (
                <VersionOption
                  key={entry.id}
                  label={entry.label}
                  selected={entry.id === dashboard}
                  onSelect={() => {
                    setDashboard(entry.id);
                    setOpen(false);
                  }}
                />
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function PrototypeVersionPicker() {
  const { version, setVersion } = usePrototypeVersion();
  const [open, setOpen] = useState(false);
  // A group opens with the picker when the version in use is inside it, and stays as it was left otherwise.
  const [openGroups, setOpenGroups] = useState<string[]>(() =>
    VERSION_GROUPS.filter((group) => group.versions.some((entry) => entry.id === version)).map((group) => group.name),
  );
  const pick = (next: PrototypeVersion) => {
    setVersion(next);
    setOpen(false);
  };
  // The button names a version the way the picker lists it.
  const group = VERSION_GROUPS.find((entry) => entry.versions.some((item) => item.id === version));
  const label =
    UNGROUPED_VERSIONS.find((item) => item.id === version)?.label ?? group?.versions.find((item) => item.id === version)?.label ?? version;

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open]);

  return (
    <div className="pb-2">
      {hasSplitDashboard(version) && <DashboardVersionPicker />}
      <div className="flex gap-1.5">
        <button
          type="button"
          aria-haspopup="dialog"
          aria-expanded={open}
          onClick={() => setOpen(true)}
          className="flex h-7 min-w-0 flex-1 items-center gap-2 rounded-lg border border-black/15 bg-white px-2 text-[12px] text-shell-fg transition-colors hover:bg-black/5"
        >
          <span className="truncate font-medium">{label}</span>
          <ChevronUp className="ml-auto h-3.5 w-3.5 shrink-0 text-shell-fg-subtle" strokeWidth={1.75} />
        </button>
        {/* Every page load clears the prototype's stored work (see resetOnLoad.ts), so a reload is a restart. */}
        <button
          type="button"
          onClick={() => window.location.reload()}
          title="Restart the prototype from scratch"
          aria-label="Restart the prototype from scratch"
          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-black/15 bg-white text-shell-fg-subtle transition-colors hover:bg-black/5 hover:text-shell-fg"
        >
          <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.75} />
        </button>
      </div>

      {open && (
        <div className="fixed inset-0 z-50" onClick={() => setOpen(false)}>
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Prototype version"
            onClick={(event) => event.stopPropagation()}
            className="absolute bottom-[60px] left-2 flex max-h-[calc(100vh-76px)] w-[224px] flex-col overflow-y-auto overscroll-contain rounded-xl border border-black/10 bg-white p-1.5 shadow-lg"
          >
            <div className="px-2 pb-1 pt-1 text-[11px] font-medium text-shell-fg-subtle">
              Prototype version
            </div>
            <div role="radiogroup" aria-label="Prototype version" className="flex flex-col gap-0.5">
              {UNGROUPED_VERSIONS.map((entry) => (
                <VersionOption key={entry.id} label={entry.label} selected={entry.id === version} onSelect={() => pick(entry.id)} />
              ))}
              {VERSION_GROUPS.map((group) => {
                const expanded = openGroups.includes(group.name);
                const holdsCurrent = group.versions.some((entry) => entry.id === version);
                return (
                  <div
                    key={group.name}
                    role="group"
                    aria-label={group.name}
                    className="mt-1 flex flex-col gap-0.5 border-t border-black/10 pt-1"
                  >
                    <button
                      type="button"
                      aria-expanded={expanded}
                      onClick={() =>
                        setOpenGroups((before) =>
                          expanded ? before.filter((name) => name !== group.name) : [...before, group.name],
                        )
                      }
                      className={`flex h-7 items-center gap-1 rounded-lg px-1.5 text-left text-[13px] transition-colors hover:bg-black/5 ${
                        holdsCurrent && !expanded ? 'font-medium text-primary' : 'text-shell-fg'
                      }`}
                    >
                      <ChevronRight
                        className={`h-3.5 w-3.5 shrink-0 text-shell-fg-subtle transition-transform ${expanded ? 'rotate-90' : ''}`}
                        strokeWidth={1.75}
                      />
                      <span className="min-w-0 truncate">{group.name}</span>
                    </button>
                    {expanded &&
                      group.versions.map((entry) => (
                        <VersionOption
                          key={entry.id}
                          nested
                          label={entry.label}
                          selected={entry.id === version}
                          onSelect={() => pick(entry.id)}
                        />
                      ))}
                  </div>
                );
              })}
            </div>
            {hasReviewFixes(version) && <BusyDaySwitch />}
          </div>
        </div>
      )}
    </div>
  );
}

function NavButton({
  item,
  isActive,
  onSelect,
  showIcon = true,
}: {
  item: NavItem;
  isActive: boolean;
  onSelect: () => void;
  showIcon?: boolean;
}) {
  return (
    <button
      onClick={onSelect}
      className={`flex items-center gap-2 h-7 px-2 rounded-lg text-left transition-colors ${
        isActive
          ? 'bg-primary/10 text-primary'
          : 'text-shell-fg-muted hover:bg-black/5 hover:text-shell-fg'
      }`}
    >
      {showIcon && item.icon && (
        <item.icon
          className={`w-4 h-4 shrink-0 ${isActive ? 'text-primary' : 'text-shell-fg-subtle'}`}
          strokeWidth={1.75}
        />
      )}
      <span className={`text-[13px] truncate ${isActive ? 'font-medium' : ''}`}>{item.label}</span>
    </button>
  );
}

interface SidebarProps {
  collapsed: boolean;
  activePage: string;
  onPageChange: (page: string) => void;
  onExpand?: () => void;
}

export default function Sidebar({ collapsed, activePage, onPageChange, onExpand }: SidebarProps) {
  const [collapsedGroups, setCollapsedGroups] = useState<Set<string>>(new Set());
  const agent = useAgent();

  const toggleGroup = (label: string) => {
    setCollapsedGroups((prev) => {
      const next = new Set(prev);
      if (next.has(label)) next.delete(label);
      else next.add(label);
      return next;
    });
  };

  const isItemActive = (item: NavItem) =>
    item.page ? activePage === item.page : activePage === item.label;

  const selectItem = (item: NavItem) => onPageChange(item.page ?? item.label);

  if (collapsed) {
    const railItems = [...topLevelItems, ...navGroups.flatMap((g) => g.items)].filter(
      (item): item is NavItem & { icon: IconType } => !!item.icon,
    );
    return (
      <aside className="flex flex-col w-14 h-full bg-shell shrink-0">
        <button
          onClick={() => onExpand?.()}
          title="Expand sidebar"
          className="flex items-center justify-center h-8 mx-2 mt-2 rounded-lg hover:bg-black/5 transition-colors"
        >
          <AirMark />
        </button>
        <nav className="flex flex-col gap-0.5 px-2 mt-4 overflow-y-auto">
          {railItems.map((item) => {
            const active = isItemActive(item);
            return (
              <button
                key={item.label}
                title={item.label}
                onClick={() => selectItem(item)}
                className={`flex items-center justify-center h-7 rounded-lg transition-colors ${
                  active ? 'bg-primary/10 text-primary' : 'text-shell-fg-subtle hover:bg-black/5'
                }`}
              >
                <item.icon className="w-4 h-4" strokeWidth={1.75} />
              </button>
            );
          })}
        </nav>
        <div className="mt-auto px-2 pb-2">
          <div className="border-t border-black/10 pt-2 flex flex-col items-center gap-1">
            <UserAvatar />
            <button className="flex items-center justify-center w-7 h-7 rounded-lg text-shell-fg-subtle hover:bg-black/5 transition-colors">
              <Settings className="w-4 h-4" strokeWidth={1.75} />
            </button>
          </div>
        </div>
      </aside>
    );
  }

  return (
    <aside className="flex flex-col w-[200px] h-full bg-shell shrink-0">
      <div className="px-2 pt-2">
        <AirLogo />
      </div>

      <nav className="flex flex-col px-2 mt-4 min-h-0 overflow-y-auto">
        <div className="flex flex-col gap-0.5 pb-3">
          {topLevelItems.map((item) => (
            <NavButton
              key={item.label}
              item={item}
              isActive={isItemActive(item)}
              onSelect={() => selectItem(item)}
            />
          ))}
        </div>

        {navGroups.map((group) => {
          const isOpen = !collapsedGroups.has(group.label);
          const Chevron = isOpen ? ChevronUp : ChevronDown;
          return (
            <div key={group.label} className="flex flex-col pb-3">
              <button
                onClick={() => toggleGroup(group.label)}
                className="flex items-center gap-2 h-7 px-2 rounded-lg hover:bg-black/5 transition-colors"
              >
                <Circle className="w-4 h-4 shrink-0 text-shell-fg-subtle" strokeWidth={1.75} />
                <span className="text-[13px] font-medium text-shell-fg truncate">{group.label}</span>
                <Chevron
                  className="w-3.5 h-3.5 shrink-0 ml-auto text-shell-fg-subtle"
                  strokeWidth={1.75}
                />
              </button>

              {isOpen && (
                <div className="flex">
                  <div className="w-[9px] shrink-0 flex">
                    <div className="w-px ml-1 bg-black/10" />
                  </div>
                  <div className="flex flex-col gap-0.5 flex-1 min-w-0">
                    {group.items.map((item) => (
                      <NavButton
                        key={item.label}
                        item={item}
                        isActive={isItemActive(item)}
                        onSelect={() => selectItem(item)}
                        showIcon={!group.textOnly}
                      />
                    ))}
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </nav>

      <div className="mt-auto px-2 pb-2">
        <PrototypeVersionPicker />
        <div className="border-t border-black/10 pt-2 flex items-center gap-2">
          <UserAvatar />
          <button
            title="Settings"
            className="flex items-center justify-center w-7 h-7 rounded-lg text-shell-fg-subtle hover:bg-black/5 transition-colors"
          >
            <Settings className="w-4 h-4" strokeWidth={1.75} />
          </button>
          <button
            title={agent.enabled ? 'Replay the agent tutorial' : 'Help'}
            // Help only has something to show in the Agent version.
            onClick={agent.enabled ? agent.actions.startTutorial : undefined}
            className="flex items-center justify-center w-7 h-7 rounded-lg text-shell-fg-subtle hover:bg-black/5 transition-colors ml-auto"
          >
            <CircleHelp className="w-4 h-4" strokeWidth={1.75} />
          </button>
        </div>
      </div>
    </aside>
  );
}
