import { Component, DestroyRef, ElementRef, computed, inject, input, output, signal, viewChild } from '@angular/core';
import { NgOptimizedImage } from '@angular/common';
import { PROJECTS, Project } from '../../models';
import { prefersReducedMotion } from '../../utils/motion';
import { TranslationService } from '../../i18n/translation.service';

/** Close animation duration (matches project-details.scss). */
export const DETAILS_CLOSE_MS = 200;

let nextId = 0;

/** Glass modal card (bottom sheet on small screens) with prev/next through all projects. */
@Component({
  selector: 'app-project-details',
  imports: [NgOptimizedImage],
  templateUrl: './project-details.html',
  styleUrl: './project-details.scss',
})
export class ProjectDetails {
  readonly projects = input<readonly Project[]>(PROJECTS);
  /** Fires after the dialog has fully closed. */
  readonly closed = output<void>();

  protected readonly i18n = inject(TranslationService);
  readonly index = signal(0);
  readonly isOpen = signal(false);
  protected readonly closing = signal(false);
  protected readonly titleId = `project-details-title-${nextId++}`;
  protected readonly current = computed<Project | undefined>(() => this.projects()[this.index()]);
  protected readonly total = computed(() => this.projects().length);

  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');
  private readonly reducedMotion = prefersReducedMotion();
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    inject(DestroyRef).onDestroy(() => clearTimeout(this.timer));
  }

  open(index = 0): void {
    const n = this.total();
    if (!n) return;
    clearTimeout(this.timer);
    this.closing.set(false);
    this.index.set(((index % n) + n) % n);
    const el = this.dialog().nativeElement;
    if (!el.open) el.showModal();
    this.isOpen.set(true);
  }

  /** Animated close; resolves to the native close() once the animation ends. */
  close(): void {
    const el = this.dialog().nativeElement;
    if (!el.open || this.closing()) return;
    if (this.reducedMotion) {
      el.close();
      return;
    }
    this.closing.set(true);
    this.timer = setTimeout(() => el.close(), DETAILS_CLOSE_MS);
  }

  step(delta: number): void {
    const n = this.total();
    if (n) this.index.update((i) => (((i + delta) % n) + n) % n);
  }

  protected onCancel(e: Event): void {
    e.preventDefault();
    this.close();
  }

  protected onClosed(): void {
    clearTimeout(this.timer);
    this.closing.set(false);
    this.isOpen.set(false);
    this.closed.emit();
  }

  protected onKeydown(e: KeyboardEvent): void {
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      this.step(-1);
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      this.step(1);
    }
  }

  /** Clicks on the backdrop (outside the card) close the dialog. */
  protected onDialogClick(e: MouseEvent): void {
    if (e.target === this.dialog().nativeElement) this.close();
  }
}
