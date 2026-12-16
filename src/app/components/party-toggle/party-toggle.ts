import {
  Component,
  DestroyRef,
  ElementRef,
  computed,
  effect,
  inject,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { PartyModeService } from '../../party/party-mode.service';
import { TranslationService } from '../../i18n/translation.service';

type Hint = 'blocked' | 'paused' | 'error' | null;

/** How long the attention animation may run after first render (it ends by itself in under 5 s). */
export const ATTRACT_MS = 5200;

/** "Party mode" switch: turns on the neon stage and the music, with a small status hint. */
@Component({
  selector: 'app-party-toggle',
  templateUrl: './party-toggle.html',
  styleUrl: './party-toggle.scss',
})
export class PartyToggle {
  private readonly party = inject(PartyModeService);
  protected readonly i18n = inject(TranslationService);
  private readonly button = viewChild.required<ElementRef<HTMLButtonElement>>('toggleButton');
  protected readonly active = this.party.active;

  /** Attention ring spin and glow pulse; dropped after ATTRACT_MS or on the first click. */
  protected readonly attract = signal(true);

  /** Visible hint under the toggle; only for states that need the user. */
  protected readonly hint = computed<Hint>(() => {
    if (!this.party.active()) return null;
    const s = this.party.status();
    return s === 'blocked' || s === 'paused' || s === 'error' ? s : null;
  });

  /**
   * Text of the always-present live region. Buffering after playback has started
   * ("loading" again) is not re-announced.
   */
  protected readonly announcement = signal('');
  private hasPlayed = false;

  constructor() {
    const id = setTimeout(() => this.attract.set(false), ATTRACT_MS);
    inject(DestroyRef).onDestroy(() => clearTimeout(id));

    effect(() => {
      const active = this.party.active();
      const status = this.party.status();
      untracked(() => {
        if (!active) {
          this.hasPlayed = false;
          this.announcement.set('');
          return;
        }
        if (status === 'playing') this.hasPlayed = true;
        if (status === 'loading' && this.hasPlayed) return;
        // Read once per status change: switching language intentionally does not re-announce.
        this.announcement.set(this.i18n.t().party.announcements[status]);
      });
    });
  }

  protected toggle(): void {
    this.attract.set(false);
    this.party.toggle();
  }

  protected resume(): void {
    // The hint button disappears once the music plays: keep focus on the toggle.
    this.button().nativeElement.focus();
    this.party.resume();
  }
}
