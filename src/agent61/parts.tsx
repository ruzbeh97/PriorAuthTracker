import { User, Users } from 'lucide-react';
import { AUTH_AGENT_NAME } from '../agent/voice';
import type { Actor } from '../agent3/model';
import { Mark } from '../agent7/parts';

const WHO: Record<Actor, string> = { drafting: AUTH_AGENT_NAME, response: AUTH_AGENT_NAME, you: 'You', others: 'Provider or patient' };

/**
 * Who a line of the log belongs to. The log was written for two agents and Agent 6.1 has one, so both
 * are drawn as the Auth Agent's mark, and only the authorizer and people outside the team look different.
 */
export function Who({ actor, size = 18 }: { actor: Actor; size?: number }) {
  if (actor === 'drafting' || actor === 'response') {
    return (
      <span role="img" aria-label={WHO[actor]} title={WHO[actor]} className="inline-flex shrink-0">
        <Mark size={size} />
      </span>
    );
  }
  const Icon = actor === 'you' ? User : Users;
  return (
    <span
      role="img"
      aria-label={WHO[actor]}
      title={WHO[actor]}
      className={`inline-flex shrink-0 items-center justify-center rounded-full ${actor === 'you' ? 'bg-[#e7eafd] text-primary' : 'bg-[#efefef] text-text-secondary'}`}
      style={{ width: size, height: size }}
    >
      <Icon style={{ width: size * 0.6, height: size * 0.6 }} strokeWidth={2} />
    </span>
  );
}

/** The name under a line of the log. */
export function WhoName({ actor }: { actor: Actor }) {
  return <>{WHO[actor]}</>;
}
