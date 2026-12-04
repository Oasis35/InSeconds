import { Component, signal } from '@angular/core';
import { Contributor } from '../../../domain/contributions';
import { contributor } from '../../../data-access/testing/fake-catalogue-api';
import { renderHost } from '../../testing/host';
import { PlayerContributionsComponent } from './player-contributions.component';

@Component({
  imports: [PlayerContributionsComponent],
  template: `<app-player-contributions [contributor]="value()" [status]="status()" />`,
})
class HostComponent {
  readonly value = signal<Contributor | null>(contributor());
  readonly status = signal<'idle' | 'loading' | 'error'>('idle');
}

describe('PlayerContributionsComponent', () => {
  const text = (element: HTMLElement, id: string) => element.querySelector(`[data-testid="${id}"]`)?.textContent?.trim();

  it('compte les propositions par décision', () => {
    const { element } = renderHost(HostComponent);

    expect(text(element, 'contributions-proposed')).toBe('12');
    expect(text(element, 'contributions-added')).toBe('8');
    expect(text(element, 'contributions-dismissed')).toBe('3');
    expect(text(element, 'contributions-pending')).toBe('1');
  });

  it('montre les dernières propositions (titre, artiste, date et décision)', () => {
    const { element } = renderHost(HostComponent);

    const rows = element.querySelectorAll('[data-testid="contribution"]');
    expect(rows).toHaveLength(3);
    expect(rows[1].textContent).toContain('Blinding Lights');
    expect(rows[1].textContent).toContain('The Weeknd');
    expect(rows[1].querySelector('[data-testid="contribution-status"]')?.textContent).toContain('01/12');
    expect(rows[1].querySelector('[data-testid="contribution-status"]')?.textContent).toContain('admin.players.contributions.outcome.added');
  });

  it('montre les votes donnés : choix, date et décision, avec leur nombre', () => {
    const { element } = renderHost(HostComponent);

    expect(text(element, 'contributions-voted')).toContain('admin.players.contributions.voted');
    const rows = element.querySelectorAll('[data-testid="contribution-vote"]');
    expect(rows).toHaveLength(2);
    expect(rows[0].textContent).toContain('Moi... Lolita');
    expect(rows[0].querySelector('[data-testid="contribution-vote-status"]')?.textContent).toContain('admin.players.contributions.choice.yes');
    expect(rows[1].querySelector('[data-testid="contribution-vote-status"]')?.textContent).toContain('admin.players.contributions.choice.unknown');
    expect(rows[1].querySelector('[data-testid="contribution-vote-status"]')?.textContent).toContain('admin.players.contributions.outcome.added');
  });

  it('sans vote donné, pas de section des votes', () => {
    const { host, fixture, element } = renderHost(HostComponent);
    host.value.set(contributor({ voted: 0, votes: [] }));
    fixture.detectChanges();

    expect(element.querySelector('[data-testid="contributions-voted"]')).toBeNull();
    expect(element.querySelector('[data-testid="contributions-votes"]')).toBeNull();
  });

  it('« Tout l\'historique » déplie au-delà de trois propositions, puis replie', () => {
    const { host, fixture, element, click } = renderHost(HostComponent);
    expect(element.querySelector('[data-testid="contributions-all"]')).toBeNull();

    const extra = { deezerTrackId: 9, artist: 'A', title: 'Quatrième', proposedAt: '2026-11-20T10:00:00Z', outcome: 'added' as const, decidedAt: null };
    host.value.set(contributor({ recent: [...contributor().recent, extra] }));
    fixture.detectChanges();
    expect(element.querySelectorAll('[data-testid="contribution"]')).toHaveLength(3);

    click('contributions-all');
    expect(element.querySelectorAll('[data-testid="contribution"]')).toHaveLength(4);

    click('contributions-all');
    expect(element.querySelectorAll('[data-testid="contribution"]')).toHaveLength(3);
  });

  it('dit l\'erreur de lecture quand aucune fiche n\'a été lue', () => {
    const { host, fixture, element } = renderHost(HostComponent);
    host.value.set(null);
    host.status.set('error');
    fixture.detectChanges();

    expect(element.querySelector('[data-testid="contributions-error"]')).not.toBeNull();
    expect(element.querySelector('[data-testid="contributions-counts"]')).toBeNull();
  });
});
