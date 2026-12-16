import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { HomePage } from './home';
import { PARTY_AUDIO_FACTORY } from '../../party/party-audio';

describe('HomePage', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [HomePage],
      providers: [provideRouter([]), { provide: PARTY_AUDIO_FACTORY, useValue: vi.fn(() => null) }],
    }).compileComponents();
  });

  it('renders hero, about and contact in order', async () => {
    const fixture = TestBed.createComponent(HomePage);
    fixture.detectChanges();
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    const tags = Array.from(el.children).map((c) => c.tagName.toLowerCase());
    expect(tags).toEqual(['app-hero', 'app-about', 'app-contact']);
  });

  it('keeps the in-page anchors the nav links to', async () => {
    const fixture = TestBed.createComponent(HomePage);
    fixture.detectChanges();
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('#top')).toBeTruthy();
    expect(el.querySelector('#about')).toBeTruthy();
    expect(el.querySelector('#contact')).toBeTruthy();
  });
});
