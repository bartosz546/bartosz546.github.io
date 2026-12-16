import { Component } from '@angular/core';
import { Hero } from '../../components/hero/hero';
import { About } from '../../components/about/about';
import { Contact } from '../../components/contact/contact';

/** The single-page home: hero (with featured bubbles), about and contact. */
@Component({
  selector: 'app-home-page',
  imports: [Hero, About, Contact],
  templateUrl: './home.html',
  styleUrl: './home.scss',
})
export class HomePage {}
