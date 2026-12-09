import { stageChip } from '../agent/scripts';
import type { AgentCase } from '../agent/types';
import { actorOf, isLogEvent } from '../agent3/model';

// What the Athelas assistant can answer in the prototype: questions about a patient's prior authorization,
// read from the agent's own log in the page. Nothing typed is sent anywhere.

export interface CaseAnswer {
  recordId: string;
  patientName: string;
  payerName: string;
  /** Where the request stands, as the queue says it. */
  status: string;
  /** The last thing the agent did on it, when it has done anything. */
  step: { text: string; at: string; sourceId?: string } | null;
}

/** The patients a question names: a full name, or a first or last name, which takes in everyone who has it. */
function patientsIn(question: string, cases: AgentCase[]): AgentCase[] {
  const text = ` ${question.toLowerCase().replace(/[’'`]s\b/g, '').replace(/[^a-z\s-]/g, ' ')} `;
  const full = cases.filter((agentCase) => text.includes(` ${agentCase.snapshot.patientName.toLowerCase()} `));
  if (full.length > 0) return full;
  const words = new Set(text.split(/\s+/).filter((word) => word.length > 2));
  return cases.filter((agentCase) =>
    agentCase.snapshot.patientName
      .toLowerCase()
      .split(/\s+/)
      .some((part) => words.has(part)),
  );
}

function lastAgentStep(agentCase: AgentCase): CaseAnswer['step'] {
  const steps = agentCase.events.filter((event) => {
    if (!isLogEvent(event)) return false;
    const actor = actorOf(event);
    return actor === 'drafting' || actor === 'response';
  });
  if (steps.length === 0) return null;
  const last = steps.reduce((latest, event) => (Date.parse(event.at) >= Date.parse(latest.at) ? event : latest));
  return { text: last.text, at: last.at, sourceId: last.sourceId };
}

/** Answers a question that names a patient with a request, or returns null when it names none. */
export function answerAbout(question: string, cases: AgentCase[]): CaseAnswer[] | null {
  const found = patientsIn(question, cases);
  if (found.length === 0) return null;
  return found.map((agentCase) => ({
    recordId: agentCase.recordId,
    patientName: agentCase.snapshot.patientName,
    payerName: agentCase.snapshot.payerName,
    status: stageChip(agentCase).label,
    step: lastAgentStep(agentCase),
  }));
}

/** A patient with a request the agent has worked, for an example question. */
export function examplePatient(cases: AgentCase[]): string | undefined {
  return cases.find((agentCase) => lastAgentStep(agentCase))?.snapshot.patientName;
}
