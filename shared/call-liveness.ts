import type { CallInquiry } from '../src/api.js';

export const ANSWERED_LIVENESS_MS = 60 * 60_000;
export const RINGING_LIVENESS_MS = 3 * 60_000;
export type CallDisplayStatus = NonNullable<CallInquiry['callStatus']> | 'unconfirmed';

/** A replayed upload or a phone clock ahead of the server cannot extend the live indication. */
export function callDisplayStatus(call: Pick<CallInquiry, 'phase' | 'callStatus' | 'occurredAt' | 'createdAt'>, nowMs: number): CallDisplayStatus {
  const status = call.callStatus ?? call.phase;
  if (status !== 'answered' && status !== 'ringing') return status;
  const since = nowMs - (status === 'answered' ? ANSWERED_LIVENESS_MS : RINGING_LIVENESS_MS);
  return Date.parse(call.occurredAt) >= since && Date.parse(call.createdAt) >= since ? status : 'unconfirmed';
}
