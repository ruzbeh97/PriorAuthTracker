import { isAgent7, usePrototypeVersion, type PrototypeVersion } from '../prototypeVersion';

/** What the Agent 7 versions call their one agent, on notes, tasks, and messages it writes. */
export const ONE_AGENT_NAME = 'Authorization Agent';

/**
 * The requests, their logs, and the wording around them were written for two agents. The Agent 7
 * versions have one, so anything that names "the drafting agent" or "the payer response agent"
 * is reworded here on its way to the screen instead of being written twice.
 */
export function oneAgent(text: string): string {
  return text
    .replace(/\b(T|t)he (?:drafting|payer response) agent\b/g, '$1he agent')
    .replace(/\b(?:Drafting|Payer [Rr]esponse) [Aa]gent\b/g, ONE_AGENT_NAME)
    .replace(/\b(T|t)he agents are\b/g, '$1he agent is')
    .replace(/\b(T|t)he agents\b/g, '$1he agent')
    .replace(/\b(B|b)oth agents\b/g, (_match, first: string) => (first === 'B' ? 'The agent' : 'the agent'));
}

function asWritten(text: string): string {
  return text;
}

/** The wording for a version: reworded for one agent in the Agent 7 versions, untouched everywhere else. */
export function voiceFor(version: PrototypeVersion): (text: string) => string {
  return isAgent7(version) ? oneAgent : asWritten;
}

export function useVoice(): (text: string) => string {
  const { version } = usePrototypeVersion();
  return voiceFor(version);
}

/** The name the agent signs its drafts with: one name in the Agent 7 versions, the default (per agent) everywhere else. */
export function useDraftAuthor(): string | undefined {
  const { version } = usePrototypeVersion();
  return isAgent7(version) ? ONE_AGENT_NAME : undefined;
}
