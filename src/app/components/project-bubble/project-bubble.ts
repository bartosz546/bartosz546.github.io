import { Component, DestroyRef, ElementRef, inject, input, output, signal } from '@angular/core';
import { NgOptimizedImage } from '@angular/common';
import { Project } from '../../models';
import { BubblePop } from '../bubble-pop/bubble-pop';
import { prefersReducedMotion } from '../../utils/motion';
import { TranslationService } from '../../i18n/translation.service';

export type BubblePhase = 'idle' | 'popping' | 'hidden' | 'reforming';

/** Duration of the pop (film burst + droplets) before `popped` fires. */
export const POP_MS = 420;
/** Reduced-motion pop: a plain fade. */
export const POP_MS_REDUCED = 150;
/** Duration of the re-form animation before focus returns to the bubble. */
export const REFORM_MS = 480;

/** A featured project rendered as a soap bubble that pops when activated. */
@Component({
  selector: 'app-project-bubble',
  imports: [NgOptimizedImage, BubblePop],
  templateUrl: './project-bubble.html',
  styleUrl: './project-bubble.scss',
  host: {
    '[class.is-popping]': "phase() === 'popping'",
    '[class.is-hidden]': "phase() === 'hidden'",
    '[class.is-reforming]': "phase() === 'reforming'",
    '[class.is-reduced]': 'reducedMotion',
    '[attr.aria-hidden]': "phase() === 'popping' || phase() === 'hidden' ? 'true' : null",
    '[attr.inert]': "phase() === 'popping' || phase() === 'hidden' ? '' : null",
  },
})
export class ProjectBubble {
  readonly project = input.required<Project>();
  /** Fires once the pop animation has finished. */
  readonly popped = output<void>();

  readonly phase = signal<BubblePhase>('idle');
  protected readonly i18n = inject(TranslationService);
  protected readonly reducedMotion = prefersReducedMotion();

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    inject(DestroyRef).onDestroy(() => clearTimeout(this.timer));
  }

  protected pop(): void {
    if (this.phase() !== 'idle' && this.phase() !== 'reforming') return;
    clearTimeout(this.timer);
    this.phase.set('popping');
    this.timer = setTimeout(
      () => {
        this.phase.set('hidden');
        this.popped.emit();
      },
      this.reducedMotion ? POP_MS_REDUCED : POP_MS,
    );
  }

  /** Re-forms the bubble after its dialog closes, then focuses it. */
  reform(focus = true): void {
    clearTimeout(this.timer);
    this.phase.set('reforming');
    const done = () => {
      this.phase.set('idle');
      if (focus) this.focus();
    };
    // Focus as soon as the bubble is interactive again; the animation finishes on its own.
    this.timer = setTimeout(done, this.reducedMotion ? 0 : REFORM_MS);
  }

  focus(): void {
    this.host.nativeElement.querySelector<HTMLElement>('.bubble')?.focus({ preventScroll: true });
  }
}
