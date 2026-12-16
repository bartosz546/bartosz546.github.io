import { Component } from '@angular/core';

/**
 * Audio-reactive light layers over the neon backdrop: aurora flare, downbeat wash,
 * synthwave sun, shockwave ring and the robot's halo. Purely decorative; DanceEngine
 * drives their opacity/scale inline.
 */
@Component({
  selector: 'app-party-fx',
  templateUrl: './party-fx.html',
  styleUrl: './party-fx.scss',
  host: {
    class: 'party-fx',
    'aria-hidden': 'true',
  },
})
export class PartyFx {}
