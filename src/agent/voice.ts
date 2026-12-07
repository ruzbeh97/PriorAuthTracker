import { hasOneAgent, isAgent7, usePrototypeVersion, type PrototypeVersion } from '../prototypeVersion';

/** What the Agent 7 versions call their one agent, on notes, tasks, and messages it writes. */
export const ONE_AGENT_NAME = 'Authorization Agent';

/** What Agent 6.1 calls its one agent. */
export const AUTH_AGENT_NAME = 'Auth Agent';

/** The one agent's name in a version that has one, and nothing where there are two. */
export function oneAgentName(version: PrototypeVersion): string | undefined {
  if (isAgent7(version)) return ONE_AGENT_NAME;
  return hasOneAgent(version) ? AUTH_AGENT_NAME : undefined;
}

/**
 * The requests, their logs, and the wording around them were written for two agents. The Agent 7
 * versions have one, so anything that names "the drafting agent" or "the payer response agent"
 * is reworded here on its way to the screen instead of being written twice.
 */
export function oneAgent(text: string, name: string = ONE_AGENT_NAME): string {
  return text
    .replace(/\b(T|t)he (?:drafting|payer response) agent\b/g, '$1he agent')
    .replace(/\b(?:Drafting|Payer [Rr]esponse) [Aa]gent\b/g, name)
    .replace(/\b(T|t)he agents are\b/g, '$1he agent is')
    .replace(/\b(T|t)he agents\b/g, '$1he agent')
    .replace(/\b(B|b)oth agents\b/g, (_match, first: string) => (first === 'B' ? 'The agent' : 'the agent'));
}

function asWritten(text: string): string {
  return text;
}

function authAgent(text: string): string {
  return oneAgent(text, AUTH_AGENT_NAME);
}

/** The wording for a version: reworded for one agent where there is one, untouched everywhere else. */
export function voiceFor(version: PrototypeVersion): (text: string) => string {
  if (isAgent7(version)) return oneAgent;
  return hasOneAgent(version) ? authAgent : asWritten;
}

export function useVoice(): (text: string) => string {
  const { version } = usePrototypeVersion();
  return voiceFor(version);
}

/** The name the agent signs its drafts with: one name where there is one agent, the default (per agent) everywhere else. */
export function useDraftAuthor(): string | undefined {
  const { version } = usePrototypeVersion();
  return oneAgentName(version);
}
