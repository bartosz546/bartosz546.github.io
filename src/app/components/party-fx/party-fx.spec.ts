import { TestBed } from '@angular/core/testing';
import { PartyFx } from './party-fx';

describe('PartyFx', () => {
  it('renders every light layer and is hidden from assistive tech', async () => {
    await TestBed.configureTestingModule({ imports: [PartyFx] }).compileComponents();
    const fixture = TestBed.createComponent(PartyFx);
    fixture.detectChanges();
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.getAttribute('aria-hidden')).toBe('true');
    expect(el.classList.contains('party-fx')).toBe(true);
    for (const sel of ['.pfx-flare', '.pfx-wash', '.pfx-sun', '.pfx-ring', '.robot-halo']) {
      expect(el.querySelector(sel)).toBeTruthy();
    }
  });
});
