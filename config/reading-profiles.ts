import {editions, type Edition} from './editions';

// Opt-in until the short-copy sample is approved. Keep the historical defaults
// and prompt hashes unchanged so unfinished jobs can reuse their paid work.
export type ReadingProfile = 'compact-80-v1';
export const compactWordTargets = {
  elementary: {min:32, max:48},
  junior: {min:48, max:72},
  senior: {min:72, max:96},
} as const;

export function settingsForReadingProfile(edition:Edition, profile?:ReadingProfile) {
  return profile === 'compact-80-v1'
    ? {...editions[edition], ...compactWordTargets[edition]}
    : editions[edition];
}

export const compactWritingNote = `SHORT DAILY READING EDITION:
Aim near the middle of the supplied shorter word range. Keep the same CEFR level
and sentence-complexity guidance; shorter does not mean harder or denser.
Lead with one concrete, source-supported interesting detail. Retain the core
event and all must_keep facts. Remove optional dates, lists, secondary examples
and repeated explanations before removing essential context or uncertainty.
Do not pack the original information into long sentences or technical phrases.
Choose two useful learning terms naturally present in this shorter body.
Do not pad a clear complete story to reach the target, truncate sentences,
invent a hook, or request repeated rewrites solely for numerical length.`;
