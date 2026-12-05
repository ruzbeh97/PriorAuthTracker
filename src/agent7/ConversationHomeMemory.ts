import type { Message } from './ConversationHomeScript';

// The conversation outlives its page: opening a request's own page, the table, or settings takes the
// home off screen, and coming back should find the thread as it was left. A page load starts it over,
// as it does the rest of the prototype.
let kept: Message[] | null = null;

export function recallThread(): Message[] | null {
  return kept;
}

export function keepThread(thread: Message[]): void {
  kept = thread;
}

export function forgetThread(): void {
  kept = null;
}
