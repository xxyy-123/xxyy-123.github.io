export type OpeningState = 'idle' | 'playing' | 'done';
export type OpeningEvent = 'start' | 'complete' | 'skip' | 'timeout' | 'reduced-motion' | 'already-seen';
export const shouldPlayOpening = (seen: boolean, reducedMotion: boolean): boolean => !seen && !reducedMotion;
export const nextOpeningState = (state: OpeningState, event: OpeningEvent): OpeningState =>
  state === 'done' ? 'done' : event === 'start' ? 'playing' : 'done';
export const isOpeningBlocking = (state: OpeningState): boolean => state === 'playing';
