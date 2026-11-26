import type { AuthRecord } from '../types';
import { clinicalProfile, daysFromToday, memberIdFor, npiFor } from '../cart/clinical';
import { CLINIC, type Portal } from '../agent/scripts';
import { QUESTIONS_LEAD_MS, QUESTION_MS, issueStopsAt, phaseStart, questionsLength, runLength } from '../agent/portalRun';
import type { AgentRun } from '../agent/types';

let replayCounter = 0;

/** Orders replay requests, so whichever recording was asked for last is the one that plays. */
export function nextReplayNonce(): number {
  replayCounter += 1;
  return replayCounter;
}

export type BrowserPage = 'signin' | 'home' | 'member' | 'service' | 'questions' | 'attach' | 'review' | 'done';

export type MemberResult = 'none' | 'searching' | 'match' | 'not_found' | 'mismatch';

interface Flags {
  signingIn: boolean;
  searchBy: 'id' | 'name';
  memberResult: MemberResult;
  picker: boolean;
  picked: number;
  submitting: boolean;
  stopped: boolean;
  /** The portal flagged an unanswered required question. */
  questionError: boolean;
}

export type ScriptAction =
  | { at: number; kind: 'page'; page: BrowserPage }
  | { at: number; kind: 'caption'; text: string; tone?: 'stop' }
  | { at: number; kind: 'point'; target: string }
  | { at: number; kind: 'click'; target: string }
  | { at: number; kind: 'type'; field: string; text: string; duration: number }
  | { at: number; kind: 'set'; patch: Partial<Flags> }
  | { at: number; kind: 'upload'; file: number; duration: number };

export interface BrowserScript {
  actions: ScriptAction[];
  length: number;
  host: string;
  files: string[];
  reference: string;
  /** The portal's error, when the session hits one. */
  error?: string;
  /** The payer's clinical questionnaire. A question without an answer is the one the agent stopped on. */
  questions: Array<{ question: string; answer?: string }>;
  /** Values the portal shows once the agent has found the member. */
  member: { name: string; dob: string; plan: string; foundId?: string; coverageStart?: string };
  /** Chapters for the recording's timeline. */
  marks: Array<{ at: number; label: string; tone?: 'stop' }>;
}

export interface BrowserView extends Flags {
  page: BrowserPage;
  caption: string;
  captionTone?: 'stop';
  cursor: string | null;
  /** When the last click landed, so the ripple can fade out. */
  clickAt: number | null;
  fields: Record<string, string>;
  typing: string | null;
  uploads: number[];
}

const PATHS: Record<BrowserPage, string> = {
  signin: '/login',
  home: '/dashboard',
  member: '/requests/new/member',
  service: '/requests/new/service',
  questions: '/requests/new/clinical-questions',
  attach: '/requests/new/attachments',
  review: '/requests/new/review',
  done: '/requests/',
};

export function browserUrl(script: BrowserScript, page: BrowserPage): string {
  return `${script.host}${PATHS[page]}${page === 'done' ? script.reference : ''}`;
}

export function fileName(label: string): string {
  return `${label.replace(/[\\/:*?"<>|]/g, '-')}.pdf`;
}

/** Every click, keystroke, and upload the agent makes in one portal session, timed from its start. */
export function buildScript(run: AgentRun, record: AuthRecord, portal: Portal): BrowserScript {
  const profile = clinicalProfile(record);
  const [lastName, ...rest] = record.patient.name.split(' ').reverse();
  const firstName = rest.reverse().join(' ');
  const issue = run.issue?.kind === 'member_not_found' ? run.issue : undefined;
  const question = run.issue?.kind === 'clinical_question' ? run.issue : undefined;
  const questions: BrowserScript['questions'] = question
    ? [...question.answered, { question: question.question }]
    : (run.answers ?? []);
  const files = run.packet.map(fileName);
  const actions: ScriptAction[] = [];
  const marks: BrowserScript['marks'] = [];
  const add = (action: ScriptAction) => actions.push(action);
  const mark = (at: number, label: string, tone?: 'stop') => marks.push({ at, label, tone });
  const click = (at: number, target: string) => {
    add({ at: at - 650, kind: 'point', target });
    add({ at, kind: 'click', target });
  };

  mark(0, 'Sign in');
  add({ at: 0, kind: 'page', page: 'signin' });
  add({ at: 0, kind: 'caption', text: `Opening ${portal.name}` });
  add({ at: 600, kind: 'caption', text: "Signing in with the clinic's saved login" });
  click(1100, 'username');
  add({ at: 1150, kind: 'type', field: 'username', text: CLINIC.email, duration: 1000 });
  click(2500, 'password');
  add({ at: 2550, kind: 'type', field: 'password', text: '••••••••••', duration: 600 });
  click(3400, 'signin');
  add({ at: 3420, kind: 'set', patch: { signingIn: true } });
  add({ at: 4200, kind: 'page', page: 'home' });
  add({ at: 4200, kind: 'caption', text: 'Signed in. Starting a new request' });

  const p1 = phaseStart(run, 1);
  mark(p1, 'Member search');
  click(p1, 'new-request');
  add({ at: p1 + 300, kind: 'page', page: 'member' });
  add({ at: p1 + 300, kind: 'caption', text: `Looking up ${record.patient.name}` });
  click(p1 + 900, 'member-id');
  add({ at: p1 + 950, kind: 'type', field: 'memberId', text: run.memberId ?? memberIdFor(record), duration: 800 });
  click(p1 + 2100, 'member-dob');
  add({ at: p1 + 2150, kind: 'type', field: 'dob', text: record.patient.dob, duration: 500 });
  click(p1 + 2900, 'member-search');
  add({ at: p1 + 2920, kind: 'set', patch: { memberResult: 'searching' } });

  if (issue) {
    add({ at: p1 + 3500, kind: 'set', patch: { memberResult: 'not_found' } });
    add({ at: p1 + 3500, kind: 'caption', text: 'No active coverage for that member ID', tone: 'stop' });
    add({ at: p1 + 4400, kind: 'caption', text: 'Trying a search by name and date of birth' });
    click(p1 + 4900, 'search-by-name');
    add({ at: p1 + 4920, kind: 'set', patch: { searchBy: 'name', memberResult: 'none' } });
    click(p1 + 5500, 'member-last');
    add({ at: p1 + 5550, kind: 'type', field: 'lastName', text: lastName, duration: 450 });
    click(p1 + 6300, 'member-first');
    add({ at: p1 + 6350, kind: 'type', field: 'firstName', text: firstName, duration: 400 });
    click(p1 + 7100, 'member-search');
    add({ at: p1 + 7120, kind: 'set', patch: { memberResult: 'searching' } });
    add({ at: p1 + 7700, kind: 'set', patch: { memberResult: 'mismatch' } });
    add({ at: p1 + 7700, kind: 'caption', text: `Found ${firstName} under a different member ID` });
    add({ at: p1 + 8200, kind: 'point', target: 'found-id' });
    const stop = p1 + 8700;
    add({ at: stop, kind: 'set', patch: { stopped: true } });
    add({ at: stop, kind: 'caption', text: 'Stopped. A person needs to confirm the member ID', tone: 'stop' });
    mark(stop, 'Stopped', 'stop');
  } else {
    add({ at: p1 + 3500, kind: 'set', patch: { memberResult: 'match' } });
    add({ at: p1 + 3500, kind: 'caption', text: 'Coverage is active' });
    click(p1 + 4300, 'member-select');
    add({ at: p1 + 4600, kind: 'page', page: 'service' });
    add({ at: p1 + 4600, kind: 'caption', text: 'Filling in the request from the chart' });
    mark(p1 + 4600, 'Request form');
    const fill: Array<[string, string, number]> = [
      ['cpt', profile.procedures.map((line) => line.code).join(', '), 700],
      ['dx', profile.diagnoses.map((item) => item.code).join(', '), 500],
      ['start', daysFromToday(0), 400],
      ['units', profile.procedures[0]?.units ?? '1', 200],
      ['npi', npiFor(record.provider), 500],
    ];
    fill.forEach(([field, text, duration], index) => {
      const at = p1 + 5000 + index * 800;
      click(at, field);
      add({ at: at + 50, kind: 'type', field, text, duration });
    });
  }

  let p2 = phaseStart(run, 2);
  if (!issue && questions.length > 0) {
    mark(p2, 'Clinical questions');
    click(p2, 'service-next');
    add({ at: p2 + 250, kind: 'page', page: 'questions' });
    add({ at: p2 + 250, kind: 'caption', text: `Answering ${record.payer.name}'s clinical questions from the chart` });
    questions.forEach((row, index) => {
      const at = p2 + QUESTIONS_LEAD_MS + index * QUESTION_MS;
      click(at, `q-${index}`);
      if (row.answer) add({ at: at + 50, kind: 'type', field: `q-${index}`, text: row.answer, duration: 700 });
    });
    if (question) {
      const at = p2 + QUESTIONS_LEAD_MS + question.answered.length * QUESTION_MS;
      add({ at: at + 200, kind: 'caption', text: `Looking in the chart for a ${question.measure}` });
      add({ at: at + 1900, kind: 'caption', text: `No ${question.measure} in the evaluation, intake forms, or notes`, tone: 'stop' });
      click(at + 2800, 'questions-next');
      add({ at: at + 2850, kind: 'set', patch: { questionError: true } });
      add({ at: at + 2850, kind: 'caption', text: question.portalMessage, tone: 'stop' });
      const stop = p2 + issueStopsAt(question);
      add({ at: stop, kind: 'set', patch: { stopped: true } });
      add({ at: stop, kind: 'caption', text: 'Stopped. Saved as a draft. A person needs to answer', tone: 'stop' });
      mark(stop, 'Stopped', 'stop');
    } else {
      add({ at: p2 + questionsLength(run) - 600, kind: 'caption', text: 'Every question answered' });
    }
    p2 += questionsLength(run);
  }

  if (!issue && !question) {
    mark(p2, 'Attachments');
    click(p2, questions.length > 0 ? 'questions-next' : 'service-next');
    add({ at: p2 + 250, kind: 'page', page: 'attach' });
    add({ at: p2 + 250, kind: 'caption', text: `Attaching ${files.length} documents from the packet` });
    click(p2 + 900, 'add-files');
    add({ at: p2 + 1000, kind: 'set', patch: { picker: true } });
    files.forEach((_, index) => {
      const at = p2 + 1500 + index * 550;
      add({ at: at - 250, kind: 'point', target: `pick-${index}` });
      add({ at, kind: 'click', target: `pick-${index}` });
      add({ at, kind: 'set', patch: { picked: index + 1 } });
    });
    const open = p2 + 1500 + files.length * 550 + 300;
    click(open, 'picker-open');
    add({ at: open + 200, kind: 'set', patch: { picker: false } });
    add({ at: open + 200, kind: 'caption', text: 'Uploading' });
    files.forEach((_, index) => add({ at: open + 300 + index * 700, kind: 'upload', file: index, duration: 900 }));

    const p3 = phaseStart(run, 3);
    add({ at: p3 - 400, kind: 'caption', text: 'All files uploaded' });
    mark(p3, 'Review and submit');
    click(p3, 'attach-next');
    add({ at: p3 + 250, kind: 'page', page: 'review' });
    add({ at: p3 + 250, kind: 'caption', text: 'Checking the request before submitting' });
    click(p3 + 2100, 'submit');
    add({ at: p3 + 2120, kind: 'set', patch: { submitting: true } });
    add({ at: p3 + 2120, kind: 'caption', text: 'Submitting' });
    add({ at: p3 + 3300, kind: 'page', page: 'done' });
    add({ at: p3 + 3300, kind: 'caption', text: `Submitted. Reference ${run.reference}` });
  }

  actions.sort((a, b) => a.at - b.at);
  return {
    actions,
    length: runLength(run),
    host: `${portal.name.toLowerCase().replace(/[^a-z]/g, '')}.portal.example`,
    files,
    reference: run.reference,
    error: run.issue?.portalMessage,
    questions,
    member: {
      name: `${lastName}, ${firstName}`,
      dob: record.patient.dob,
      plan: issue?.foundPlan ?? `${record.payer.name} · Plan ${record.payer.planId}`,
      foundId: issue?.foundId,
      coverageStart: issue?.coverageStart,
    },
    marks,
  };
}

/** What the agent's browser shows at a moment in the session. */
export function viewAt(script: BrowserScript, time: number): BrowserView {
  const view: BrowserView = {
    page: 'signin',
    caption: '',
    cursor: null,
    clickAt: null,
    fields: {},
    typing: null,
    uploads: script.files.map(() => 0),
    signingIn: false,
    searchBy: 'id',
    memberResult: 'none',
    picker: false,
    picked: 0,
    submitting: false,
    stopped: false,
    questionError: false,
  };
  for (const action of script.actions) {
    if (action.at > time) break;
    switch (action.kind) {
      case 'page':
        view.page = action.page;
        view.typing = null;
        break;
      case 'caption':
        view.caption = action.text;
        view.captionTone = action.tone;
        break;
      case 'point':
        view.cursor = action.target;
        break;
      case 'click':
        view.cursor = action.target;
        view.clickAt = action.at;
        break;
      case 'type': {
        const share = Math.min(1, (time - action.at) / action.duration);
        view.fields[action.field] = action.text.slice(0, Math.ceil(action.text.length * share));
        view.typing = share < 1 ? action.field : null;
        break;
      }
      case 'set':
        Object.assign(view, action.patch);
        break;
      case 'upload':
        view.uploads[action.file] = Math.min(1, (time - action.at) / action.duration);
        break;
    }
  }
  return view;
}
