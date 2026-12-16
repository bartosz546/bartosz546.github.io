import {
  Component,
  DestroyRef,
  ElementRef,
  NgZone,
  PLATFORM_ID,
  afterNextRender,
  computed,
  inject,
  input,
  viewChild,
  viewChildren,
} from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { FEATURED_PROJECTS, PROJECTS, Project } from '../../models';
import { ProjectBubble } from '../project-bubble/project-bubble';
import { ProjectDetails } from '../project-details/project-details';
import { HOME_SLOTS } from './bubble-physics';
import { DriftEngine } from './drift-engine';
import { prefersReducedMotion } from '../../utils/motion';
import { TranslationService } from '../../i18n/translation.service';

/** Base diameters (px at a 1280px-wide field), in featured order. */
export const BUBBLE_DIAMETERS = [184, 160, 200, 140, 168, 132, 152, 176] as const;
/** Drift runs only at tablet/desktop widths; below it the bubbles form a static cluster. */
export const DRIFT_QUERY = '(min-width: 768px)';

interface SlotView {
  project: Project;
  style: Record<string, string>;
}

/** The hero's "Selected work" region: drifting project bubbles and the details dialog. */
@Component({
  selector: 'app-bubble-field',
  imports: [ProjectBubble, ProjectDetails],
  templateUrl: './bubble-field.html',
  styleUrl: './bubble-field.scss',
  host: {
    role: 'region',
    '[attr.aria-label]': 'i18n.t().bubbleField.region',
  },
})
export class BubbleField {
  protected readonly i18n = inject(TranslationService);
  /** Projects shown as bubbles (home slots are assigned in order). */
  readonly projects = input<readonly Project[]>(FEATURED_PROJECTS);
  /** Projects the dialog steps through. */
  readonly allProjects = input<readonly Project[]>(PROJECTS);

  protected readonly slots = computed<SlotView[]>(() =>
    this.projects().map((project, i) => {
      const [hx, hy] = HOME_SLOTS[i % HOME_SLOTS.length];
      return {
        project,
        style: {
          '--k': String(BUBBLE_DIAMETERS[i % BUBBLE_DIAMETERS.length]),
          '--hx': `${hx * 100}%`,
          '--hy': `${hy * 100}%`,
          '--float': `${7 + ((i * 1.3) % 3)}s`,
          '--delay': `${-i * 1.7}s`,
          // Stagger slot (0-3) for the Party Mode beat bounce; delay + bounce fit one beat.
          '--i': String(i % 4),
        },
      };
    }),
  );

  /** Dialog list: every project, with any featured project missing from it prepended. */
  protected readonly dialogProjects = computed<readonly Project[]>(() => {
    const all = this.allProjects();
    const extra = this.projects().filter((p) => !all.some((a) => a.name === p.name));
    return extra.length ? [...extra, ...all] : all;
  });

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly bubbles = viewChildren(ProjectBubble);
  private readonly bubbleHosts = viewChildren(ProjectBubble, { read: ElementRef });
  private readonly details = viewChild.required(ProjectDetails);
  private readonly allButton = viewChild.required<ElementRef<HTMLButtonElement>>('allButton');
  private readonly reducedMotion = prefersReducedMotion();
  private engine?: DriftEngine;
  /** Index of the popped bubble while the dialog is open; -1 when opened from the pill. */
  private openedFrom: number | null = null;

  constructor() {
    const zone = inject(NgZone);
    const isBrowser = isPlatformBrowser(inject(PLATFORM_ID));
    afterNextRender(() => {
      if (!isBrowser || this.reducedMotion) return;
      zone.runOutsideAngular(() => {
        this.engine = new DriftEngine({
          field: this.host.nativeElement,
          items: () => this.bubbleHosts().map((r) => r.nativeElement as HTMLElement),
          reducedMotion: this.reducedMotion,
          query: DRIFT_QUERY,
        });
        this.engine.init();
      });
    });
    inject(DestroyRef).onDestroy(() => this.engine?.destroy());
  }

  protected onPopped(i: number): void {
    const project = this.projects()[i];
    const index = Math.max(0, this.dialogProjects().findIndex((p) => p.name === project?.name));
    this.openedFrom = i;
    this.engine?.pin(i, true);
    this.openDetails(index);
  }

  protected openAll(): void {
    this.openedFrom = -1;
    this.openDetails(0);
  }

  protected onClosed(): void {
    const from = this.openedFrom;
    this.openedFrom = null;
    this.engine?.setPaused('dialog', false);
    if (from === null) return;
    if (from < 0) {
      this.allButton().nativeElement.focus({ preventScroll: true });
      return;
    }
    // Re-form somewhere new (drift) or at its home slot (static / reduced motion).
    this.engine?.relocate(from);
    this.engine?.pin(from, false);
    this.bubbles()[from]?.reform();
  }

  private openDetails(index: number): void {
    this.engine?.setPaused('dialog', true);
    this.details().open(index);
  }
}
