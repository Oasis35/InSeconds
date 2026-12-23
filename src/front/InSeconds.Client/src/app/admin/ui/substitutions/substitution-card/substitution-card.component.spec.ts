import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { adminSubstitution as substitution } from '../../../data-access/testing/fake-admin-substitutions-api';
import { SubstitutionCardComponent, SubstitutionPlayState } from './substitution-card.component';

@Component({
  imports: [SubstitutionCardComponent],
  template: `<ul><li appSubstitutionCard [substitution]="item()" [playState]="play()" (listen)="events.push('listen')" (confirm)="events.push('confirm')" (reject)="events.push('reject')" (restore)="events.push('restore')" (changeRequested)="events.push('change')" (playlistRequested)="events.push('playlist ' + $event)"></li></ul>`,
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

  it('« Utilisé dans » : une puce par playlist, qui demande la revue de cette playlist ; rien sans playlist', () => {
    const { fixture, host, el } = create();
    expect(el.querySelector('[data-testid="substitution-playlists"]')).toBeNull();

    host.item.set(substitution({ playlists: [{ id: 4, title: 'Mes tubes' }, { id: 9, title: 'Rock' }] }));
    fixture.detectChanges();
    const chips = [...el.querySelectorAll<HTMLButtonElement>('[data-testid="substitution-playlist"]')];
    expect(chips.map(c => c.textContent?.trim())).toEqual(['Mes tubes', 'Rock']);
    expect(el.querySelector('[data-testid="substitution-playlists-more"]')).toBeNull();

    chips[1].click();
    expect(host.events).toEqual(['playlist 9']);
  });

  it('au-delà de six playlists, le reste se résume en « et N autres »', () => {
    const { fixture, host, el } = create();
    host.item.set(substitution({ playlists: Array.from({ length: 9 }, (_, i) => ({ id: i + 1, title: `Playlist ${i + 1}` })) }));
    fixture.detectChanges();

    expect(el.querySelectorAll('[data-testid="substitution-playlist"]')).toHaveLength(6);
    expect(el.querySelector('[data-testid="substitution-playlists-more"]')?.textContent).toContain('admin.substitutions.usedInMore.other');

    host.item.set(substitution({ playlists: Array.from({ length: 7 }, (_, i) => ({ id: i + 1, title: `Playlist ${i + 1}` })) }));
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="substitution-playlists-more"]')?.textContent).toContain('admin.substitutions.usedInMore.one');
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
