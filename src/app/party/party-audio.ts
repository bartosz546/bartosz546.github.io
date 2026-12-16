import { InjectionToken } from '@angular/core';

/** The slice of HTMLAudioElement Party Mode uses (so specs can pass a fake). */
export type PartyAudio = Pick<
  HTMLAudioElement,
  | 'src'
  | 'preload'
  | 'currentTime'
  | 'paused'
  | 'ended'
  | 'readyState'
  | 'playbackRate'
  | 'error'
  | 'play'
  | 'pause'
  | 'load'
  | 'addEventListener'
  | 'removeEventListener'
  | 'removeAttribute'
>;

/**
 * Creates the Party Mode media element. Defaults to none, so specs (and any non-browser
 * render) never create media; the app config provides createBrowserAudio.
 */
export const PARTY_AUDIO_FACTORY = new InjectionToken<() => PartyAudio | null>('PARTY_AUDIO_FACTORY', {
  providedIn: 'root',
  factory: () => () => null,
});

/** A detached <audio> element, or null where the Audio constructor is missing. */
export function createBrowserAudio(): PartyAudio | null {
  return typeof Audio === 'undefined' ? null : new Audio();
}
