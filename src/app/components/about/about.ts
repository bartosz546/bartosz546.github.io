import { Component } from '@angular/core';

interface AboutFact {
  label: string;
  value: string;
}

@Component({
  selector: 'app-about',
  templateUrl: './about.html',
  styleUrl: './about.scss',
})
export class About {
  protected readonly facts: readonly AboutFact[] = [
    { label: 'Based in', value: 'Cracow, Poland (Remote)' },
    { label: 'Into', value: 'AI tooling, maritime platforms, blockchain, 3D animations & art' },
  ];
}
