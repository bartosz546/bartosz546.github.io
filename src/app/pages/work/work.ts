import { Component, ElementRef, afterNextRender, inject, input, viewChild, viewChildren } from '@angular/core';
import { NgOptimizedImage } from '@angular/common';
import { Nav } from '../../components/nav/nav';
import { ProjectDetails } from '../../components/project-details/project-details';
import { PROJECTS, Project } from '../../models';
import { TranslationService } from '../../i18n/translation.service';

/** /work: every project as a card grid; a card opens the shared details dialog. */
@Component({
  selector: 'app-work-page',
  imports: [Nav, NgOptimizedImage, ProjectDetails],
  templateUrl: './work.html',
  styleUrl: './work.scss',
})
export class WorkPage {
  protected readonly i18n = inject(TranslationService);
  readonly projects = input<readonly Project[]>(PROJECTS);

  private readonly heading = viewChild.required<ElementRef<HTMLHeadingElement>>('heading');
  private readonly cards = viewChildren<ElementRef<HTMLButtonElement>>('card');
  private readonly details = viewChild.required(ProjectDetails);
  /** Index of the card that opened the dialog, for returning focus on close. */
  private openedFrom: number | null = null;

  constructor() {
    // Move focus to the page heading after route change, without jumping the scroll.
    afterNextRender(() => this.heading().nativeElement.focus({ preventScroll: true }));
  }

  protected open(index: number): void {
    this.openedFrom = index;
    this.details().open(index);
  }

  protected onClosed(): void {
    const from = this.openedFrom;
    this.openedFrom = null;
    if (from === null) return;
    this.cards()[from]?.nativeElement.focus({ preventScroll: true });
  }
}
