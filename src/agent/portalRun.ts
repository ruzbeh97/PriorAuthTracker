import type { AgentRun, PortalIssue } from './types';

/** How long an unpaced submit step takes, for screens that only show the step list. */
export const QUICK_STEP_MS = 950;

/** Time the agent spends on each clinical question. */
export const QUESTION_MS = 1300;

/** Lead-in before the first clinical question, while the page loads. */
export const QUESTIONS_LEAD_MS = 1200;

/** Questions on the payer's clinical questionnaire in this session, answered or not. */
export function questionCount(run: AgentRun): number {
  if (run.issue?.kind === 'clinical_question') return run.issue.answered.length + 1;
  return run.answers?.length ?? 0;
}

/** Time the questionnaire adds before attachments, when the payer has one. */
export function questionsLength(run: AgentRun): number {
  const count = questionCount(run);
  return count ? QUESTIONS_LEAD_MS + count * QUESTION_MS + 500 : 0;
}

/**
 * Into the issue's step, when the agent stops: after a failed member search has been retried
 * by name, or after it has searched the chart for the answer it couldn't find.
 */
export function issueStopsAt(issue: PortalIssue): number {
  if (issue.kind === 'member_not_found') return 9000;
  return QUESTIONS_LEAD_MS + issue.answered.length * QUESTION_MS + 4800;
}

/** Length of each submit step in a paced session: sign in, fill the form, questions and attachments, submit. */
export function runPhases(run: AgentRun): number[] {
  return [5000, 9500, questionsLength(run) + 3400 + 1250 * run.packet.length, 4500];
}

/** Recordings always replay at the paced speed, even when the session itself ran faster. */
export function phaseStart(run: AgentRun, step: number): number {
  return runPhases(run)
    .slice(0, step)
    .reduce((sum, length) => sum + length, 0);
}

/** Where the session ends: the confirmation page, or the moment the agent stopped. */
export function runLength(run: AgentRun): number {
  if (run.issue) return phaseStart(run, run.issue.step) + issueStopsAt(run.issue);
  return phaseStart(run, 4);
}
