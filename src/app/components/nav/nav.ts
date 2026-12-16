import { Component } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { PartyToggle } from '../party-toggle/party-toggle';

@Component({
  selector: 'app-nav',
  imports: [PartyToggle, RouterLink, RouterLinkActive],
  templateUrl: './nav.html',
  styleUrl: './nav.scss',
})
export class Nav {}
