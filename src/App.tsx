import { lazy, Suspense, useState, useCallback, useEffect, useMemo, useRef } from 'react';
import Sidebar from './components/Sidebar';
import Header from './components/Header';
import Scorecards from './components/Scorecards';
import Toolbar from './components/Toolbar';
import { applyFilters, countActiveFilters, EMPTY_FILTERS } from './components/FilterPanel';
import type { Filters } from './components/FilterPanel';
import AuthTable from './components/AuthTable';
import BulkActions from './components/BulkActions';
import Pagination from './components/Pagination';
import NotesModal from './components/NotesModal';
import CreateAuthDrawer, {
  OPEN_CREATE_AUTH_EVENT,
  authRecordFromForm,
} from './components/CreateAuthDrawer';
import type { CreateAuthForm, OpenCreateAuthDetail } from './components/CreateAuthDrawer';
import AuthDetailPanel from './components/AuthDetailPanel';
import PriorAuthTracker2 from './components/PriorAuthTracker2';
import TasksPage from './components/TasksPage';
import { mockAuthRecords } from './data';
import { withDerivedStatus } from './lifecycle';
import type { AuthRecord, AuthState, TimelineEntry } from './types';
import { migrateAuthState } from './types';
import { INITIAL_TASKS, tasksFromAuthAssignment, type TaskRow } from './tasks';
import { AGENT_TASK_EVENT, useAgent } from './agent/agentStore';
import { CommButton, CommPanel } from './agent/CommBar';
import AthelasPanel from './components/AthelasPanel';
import AgentSetupModal from './agent/AgentSetupModal';
import AgentTutorial from './agent/AgentTutorial';
import AgentToasts from './agent/AgentToasts';

const TRACKER_PAGE = 'Prior Auth Tracker 2';

const PatientChartPage = lazy(async () => {
  const { PatientChartPage: Page } = await import('@visit-note/patient-chart');
  return { default: Page };
});

const OrdersPage = lazy(async () => {
  const { OrdersPage: Page } = await import('@visit-note/patient-chart');
  return { default: Page };
});

// Snapshot of the appointment-detail prototype, embedded in the Visits frame.
const VisitsPage = lazy(() => import('./visits/VisitsPage'));

// Snapshot of the charge-capture prototype's preferences area.
const PreferencesPage = lazy(() => import('./preferences/PreferencesPage'));

const ORDER_AUTHORIZATIONS_EVENT = 'patient-chart:order-authorizations';
const AUTH_SERVICE_UNITS_EVENT = 'patient-chart:auth-service-units';
const ORDER_AUTH_STATE_EVENT = 'patient-chart:order-auth-state';
const ORDER_AUTH_STORAGE_KEY = 'prior-auth:order-records';
const PATIENT_AUTH_NUMBERS_KEY = 'prior-auth:patient-auth-numbers';
export const PATIENT_AUTH_NUMBERS_EVENT = 'prior-auth:patient-auth-numbers';
const AUTH_TIMELINE_KEY = 'prior-auth:auth-timelines';
const AUTH_TIMELINE_EVENT = 'prior-auth:auth-timelines';
const NOTE_ORDERS_STORAGE_KEY = 'patient-chart:note-orders';

function publishPatientAuthNumbers(records: AuthRecord[]) {
  const byPatient: Record<string, string[]> = {};
  for (const record of records) {
    const number = record.authNumber?.trim();
    if (!number) continue;
    const name = record.patient.name;
    const existing = byPatient[name] ?? [];
    if (!existing.includes(number)) existing.push(number);
    byPatient[name] = existing;
  }
  try {
    window.localStorage.setItem(PATIENT_AUTH_NUMBERS_KEY, JSON.stringify(byPatient));
  } catch {
    // Storage can be unavailable in private browsing; the live event still updates an open drawer.
  }
  window.dispatchEvent(new CustomEvent(PATIENT_AUTH_NUMBERS_EVENT, { detail: byPatient }));
}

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

function tagsChosenByUser(record: AuthRecord): boolean {
  return (record.timeline ?? []).some(
    (entry) => entry.action.kind === 'detail_changed' && entry.action.field === 'Tags',
  );
}

// Visit-note authorizations start with no tag. A tag that was only the old automatic
// default is dropped unless someone chose it and saved.
function tagsForOrderAuth(previous: AuthRecord | undefined): string[] {
  if (!previous?.tags?.length) return [];
  const automaticOnly =
    previous.tags.length === 1 &&
    previous.tags[0] === 'ORDER AUTHORIZATION' &&
    !tagsChosenByUser(previous);
  return automaticOnly ? [] : previous.tags;
}

// No backend in the prototype, so order-driven rows persist across refreshes locally.
function loadStoredOrderAuthRecords(): AuthRecord[] {
  try {
    const raw = window.localStorage.getItem(ORDER_AUTH_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : null;
    return Array.isArray(parsed)
      ? (parsed as AuthRecord[]).map((record) => ({
          ...record,
          // Every prototype patient shares one synthetic birth date; rows saved before it changed catch up here.
          patient: { ...record.patient, dob: '01/14/1986' },
          state: migrateAuthState(record.state),
          tags: tagsForOrderAuth(record),
          serviceUnitsCompleted: (record.serviceUnitsCompleted ?? 0) + (record.serviceUnitsScheduled ?? 0),
          serviceUnitsScheduled: 0,
        }))
      : [];
  } catch {
    return [];
  }
}

function patchNoteOrders(
  orderIds: string[],
  patch: {
    status?: AuthState;
    insurance?: string;
    authNumber?: string;
    startDate?: string;
    endDate?: string;
    authNotes?: string;
  },
) {
  try {
    const raw = window.localStorage.getItem(NOTE_ORDERS_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : null;
    if (!Array.isArray(parsed)) return;
    const ids = new Set(orderIds);
    const next = parsed.map((order: { id?: string }) =>
      order.id && ids.has(order.id) ? { ...order, ...patch } : order,
    );
    window.localStorage.setItem(NOTE_ORDERS_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Storage can be unavailable in private browsing; the live event still updates an open note.
  }
}

function publishOrderAuthState(record: AuthRecord) {
  const orderIds = (record.orderCpts ?? []).map((order) => order.orderId).filter(Boolean);
  if (orderIds.length === 0) return;
  patchNoteOrders(orderIds, {
    status: record.state,
    insurance: record.payer.name,
    authNumber: record.authNumber,
    startDate: record.startDate,
    endDate: record.endDate,
    authNotes: record.authNotes ?? '',
  });
  window.dispatchEvent(
    new CustomEvent(ORDER_AUTH_STATE_EVENT, {
      detail: {
        orderIds,
        state: record.state,
        insurance: record.payer.name,
        authNumber: record.authNumber,
        startDate: record.startDate,
        endDate: record.endDate,
        authNotes: record.authNotes ?? '',
        timeline: record.timeline ?? [],
      },
    }),
  );
}

type OrderAuthorizationEventDetail = {
  source?: string;
  visitNoteId?: string;
  groups: Array<{
    id: string;
    patient: {
      name: string;
      dob: string;
      mrn: string;
      insurance: string;
    };
    provider: string;
    facility?: string;
    caseName?: string;
    assignedTo?: string;
    authNumber?: string;
    startDate?: string;
    endDate?: string;
    authNotes?: string;
    customOrder?: AuthRecord['customOrder'];
    orders: Array<{
      id: string;
      title: string;
      code: string;
      trackingType: 'Units';
      units: string;
      details?: Array<{
        label: string;
        value: string;
      }>;
    }>;
  }>;
};

export default function App() {
  const [storedRecords, setRecords] = useState<AuthRecord[]>(mockAuthRecords);
  const records = useMemo(() => storedRecords.map(withDerivedStatus), [storedRecords]);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [expandedPatients, setExpandedPatients] = useState<Set<string>>(new Set());
  const [activeTab, setActiveTab] = useState<'pre-certs' | 'referrals'>('pre-certs');
  const [page, setPage] = useState(1);
  const [rowsPerPage, setRowsPerPage] = useState(25);
  const [notesRecordId, setNotesRecordId] = useState<string | null>(null);
  const [createDrawerOpen, setCreateDrawerOpen] = useState(false);
  const [createAuthDefaults, setCreateAuthDefaults] = useState<OpenCreateAuthDetail | undefined>();
  const [filterOpen, setFilterOpen] = useState(false);
  const [filters, setFilters] = useState<Filters>(EMPTY_FILTERS);
  const [detailRecordId, setDetailRecordId] = useState<string | null>(null);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [activePage, setActivePage] = useState('Prior Auth Tracker 2');
  const [orderAuthRecords, setOrderAuthRecords] = useState<AuthRecord[]>(loadStoredOrderAuthRecords);

  useEffect(() => {
    setOrderAuthRecords((current) => {
      let changed = false;
      const next = current.map((record) => {
        const tags = tagsForOrderAuth(record);
        const scheduled = record.serviceUnitsScheduled ?? 0;
        const tagsSame = tags.length === record.tags.length && tags.every((tag, index) => tag === record.tags[index]);
        if (tagsSame && scheduled === 0) return record;
        changed = true;
        return {
          ...record,
          tags,
          serviceUnitsCompleted: (record.serviceUnitsCompleted ?? 0) + scheduled,
          serviceUnitsScheduled: 0,
        };
      });
      return changed ? next : current;
    });
  }, []);
  const [tasks, setTasks] = useState<TaskRow[]>(INITIAL_TASKS);
  const [detailHeaderInfo, setDetailHeaderInfo] = useState<{ patientName: string; authNumber: string; index: number; total: number } | null>(null);
  const navigateRecordRef = useRef<((dir: 'prev' | 'next') => void) | null>(null);
  const clearSelectionRef = useRef<(() => void) | null>(null);
  const orderAuthRecordsRef = useRef(orderAuthRecords);
  orderAuthRecordsRef.current = orderAuthRecords;

  const addAuthAssignmentTasks = useCallback((
    record: Pick<AuthRecord, 'id' | 'patient' | 'authNumber'>,
    previousAssignedTo: string,
    nextAssignedTo: string,
    taskName?: string,
  ) => {
    const created = tasksFromAuthAssignment(record, previousAssignedTo, nextAssignedTo, taskName);
    if (created.length === 0) return;
    setTasks((current) => [...created, ...current]);
  }, []);

  const agent = useAgent();
  const [aiOpen, setAiOpen] = useState(false);
  // Opening the inbox from anywhere (a toast, a source link) takes the right side from the assistant.
  const showAi = aiOpen && !(agent.enabled && agent.state.comm.open);
  const agentFocus = agent.state.focus;
  const tutorialOnTracker = agent.enabled && agent.state.tutorial.active && agent.state.tutorial.step >= 2;

  // Tasks the agent sends to providers land in the same Tasks list as everyone else's.
  useEffect(() => {
    function addAgentTask(event: Event) {
      const task = (event as CustomEvent<TaskRow>).detail;
      if (!task?.id) return;
      setTasks((current) => (current.some((entry) => entry.id === task.id) ? current : [task, ...current]));
    }
    window.addEventListener(AGENT_TASK_EVENT, addAgentTask);
    return () => window.removeEventListener(AGENT_TASK_EVENT, addAgentTask);
  }, []);

  // "Open authorization" links and the tour both need the tracker on screen. Each new request
  // switches pages once, so the authorizer can still navigate away afterwards.
  const trackerRequest: object | string | null = agent.enabled
    ? agentFocus ?? (tutorialOnTracker ? 'tour' : null)
    : null;
  const [seenTrackerRequest, setSeenTrackerRequest] = useState<object | string | null>(null);
  if (trackerRequest !== seenTrackerRequest) {
    setSeenTrackerRequest(trackerRequest);
    if (trackerRequest) setActivePage(TRACKER_PAGE);
  }

  const handleOrderAuthRecordUpdate = useCallback((record: AuthRecord) => {
    if (!record.orderSource) return;
    setOrderAuthRecords((current) =>
      current.map((entry) => (entry.id === record.id ? { ...entry, ...record } : entry)),
    );
    publishOrderAuthState(record);
  }, []);

  useEffect(() => {
    function syncOrderAuthorizations(event: Event) {
      const { groups, source = 'visit-note', visitNoteId } = (event as CustomEvent<OrderAuthorizationEventDetail>).detail;
      const previousRecords = orderAuthRecordsRef.current;
      const sourceRecords: AuthRecord[] = groups.map((group) => {
        const id = `order-auth-${source}-${group.id}`;
        const previous = previousRecords.find((entry) => entry.id === id);
        return {
          id,
          patient: {
            name: group.patient.name,
            dob: group.patient.dob,
            mrn: group.patient.mrn,
          },
          authNumber: group.authNumber || previous?.authNumber || '',
          payer: { name: group.patient.insurance, planId: previous?.payer.planId ?? '' },
          startDate: group.startDate || previous?.startDate || '',
          endDate: group.endDate || previous?.endDate || '',
          visitsAuthorized: previous?.visitsAuthorized ?? 0,
          visitsCompleted: previous?.visitsCompleted ?? 0,
          visitsScheduled: previous?.visitsScheduled ?? 0,
          state: previous?.state ?? 'Needs Authorization',
          status: previous?.status ?? 'Needs Auth',
          facility: group.facility || previous?.facility || 'MAIN OFFICE',
          provider: group.provider,
          caseName: group.caseName,
          customOrder: group.customOrder ?? previous?.customOrder,
          assignedTo: group.assignedTo?.trim() || previous?.assignedTo || 'Unassigned',
          tags: tagsForOrderAuth(previous),
          notes: previous?.notes ?? [],
          timeline: previous?.timeline,
          authNotes: group.authNotes || previous?.authNotes,
          orderBased: true,
          orderSource: source,
          orderGroupId: group.id,
          visitNoteId: visitNoteId || previous?.visitNoteId,
          orderCpts: group.orders.map((order) => ({
            orderId: order.id,
            orderTitle: order.title,
            code: order.code,
            trackingType: order.trackingType,
            units: order.units,
            details: order.details,
          })),
          approvedUnitEntries: previous?.approvedUnitEntries,
          trackingMode: previous?.trackingMode,
          serviceUnitsScheduled: previous?.serviceUnitsScheduled,
          serviceUnitsCompleted: previous?.serviceUnitsCompleted,
        };
      });
      for (const record of sourceRecords) {
        const previous = previousRecords.find((entry) => entry.id === record.id);
        addAuthAssignmentTasks(record, previous?.assignedTo ?? 'Unassigned', record.assignedTo);
      }
      setOrderAuthRecords((current) => [
        ...current.filter((record) => record.orderSource !== source),
        ...sourceRecords,
      ]);
    }

    window.addEventListener(ORDER_AUTHORIZATIONS_EVENT, syncOrderAuthorizations);
    return () => window.removeEventListener(ORDER_AUTHORIZATIONS_EVENT, syncOrderAuthorizations);
  }, [addAuthAssignmentTasks]);

  useEffect(() => {
    function openCreateAuth(event: Event) {
      const detail = (event as CustomEvent<OpenCreateAuthDetail | undefined>).detail;
      setCreateAuthDefaults(detail ?? undefined);
      setCreateDrawerOpen(true);
    }
    window.addEventListener(OPEN_CREATE_AUTH_EVENT, openCreateAuth);
    return () => window.removeEventListener(OPEN_CREATE_AUTH_EVENT, openCreateAuth);
  }, []);

  useEffect(() => {
    function applyServiceUnits(event: Event) {
      const detail = (event as CustomEvent<{ authId?: string; scheduled?: number; completed?: number }>).detail;
      if (!detail?.authId) return;
      const completed = (detail.completed ?? 0) + (detail.scheduled ?? 0);
      setOrderAuthRecords((current) =>
        current.map((record) =>
          record.id === detail.authId
            ? { ...record, serviceUnitsScheduled: 0, serviceUnitsCompleted: completed }
            : record,
        ),
      );
    }
    window.addEventListener(AUTH_SERVICE_UNITS_EVENT, applyServiceUnits);
    return () => window.removeEventListener(AUTH_SERVICE_UNITS_EVENT, applyServiceUnits);
  }, []);

  useEffect(() => {
    try {
      window.localStorage.setItem(ORDER_AUTH_STORAGE_KEY, JSON.stringify(orderAuthRecords));
    } catch {
      // Storage can be unavailable in private browsing; the tracker still works in memory.
    }
  }, [orderAuthRecords]);

  useEffect(() => {
    publishPatientAuthNumbers([...records, ...orderAuthRecords]);
    publishAuthTimelines([...records, ...orderAuthRecords]);
  }, [records, orderAuthRecords]);

  const filteredRecords = useMemo(() => applyFilters(records, filters), [records, filters]);

  const handleSelectedRecordChange = useCallback((record: AuthRecord | null, index: number, total: number) => {
    setDetailHeaderInfo(record ? { patientName: record.patient.name, authNumber: record.authNumber || '---', index, total } : null);
  }, []);

  const handleRegisterNavigate = useCallback((fn: (dir: 'prev' | 'next') => void) => {
    navigateRecordRef.current = fn;
  }, []);

  const handleRegisterClearSelection = useCallback((fn: () => void) => {
    clearSelectionRef.current = fn;
  }, []);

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

  const handleToggleExpand = useCallback((patientKey: string) => {
    setExpandedPatients((prev) => {
      const next = new Set(prev);
      if (next.has(patientKey)) next.delete(patientKey);
      else next.add(patientKey);
      return next;
    });
  }, []);

  const handleStateChange = useCallback((id: string, state: AuthState) => {
    setRecords((prev) =>
      prev.map((r) => (r.id === id ? { ...r, state } : r))
    );
  }, []);

  const handleClearSelection = useCallback(() => {
    setSelectedIds(new Set());
  }, []);

  const handleBulkAssignOwner = useCallback((owner: string) => {
    setRecords((prev) =>
      prev.map((r) => (selectedIds.has(r.id) ? { ...r, assignedTo: owner } : r))
    );
  }, [selectedIds]);

  const handleBulkChangeState = useCallback((state: AuthState) => {
    setRecords((prev) =>
      prev.map((r) => (selectedIds.has(r.id) ? { ...r, state } : r))
    );
  }, [selectedIds]);

  const handleBulkAddTags = useCallback((tags: string[]) => {
    setRecords((prev) =>
      prev.map((r) => {
        if (!selectedIds.has(r.id)) return r;
        const merged = [...new Set([...r.tags, ...tags])];
        return { ...r, tags: merged };
      })
    );
  }, [selectedIds]);

  const handleBulkAddNote = useCallback((text: string) => {
    setRecords((prev) =>
      prev.map((r) => {
        if (!selectedIds.has(r.id)) return r;
        return {
          ...r,
          notes: [
            ...r.notes,
            { id: `n${Date.now()}-${r.id}`, text, author: 'Adam Smith', timestamp: new Date().toISOString() },
          ],
        };
      })
    );
  }, [selectedIds]);

  const handleBulkArchive = useCallback(() => {
    setRecords((prev) =>
      prev.map((r) => (selectedIds.has(r.id) ? { ...r, state: 'Archived' as AuthState } : r))
    );
    setSelectedIds(new Set());
  }, [selectedIds]);

  const handleBulkDelete = useCallback(() => {
    setRecords((prev) => prev.filter((r) => !selectedIds.has(r.id)));
    setSelectedIds(new Set());
  }, [selectedIds]);

  const handleArchive = useCallback((recordId: string) => {
    setRecords((prev) =>
      prev.map((r) => (r.id === recordId ? { ...r, state: 'Archived' as AuthState } : r))
    );
    if (detailRecordId === recordId) setDetailRecordId(null);
  }, [detailRecordId]);

  const handleAddNote = useCallback((recordId: string, text: string) => {
    const now = new Date().toISOString();
    setRecords((prev) =>
      prev.map((r) => {
        if (r.id !== recordId) return r;
        const entry: TimelineEntry = {
          id: `tl-${Date.now()}`,
          timestamp: now,
          author: 'Adam Smith',
          action: { kind: 'note_added', text },
        };
        return {
          ...r,
          notes: [
            ...r.notes,
            { id: `n${Date.now()}`, text, author: 'Adam Smith', timestamp: now },
          ],
          timeline: [...(r.timeline || []), entry],
        };
      })
    );
  }, []);

  const handleDeleteNote = useCallback((recordId: string, noteId: string) => {
    setRecords((prev) =>
      prev.map((r) => {
        if (r.id !== recordId) return r;
        return { ...r, notes: r.notes.filter((n) => n.id !== noteId) };
      })
    );
  }, []);

  const handleCreateAuth = useCallback((form: CreateAuthForm) => {
    const newRecord: AuthRecord = {
      ...authRecordFromForm(form),
      orderSource: 'create-drawer',
    };
    setRecords((prev) => [newRecord, ...prev]);
    setOrderAuthRecords((prev) => [newRecord, ...prev.filter((record) => record.id !== newRecord.id)]);
  }, []);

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

      const fromAuth = fromRecord.authNumber || '--';
      const fromEntry: TimelineEntry = {
        id: `tl-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        timestamp: now,
        author: 'Adam Smith',
        action: {
          kind: 'appointment_moved',
          apptDateTime: apptDateTime || 'Unknown',
          apptType: type,
          fromAuth,
          toAuth: toAuthNumber,
        },
      };
      const toEntry: TimelineEntry = {
        id: `tl-${Date.now()}-${Math.random().toString(36).slice(2, 6)}r`,
        timestamp: now,
        author: 'Adam Smith',
        action: {
          kind: 'appointment_moved',
          apptDateTime: apptDateTime || 'Unknown',
          apptType: type,
          fromAuth,
          toAuth: toAuthNumber,
        },
      };

      return prev.map((r) => {
        if (r.id === fromRecordId) {
          return {
            ...r,
            ...(type === 'completed'
              ? { visitsCompleted: Math.max(0, r.visitsCompleted - 1) }
              : { visitsScheduled: Math.max(0, r.visitsScheduled - 1) }),
            timeline: [...(r.timeline || []), fromEntry],
          };
        }
        if (r.id === toRecord.id) {
          return {
            ...r,
            ...(type === 'completed'
              ? { visitsCompleted: r.visitsCompleted + 1 }
              : { visitsScheduled: r.visitsScheduled + 1 }),
            timeline: [...(r.timeline || []), toEntry],
          };
        }
        return r;
      });
    });
  }, []);

  const handleDetailChange = useCallback((recordId: string, field: string, from: string, to: string, options?: { silent?: boolean }) => {
    const silent = options?.silent === true;
    const now = new Date().toISOString();
    const entry: TimelineEntry = {
      id: `tl-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      timestamp: now,
      author: 'Adam Smith',
      action: { kind: 'detail_changed', field, from, to },
    };
    setRecords((prev) =>
      prev.map((r) => {
        if (r.id !== recordId) return r;
        const updated = silent ? { ...r } : { ...r, timeline: [...(r.timeline || []), entry] };
        switch (field) {
          case 'Authorization Number': updated.authNumber = to; break;
          case 'Assigned To': updated.assignedTo = to; break;
          case 'Provider': updated.provider = to; break;
          case 'Facility': updated.facility = to; break;
          case 'Start Date': updated.startDate = to; break;
          case 'End Date': updated.endDate = to; break;
          case 'Payer':
          case 'Insurance': updated.payer = { ...r.payer, name: to }; break;
          case 'Tags': updated.tags = to ? [to] : []; break;
          case 'State': updated.state = migrateAuthState(to); break;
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
      })
    );
  }, []);

  const startIdx = (page - 1) * rowsPerPage;
  const paginatedRecords = filteredRecords.slice(startIdx, startIdx + rowsPerPage);
  const notesRecord = notesRecordId ? records.find((r) => r.id === notesRecordId) : null;
  const detailRecord = detailRecordId ? records.find((r) => r.id === detailRecordId) : null;
  const activeFilterCount = countActiveFilters(filters);
  const allOwners = useMemo(() => [...new Set(records.map((r) => r.assignedTo).filter(Boolean))].sort(), [records]);
  const allTags = useMemo(() => [...new Set(records.flatMap((r) => r.tags))].sort(), [records]);

  return (
    <div className="flex h-screen bg-shell overflow-hidden">
      <Sidebar collapsed={!sidebarOpen} activePage={activePage} onPageChange={setActivePage} onExpand={() => setSidebarOpen(true)} />
      <div className="flex flex-col flex-1 min-w-0 h-full">
        <Header
          onToggleSidebar={() => setSidebarOpen((o) => !o)}
          activePage={activePage}
          detailHeaderInfo={activePage === 'Prior Auth Tracker 2' ? detailHeaderInfo : null}
          onNavigateRecord={(dir) => navigateRecordRef.current?.(dir)}
          onBackToTable={() => clearSelectionRef.current?.()}
          actions={agent.enabled ? <CommButton onOpen={() => setAiOpen(false)} /> : null}
          aiOpen={showAi}
          onToggleAi={() => {
            // The inbox and the assistant share the right side, so opening one closes the other.
            if (agent.state.comm.open) agent.actions.closeComm();
            setAiOpen(!showAi);
          }}
        />
        <div className="flex flex-1 min-h-0 pr-2 pb-2">
          {activePage === 'Patients' ? (
            <Suspense
              fallback={
                <main className="flex flex-1 min-w-0 min-h-0 items-center justify-center bg-white border border-black/10 rounded-lg">
                  <p className="text-[13px] text-shell-fg-subtle">Loading patient chart…</p>
                </main>
              }
            >
              <PatientChartPage />
            </Suspense>
          ) : activePage === 'Order Manager' ? (
            <Suspense
              fallback={
                <main className="flex flex-1 min-w-0 min-h-0 items-center justify-center bg-white border border-black/10 rounded-lg">
                  <p className="text-[13px] text-shell-fg-subtle">Loading orders…</p>
                </main>
              }
            >
              <main className="flex flex-1 min-w-0 min-h-0 overflow-hidden rounded-lg border border-black/10 bg-white">
                <OrdersPage siteWide />
              </main>
            </Suspense>
          ) : activePage === 'Visits' ? (
            <Suspense
              fallback={
                <main className="flex flex-1 min-w-0 min-h-0 items-center justify-center bg-white border border-black/10 rounded-lg">
                  <p className="text-[13px] text-shell-fg-subtle">Loading visits…</p>
                </main>
              }
            >
              <main className="flex flex-1 min-w-0 min-h-0 overflow-hidden rounded-lg border border-black/10 bg-white">
                <VisitsPage />
              </main>
            </Suspense>
          ) : activePage === 'Tasks' ? (
            <TasksPage tasks={tasks} onTasksChange={setTasks} />
          ) : activePage === 'Preferences' ? (
            <Suspense
              fallback={
                <main className="flex flex-1 min-w-0 min-h-0 items-center justify-center bg-white border border-black/10 rounded-lg">
                  <p className="text-[13px] text-shell-fg-subtle">Loading preferences…</p>
                </main>
              }
            >
              <main className="flex flex-1 min-w-0 min-h-0 overflow-hidden rounded-lg border border-black/10 bg-white">
                <PreferencesPage />
              </main>
            </Suspense>
          ) : activePage === 'Prior Auth Tracker 2' ? (
            <PriorAuthTracker2
              // Turning the agent on or replaying the tour starts the table from clean records.
              key={agent.on ? `agent-${agent.state.epoch}` : 'standard'}
              orderAuthRecords={orderAuthRecords}
              onAuthorizationAssigned={addAuthAssignmentTasks}
              onOrderAuthRecordUpdate={handleOrderAuthRecordUpdate}
              onSelectedRecordChange={handleSelectedRecordChange}
              registerNavigate={handleRegisterNavigate}
              registerClearSelection={handleRegisterClearSelection}
            />
          ) : activePage !== 'Prior Auth Tracker 1' ? (
            <main className="flex flex-1 min-w-0 min-h-0 items-center justify-center bg-white border border-black/10 rounded-lg">
              <p className="text-[13px] text-shell-fg-subtle">{activePage}</p>
            </main>
          ) : (
          <>
          <main className="flex flex-col flex-1 min-w-0 min-h-0 bg-white relative overflow-hidden transition-all duration-200">
            <Scorecards records={filteredRecords} />
            <Toolbar
              activeTab={activeTab}
              onTabChange={setActiveTab}
              onCreateAuth={() => {
                setCreateAuthDefaults(undefined);
                setCreateDrawerOpen(true);
              }}
              filterOpen={filterOpen}
              onToggleFilter={() => setFilterOpen((o) => !o)}
              activeFilterCount={activeFilterCount}
              records={records}
              filters={filters}
              onFiltersChange={(f) => { setFilters(f); setPage(1); }}
            />
            <AuthTable
              records={paginatedRecords}
              selectedIds={selectedIds}
              onToggleSelect={handleToggleSelect}
              onToggleSelectAll={handleToggleSelectAll}
              expandedPatients={expandedPatients}
              onToggleExpand={handleToggleExpand}
              onStateChange={handleStateChange}
              onNotesClick={setNotesRecordId}
              onRowClick={(id) => setDetailRecordId((prev) => prev === id ? null : id)}
              onArchive={handleArchive}
              activeRecordId={detailRecordId}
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
            <Pagination
              page={page}
              rowsPerPage={rowsPerPage}
              totalRecords={filteredRecords.length}
              onPageChange={setPage}
              onRowsPerPageChange={(rows) => {
                setRowsPerPage(rows);
                setPage(1);
              }}
            />
          </main>

          {!createDrawerOpen && detailRecord && (
            <AuthDetailPanel
              record={detailRecord}
              allRecords={records}
              onClose={() => setDetailRecordId(null)}
              onReassignVisit={handleReassignVisit}
              onDetailChange={handleDetailChange}
              onAddNote={handleAddNote}
              onDeleteNote={handleDeleteNote}
            />
          )}
          </>
          )}
          {agent.enabled && agent.state.comm.open && <CommPanel />}
          {showAi && <AthelasPanel />}
        </div>
      </div>

      {agent.enabled && (
        <>
          <AgentSetupModal />
          <AgentTutorial />
          <AgentToasts />
        </>
      )}

      <CreateAuthDrawer
        open={createDrawerOpen}
        onClose={() => {
          setCreateDrawerOpen(false);
          setCreateAuthDefaults(undefined);
        }}
        onCreate={handleCreateAuth}
        defaults={createAuthDefaults}
      />

      {notesRecord && (
        <NotesModal
          patientName={notesRecord.patient.name}
          authNumber={notesRecord.authNumber}
          notes={notesRecord.notes}
          onAddNote={(text) => handleAddNote(notesRecord.id, text)}
          onDeleteNote={(noteId) => handleDeleteNote(notesRecord.id, noteId)}
          onClose={() => setNotesRecordId(null)}
        />
      )}
    </div>
  );
}
