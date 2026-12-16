import { Component } from '@angular/core';

interface Droplet {
  /** Angle in degrees. */
  a: number;
  /** Travel distance as a fraction of the bubble diameter. */
  dist: number;
  /** Droplet size in px. */
  s: number;
  /** Start delay in ms. */
  delay: number;
}

export const DROPLET_COUNT = 12;

function makeDroplets(rand: () => number = Math.random): Droplet[] {
  return Array.from({ length: DROPLET_COUNT }, (_, i) => ({
    a: i * 30 + (rand() * 20 - 10),
    dist: 0.55 + rand() * 0.25,
    s: 4 + rand() * 3,
    delay: Math.round(rand() * 40),
  }));
}

/** Decorative soap-bubble burst: an expanding film ring and flying droplets. */
@Component({
  selector: 'app-bubble-pop',
  templateUrl: './bubble-pop.html',
  styleUrl: './bubble-pop.scss',
  host: { 'aria-hidden': 'true' },
})
export class BubblePop {
  protected readonly droplets = makeDroplets();
}
