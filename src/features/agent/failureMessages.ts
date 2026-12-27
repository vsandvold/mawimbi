import { type AgentFailure } from './AgentChat';

/** One plain sentence each, or two (spec 012, goal 6). */
export const FAILURE_MESSAGES: Record<AgentFailure, string> = {
  offline: 'No connection. Everything else in Mawimbi works without one.',
  wrongCode: 'That access code does not work. Check it and enter it again.',
  tooManyRequests: 'That was a lot of requests at once. Try again in a minute.',
  limitReached:
    "This month's budget for the assistant is used up. It is back next month.",
  timeout: 'The answer took too long. Try again.',
  failed: 'The assistant did not answer. Try again in a while.',
  refused: 'The assistant declined this request. Try other words.',
  unusable: 'The answer could not be used. Try again.',
  tooManyCalls: 'The assistant did not finish. Try one change at a time.',
  cancelled: 'Stopped.',
};
