import {
  Component,
  DOCUMENT,
  DestroyRef,
  ElementRef,
  InjectionToken,
  NgZone,
  PLATFORM_ID,
  afterNextRender,
  inject,
  viewChild,
} from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { prefersReducedMotion } from '../../utils/motion';
import { NeonParticles } from './neon-particles';
import { PartyModeService } from '../../party/party-mode.service';
import { DanceEvent } from '../../party/choreography';

/** Party Mode motion multiplier for the particles until the dance reports energy. */
export const PARTY_PARTICLE_INTENSITY = 1.4;

/** Particle intensity from the smoothed song energy (0-1): 0.7 quiet → 1.8 loud. */
export function particleIntensity(energy: number): number {
  return 0.7 + 1.1 * energy;
}

/** Window the particle engine animates against (overridable in tests). */
export const NEON_WINDOW = new InjectionToken<Window | null>('NEON_WINDOW', {
  providedIn: 'root',
  factory: () => inject(DOCUMENT).defaultView,
});

/**
 * Decorative neon night-stage behind the hero (Party Mode): aurora, synthwave grid,
 * particles, sheen. Particles follow the song: intensity tracks energy, kicks and hats pulse
 * them, downbeats burst shooting stars (more in the chorus).
 */
@Component({
  selector: 'app-neon-backdrop',
  templateUrl: './neon-backdrop.html',
  styleUrl: './neon-backdrop.scss',
  host: {
    class: 'neon-backdrop',
    'aria-hidden': 'true',
    '[attr.data-static]': "reducedMotion ? '' : null",
  },
})
export class NeonBackdrop {
  // Read once at construction; later OS changes pause the engine (see NeonParticles).
  protected readonly reducedMotion = prefersReducedMotion();
  private readonly canvas = viewChild.required<ElementRef<HTMLCanvasElement>>('canvas');
  private engine?: NeonParticles;
  private unsubscribe?: () => void;
  /** Song time of the last chorus hat burst. */
  private lastHatBurst = -Infinity;

  constructor() {
    const zone = inject(NgZone);
    const win = inject(NEON_WINDOW);
    const isBrowser = isPlatformBrowser(inject(PLATFORM_ID));
    afterNextRender(() => {
      if (!isBrowser || !win) return;
      zone.runOutsideAngular(() => {
        this.engine = new NeonParticles({
          canvas: this.canvas().nativeElement,
          reducedMotion: this.reducedMotion,
          win,
        });
        this.engine.init();
        this.engine.setIntensity(PARTY_PARTICLE_INTENSITY);
      });
    });
    // Dance frames arrive from the party driver's rAF, already outside the Angular zone.
    this.unsubscribe = inject(PartyModeService).addDanceListener((e) => this.onDance(e));
    inject(DestroyRef).onDestroy(() => {
      this.unsubscribe?.();
      this.unsubscribe = undefined;
      this.engine?.destroy();
    });
  }

  private onDance(e: DanceEvent): void {
    const engine = this.engine;
    if (!engine) return;
    engine.setIntensity(particleIntensity(e.energy));
    if (e.kick) engine.pulse(0.4 + 0.6 * e.bass);
    else if (e.hat) engine.pulse(0.25 + 0.5 * e.high);
    if (e.downbeat && e.burst > 0) engine.burst(e.burst);
    // Chorus sparkle: a bright hat fires one star, at most once per two beats.
    if (e.section === 'chorus' && e.hat && e.high > 0.7) {
      const since = e.t - this.lastHatBurst;
      if (since < 0 || since >= 2 * e.beatS) {
        this.lastHatBurst = e.t;
        engine.burst(1);
      }
    }
  }
}
