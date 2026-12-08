import { useEffect, useMemo, useReducer, useRef, type ReactNode } from 'react';
import {
  agentsLookAhead,
  hasAgentCasePage,
  hasAgentsHome,
  hasFullDay,
  hasOneAgent,
  hasQueueHome,
  hasReviewFixes,
  isAgent7,
  isAgentEdition,
  usePrototypeVersion,
} from '../prototypeVersion';
import type { TaskRow } from '../tasks';
import {
  AGENT_TASK_EVENT,
  AgentContext,
  agentReducer,
  caseTimerDelay,
  caseTimerKey,
  initialAgentState,
  saveSetup,
  sendsUnreviewed,
  type AgentActions,
} from './agentStore';
import { stageInfo } from '../agent3/model';
import { AGENT_NAMES, authDate } from './scripts';
import { oneAgentName } from './voice';

const SMS_REPLY_DELAY = 4500;
const TOAST_DURATION = 8000;

let uidCounter = 0;
function uid(): string {
  uidCounter += 1;
  return `${Date.now().toString(36)}-${uidCounter}`;
}

function nowIso(): string {
  return new Date().toISOString();
}

export function AgentProvider({ children }: { children: ReactNode }) {
  const { version } = usePrototypeVersion();
  const enabled = isAgentEdition(version);
  // Agent 2 and later show the agent's browser, so portal sessions move at a speed a person can follow.
  const paced = hasAgentCasePage(version);
  const [state, dispatch] = useReducer(agentReducer, undefined, initialAgentState);
  const on = enabled && state.setup.complete;
  const levels = hasAgentCasePage(version);
  // Agent 4's agents look ahead and finish steps that need no judgment. So do the redesigned versions' agents.
  const proactive = agentsLookAhead(version);
  // Agent 4 and Agent 5 show a request in a list, with no browser beside it to watch a submission in.
  // The Agent 7 versions work a request from their home as well, and have a welcome of their own instead of the tour.
  const ownHome = isAgent7(version);
  // Agent 6.1's queue works a request beside the list, with no browser there either.
  const listed = proactive || hasAgentsHome(version) || ownHome || hasQueueHome(version);
  // Where there is one agent, what it hands to other people carries its one name.
  const signedAs = hasOneAgent(version) ? oneAgentName(version) : undefined;
  // The tutorial teaches review and approval, so it always runs at level 2.
  const level = levels && !state.tutorial.active ? state.setup.level : 2;

  useEffect(() => {
    saveSetup(state.setup);
  }, [state.setup]);

  // The busy day is Agent 4.2's. Its extra requests leave with it, so every other version has the day it always had.
  // Agent 6 always has the fuller one, once the agents are on and the tour, which follows the standard day, is over.
  const fullDay = hasFullDay(version);
  const busyElsewhere = state.busyDay && (fullDay ? state.tutorial.active : !hasReviewFixes(version) || state.busyFull);
  const wantsFullDay = fullDay && on && !state.tutorial.active && !(state.busyDay && state.busyFull);
  useEffect(() => {
    if (busyElsewhere) dispatch({ type: 'demo/busy-day', on: false });
    else if (wantsFullDay) dispatch({ type: 'demo/busy-day', on: true, full: true });
  }, [busyElsewhere, wantsFullDay]);

  // First visit to the Agent version walks the authorizer through setup. The tour follows Agent 6's pages,
  // so the Agent 7 versions, which have none of them, start from their own welcome instead.
  useEffect(() => {
    if (enabled && !ownHome && !state.setup.tutorialSeen && !state.tutorial.active) {
      dispatch({ type: 'tutorial/start' });
    }
  }, [enabled, ownHome, state.setup.tutorialSeen, state.tutorial.active]);
  useEffect(() => {
    if (ownHome && state.tutorial.active) dispatch({ type: 'tutorial/end' });
  }, [ownHome, state.tutorial.active]);

  // Every wait in the flow (drafting, portal steps, the payer's reply, a patient's text back,
  // a toast on screen) is one timer keyed to the state it belongs to.
  const timers = useRef(new Map<string, number>());
  useEffect(() => {
    const wanted = new Set<string>();
    const schedule = (key: string, delay: number, fire: () => void) => {
      wanted.add(key);
      if (timers.current.has(key)) return;
      const handle = window.setTimeout(() => {
        timers.current.delete(key);
        fire();
      }, delay);
      timers.current.set(key, handle);
    };

    for (const agentCase of Object.values(state.cases)) {
      const key = caseTimerKey(agentCase, on && sendsUnreviewed(agentCase, level, state.setup, proactive));
      if (!key) continue;
      schedule(`case:${key}`, caseTimerDelay(agentCase), () =>
        dispatch({
          type: 'case/tick',
          recordId: agentCase.recordId,
          key,
          level,
          // With no browser on the page to watch, a submission Autopilot starts runs at full speed.
          paced: paced && !listed,
          now: nowIso(),
          uid: uid(),
        }),
      );
    }
    for (const [threadId, sentAt] of Object.entries(state.smsPending)) {
      const key = `${threadId}:${sentAt}`;
      schedule(`sms:${key}`, SMS_REPLY_DELAY, () =>
        // On Assist nothing reaches the tracker without a person, so the move waits for one there.
        dispatch({ type: 'sms/reply', threadId, key, auto: proactive && level >= 2, now: nowIso(), uid: uid() }),
      );
    }
    for (const toast of state.toasts) {
      schedule(`toast:${toast.id}`, TOAST_DURATION, () => dispatch({ type: 'toast/dismiss', id: toast.id }));
    }

    for (const [key, handle] of timers.current) {
      if (wanted.has(key)) continue;
      window.clearTimeout(handle);
      timers.current.delete(key);
    }
  }, [state.cases, state.smsPending, state.toasts, state.setup, on, level, paced, proactive, listed]);

  useEffect(() => {
    const pending = timers.current;
    return () => {
      for (const handle of pending.values()) window.clearTimeout(handle);
      pending.clear();
    };
  }, []);

  // Missing documentation and peer-to-peer calls go to the right person through Tasks.
  const sentTasks = useRef(new Set<string>());
  useEffect(() => {
    if (!on) return;
    for (const agentCase of Object.values(state.cases)) {
      // A request can carry the agent's own task and one the authorizer asked it to route.
      for (const task of [agentCase.task, agentCase.sideTask]) {
        if (!task || sentTasks.current.has(task.id)) continue;
        sentTasks.current.add(task.id);
        const row: TaskRow = {
          id: task.id,
          name: task.name,
          assignedTo: task.assignedTo,
          assigneeKind: 'person',
          assignedBy: signedAs ?? AGENT_NAMES[stageInfo(agentCase.stage).agent],
          patient: agentCase.snapshot.patientName,
          priority: 'High',
          status: 'Not Started',
          dueDate: authDate(3),
          type: 'Need Prior Authorization',
          fax: '',
          attachment: '',
          uploadedFile: false,
        };
        window.dispatchEvent(new CustomEvent(AGENT_TASK_EVENT, { detail: row }));
      }
    }
  }, [on, signedAs, state.cases]);

  const actions = useMemo<AgentActions>(
    () => ({
      patchSetup: (patch) => dispatch({ type: 'setup/patch', patch }),
      openSetup: (step = 0, agent) => dispatch({ type: 'setup/open', step, agent }),
      setSetupStep: (step) => dispatch({ type: 'setup/step', step }),
      closeSetup: () => dispatch({ type: 'setup/close' }),
      startTutorial: () => dispatch({ type: 'tutorial/start' }),
      setTutorialStep: (step) => dispatch({ type: 'tutorial/step', step }),
      endTutorial: () => dispatch({ type: 'tutorial/end' }),
      setBusyDay: (on) => dispatch({ type: 'demo/busy-day', on }),
      ensureCases: (records) => dispatch({ type: 'cases/ensure', records, now: nowIso() }),
      observeVisits: (visits) => dispatch({ type: 'cases/observe', visits }),
      approve: (recordId, options) =>
        dispatch({
          type: 'case/approve',
          recordId,
          paced: options?.paced ?? paced,
          memberId: options?.memberId,
          answer: options?.answer,
          now: nowIso(),
          uid: uid(),
        }),
      extend: (recordId, request, options) =>
        dispatch({
          type: 'case/extend',
          recordId,
          request,
          pending: options.pending === true,
          said: options.said,
          now: nowIso(),
          uid: uid(),
        }),
      delegate: (recordId, order) =>
        dispatch({
          type: 'case/delegate',
          recordId,
          said: order.said,
          did: order.did,
          note: order.note,
          recordNote: order.recordNote,
          task: order.task,
          live: order.live === true,
          now: nowIso(),
          uid: uid(),
        }),
      markSubmitted: (recordId, reference) =>
        dispatch({ type: 'case/mark-submitted', recordId, reference, now: nowIso(), uid: uid() }),
      confirmUpdate: (recordId) => dispatch({ type: 'case/confirm-update', recordId, now: nowIso(), uid: uid() }),
      simulateReply: (recordId) =>
        dispatch({ type: 'case/payer-reply', recordId, level, now: nowIso(), uid: uid() }),
      fixMemberId: (recordId, memberId) =>
        dispatch({ type: 'case/fix-member', recordId, memberId, now: nowIso(), uid: uid() }),
      askFrontDesk: (recordId) => dispatch({ type: 'case/ask-front-desk', recordId, now: nowIso(), uid: uid() }),
      answerQuestion: (recordId, answer) =>
        dispatch({ type: 'case/answer-question', recordId, answer, now: nowIso(), uid: uid() }),
      submitNotCollected: (recordId) => dispatch({ type: 'case/not-collected', recordId, now: nowIso(), uid: uid() }),
      askProvider: (recordId) => dispatch({ type: 'case/ask-provider', recordId, now: nowIso(), uid: uid() }),
      sendBack: (recordId, note) => dispatch({ type: 'case/send-back', recordId, note, now: nowIso(), uid: uid() }),
      editDraft: (recordId, edits) => dispatch({ type: 'case/edit-draft', recordId, edits, now: nowIso(), uid: uid() }),
      reorderPacket: (recordId, packet) => dispatch({ type: 'case/reorder-packet', recordId, packet, now: nowIso(), uid: uid() }),
      correctReading: (target, fields) =>
        dispatch({ type: 'read/correct', messageId: target.messageId, recordId: target.recordId, fields, now: nowIso(), uid: uid() }),
      sendChat: (recordId, text, files) =>
        dispatch({ type: 'case/chat', recordId, text, files, now: nowIso(), uid: uid() }),
      completeTask: (recordId) => dispatch({ type: 'case/task-done', recordId, now: nowIso(), uid: uid() }),
      chooseDenialPath: (recordId, choice) =>
        dispatch({ type: 'case/denial-choice', recordId, choice, now: nowIso(), uid: uid() }),
      markReadyToSchedule: (recordId) =>
        dispatch({ type: 'case/ready-to-schedule', recordId, now: nowIso(), uid: uid() }),
      openComm: (channel, target) =>
        dispatch({ type: 'comm/open', channel, messageId: target?.messageId, threadId: target?.threadId }),
      openSource: (messageId) => dispatch({ type: 'comm/open-source', messageId }),
      closeComm: () => dispatch({ type: 'comm/close' }),
      selectMessage: (messageId) => dispatch({ type: 'comm/select', messageId }),
      selectThread: (threadId) => dispatch({ type: 'comm/thread', threadId }),
      sendSms: (threadId, text) => dispatch({ type: 'sms/send', threadId, text, now: nowIso(), uid: uid() }),
      focusRecord: (recordId) => dispatch({ type: 'focus/record', recordId }),
      consumeFocus: () => dispatch({ type: 'focus/consume' }),
      setOpenRecord: (recordId) => dispatch({ type: 'record/open', recordId }),
      setFilter: (bucket) => dispatch({ type: 'filter/set', bucket }),
      dismissToast: (id) => dispatch({ type: 'toast/dismiss', id }),
    }),
    [paced, level],
  );

  const value = useMemo(
    () => ({ enabled, on, level, levels, proactive, state, actions }),
    [enabled, on, level, levels, proactive, state, actions],
  );

  return <AgentContext.Provider value={value}>{children}</AgentContext.Provider>;
}
