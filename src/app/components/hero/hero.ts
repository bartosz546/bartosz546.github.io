import {
  Component,
  CUSTOM_ELEMENTS_SCHEMA,
  DOCUMENT,
  DestroyRef,
  ElementRef,
  PLATFORM_ID,
  afterNextRender,
  computed,
  effect,
  inject,
  input,
  viewChild,
} from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { Nav } from '../nav/nav';
import { BubbleField } from '../bubble-field/bubble-field';
import { NeonBackdrop } from '../neon-backdrop/neon-backdrop';
import { PartyFx } from '../party-fx/party-fx';
import { PartyModeService } from '../../party/party-mode.service';
import { prefersReducedMotion } from '../../utils/motion';
import { FEATURED_PROJECTS, Project } from '../../models';
import {
  SPLINE_SCENE_URL,
  SPLINE_VIEWER_SCRIPT_ID,
  SPLINE_VIEWER_SRC,
  isSplineSceneConfigured,
} from '../../config/spline.config';

/** Marks the style element injected into the viewer's shadow root. */
export const SPLINE_LOGO_STYLE_ATTR = 'data-hide-spline-logo';
const SPLINE_LOGO_CSS = '#logo{display:none!important}';

export { prefersReducedMotion };

@Component({
  selector: 'app-hero',
  imports: [Nav, BubbleField, NeonBackdrop, PartyFx],
  templateUrl: './hero.html',
  styleUrl: './hero.scss',
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
})
export class Hero {
  /** Spline scene URL; defaults to the configured value. */
  readonly sceneUrl = input<string>(SPLINE_SCENE_URL);
  /** Projects shown as floating bubbles. */
  readonly projects = input<readonly Project[]>(FEATURED_PROJECTS);

  private readonly document = inject(DOCUMENT);
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly stage = viewChild.required<ElementRef<HTMLElement>>('stage');
  /** Party Mode: neon stage, music and beat-synced effects (off by default). */
  protected readonly party = inject(PartyModeService);
  private logoObserver?: MutationObserver;
  private stageEl?: HTMLElement;
  private destroyed = false;

  // Read once at construction; later changes to the OS setting are not tracked.
  private readonly reducedMotion = prefersReducedMotion();

  protected readonly showScene = computed(
    () => isSplineSceneConfigured(this.sceneUrl()) && !this.reducedMotion,
  );

  constructor() {
    effect(() => {
      if (this.showScene()) this.loadSplineViewer();
    });
    afterNextRender(() => {
      this.hideSplineLogo();
      if (!this.isBrowser) return;
      this.stageEl = this.stage().nativeElement;
      this.party.attachStage(this.stageEl);
    });
    inject(DestroyRef).onDestroy(() => {
      this.destroyed = true;
      if (this.stageEl) this.party.detachStage(this.stageEl);
      this.logoObserver?.disconnect();
      this.unloadSplineViewer();
    });
  }

  /**
   * Hides the "Built with Spline" badge (#logo) inside the viewer's open shadow root.
   * Waits for the custom element to upgrade, then keeps the hiding style in place
   * if the viewer re-renders its shadow DOM. No-op if the shadow root is closed/absent.
   */
  private hideSplineLogo(): void {
    if (!this.isBrowser) return;
    const viewer = this.host.nativeElement.querySelector('spline-viewer');
    if (!viewer) return;
    const apply = () => {
      const root = viewer.shadowRoot;
      if (this.destroyed || !root) return;
      const ensureStyle = () => {
        if (root.querySelector(`style[${SPLINE_LOGO_STYLE_ATTR}]`)) return;
        const style = this.document.createElement('style');
        style.setAttribute(SPLINE_LOGO_STYLE_ATTR, '');
        style.textContent = SPLINE_LOGO_CSS;
        root.appendChild(style);
      };
      ensureStyle();
      if (!this.logoObserver && typeof MutationObserver !== 'undefined') {
        this.logoObserver = new MutationObserver(ensureStyle);
        this.logoObserver.observe(root, { childList: true });
      }
    };
    if (viewer.shadowRoot) {
      apply();
    } else if (typeof customElements !== 'undefined') {
      customElements.whenDefined('spline-viewer').then(apply, () => {});
    }
  }

  /**
   * Leaving the page (e.g. routing to /work) removes the viewer, but its
   * disconnectedCallback does not stop the renderer: it keeps drawing into a
   * 0×0 canvas and floods the console with WebGPU errors. unload() disposes it.
   */
  private unloadSplineViewer(): void {
    const viewer = this.host.nativeElement.querySelector('spline-viewer') as
      | (Element & { unload?: () => void })
      | null;
    try {
      viewer?.unload?.();
    } catch {
      // A half-initialised viewer may throw while disposing; nothing else to clean up.
    }
  }

  /** Injects the pinned Spline viewer module script once, in the browser only. */
  private loadSplineViewer(): void {
    const doc = this.document;
    if (!this.isBrowser || !doc) return;
    if (doc.getElementById(SPLINE_VIEWER_SCRIPT_ID)) return;
    const script = doc.createElement('script');
    script.id = SPLINE_VIEWER_SCRIPT_ID;
    script.type = 'module';
    script.src = SPLINE_VIEWER_SRC;
    doc.head.appendChild(script);
  }
}
