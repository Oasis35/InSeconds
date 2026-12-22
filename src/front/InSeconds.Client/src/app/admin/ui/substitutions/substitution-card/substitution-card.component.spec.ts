import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { adminSubstitution as substitution } from '../../../data-access/testing/fake-admin-substitutions-api';
import { SubstitutionCardComponent, SubstitutionPlayState } from './substitution-card.component';

@Component({
  imports: [SubstitutionCardComponent],
  template: `<ul><li appSubstitutionCard [substitution]="item()" [playState]="play()" (listen)="events.push('listen')" (confirm)="events.push('confirm')" (reject)="events.push('reject')" (restore)="events.push('restore')" (changeRequested)="events.push('change')"></li></ul>`,
})
class HostComponent {
  readonly item = signal(substitution());
  readonly play = signal<SubstitutionPlayState>('idle');
  readonly events: string[] = [];
}

describe('SubstitutionCardComponent', () => {
  function create() {
    TestBed.configureTestingModule({ imports: [HostComponent], providers: [provideTranslateService()] });
    const fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
    return { fixture, host: fixture.componentInstance, el: fixture.nativeElement as HTMLElement };
  }

  it('montre l\'original avec son lien Deezer, le remplaçant, l\'écart et les raisons', () => {
    const { el } = create();

    expect(el.querySelector('[data-testid="substitution-original"]')?.textContent).toContain('One Day');
    expect(el.querySelector('[data-testid="substitution-original-link"]')?.getAttribute('href')).toBe('https://www.deezer.com/track/11');
    expect(el.querySelector('[data-testid="substitution-replacement-name"]')?.textContent).toContain('One Day (Remix)');
    expect(el.querySelector('[data-testid="substitution-gap"]')).not.toBeNull();
    expect(el.querySelectorAll('[data-testid="substitution-reason"]').length).toBe(2);
  });

  it('émet l\'écoute, « c\'est bon » et « refuser »', () => {
    const { fixture, host, el } = create();

    (el.querySelector('[data-testid="listen-substitution"]') as HTMLButtonElement).click();
    (el.querySelector('[data-testid="confirm-substitution"]') as HTMLButtonElement).click();
    (el.querySelector('[data-testid="reject-substitution"]') as HTMLButtonElement).click();
    fixture.detectChanges();

    (el.querySelector('[data-testid="change-substitution"]') as HTMLButtonElement).click();

    expect(host.events).toEqual(['listen', 'confirm', 'reject', 'change']);
  });

  it('une ligne relue n\'offre plus « c\'est bon », un refus offre « rétablir »', () => {
    const { fixture, host, el } = create();

    host.item.set(substitution({ decision: 'confirmed' }));
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="confirm-substitution"]')).toBeNull();
    expect(el.querySelector('[data-testid="substitution-reviewed"]')).not.toBeNull();

    host.item.set(substitution({ rejected: true }));
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="restore-substitution"]')).not.toBeNull();
    expect(el.querySelector('[data-testid="reject-substitution"]')).toBeNull();
  });

  it('une ligne refusée qui était choisie ne montre que « refusé »', () => {
    const { fixture, host, el } = create();

    host.item.set(substitution({ rejected: true, decision: 'chosen' }));
    fixture.detectChanges();

    expect(el.querySelector('[data-testid="substitution-rejected"]')).not.toBeNull();
    expect(el.querySelector('[data-testid="substitution-chosen"]')).toBeNull();
  });

  it('le bouton ▶ suit l\'état de lecture', () => {
    const { fixture, host, el } = create();

    host.play.set('playing');
    fixture.detectChanges();

    expect(el.querySelector('[data-testid="listen-substitution"]')?.getAttribute('data-state')).toBe('playing');
  });
});
