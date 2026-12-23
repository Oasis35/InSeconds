import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { TranslateService } from '@ngx-translate/core';
import { AdminMutedTrack } from '../../../domain/admin-playlist';
import { renderHost } from '../../testing/host';
import { MutedTracksComponent } from './muted-tracks.component';

const many = (count: number): AdminMutedTrack[] => Array.from({ length: count }, (_, i) => ({ artist: `Artiste ${i + 1}`, title: `Titre ${i + 1}` }));

@Component({
  imports: [MutedTracksComponent],
  template: `<app-muted-tracks [tracks]="tracks()" [wide]="wide()" [resetKey]="key()" (exportRequested)="exports = exports + 1" />`,
})
class HostComponent {
  tracks = signal<AdminMutedTrack[] | null>(many(25));
  wide = signal(true);
  key = signal(1);
  exports = 0;
}

describe('MutedTracksComponent', () => {
  function render() {
    const rendered = renderHost(HostComponent);
    const rows = () => rendered.element.querySelectorAll('[data-testid="detail-silent"] li');
    const click = (testId: string) => {
      rendered.element.querySelector<HTMLButtonElement>(`[data-testid="${testId}"]`)!.click();
      rendered.fixture.detectChanges();
    };
    const search = (value: string) => {
      const input = rendered.element.querySelector<HTMLInputElement>('[data-testid="muted-search"]')!;
      input.value = value;
      input.dispatchEvent(new Event('input'));
      rendered.fixture.detectChanges();
    };
    return { ...rendered, rows, click, search };
  }

  it('sur PC, des pages de 10', () => {
    const { rows, click, element } = render();

    expect(rows()).toHaveLength(10);
    expect(element.querySelector<HTMLButtonElement>('[data-testid="muted-previous"]')!.disabled).toBe(true);
    click('muted-next');
    click('muted-next');

    expect(rows()).toHaveLength(5);
    expect(rows()[0].textContent).toContain('Titre 21');
    expect(element.querySelector<HTMLButtonElement>('[data-testid="muted-next"]')!.disabled).toBe(true);
  });

  it('une relecture qui raccourcit la liste ramène à la dernière page, jamais à une page vide', () => {
    const { rows, click, host, fixture, element } = render();
    click('muted-next');
    click('muted-next');

    host.tracks.set(many(12));
    fixture.detectChanges();
    expect(rows()).toHaveLength(2);
    expect(rows()[0].textContent).toContain('Titre 11');
    expect(element.querySelector<HTMLButtonElement>('[data-testid="muted-next"]')!.disabled).toBe(true);

    click('muted-previous');
    expect(rows()[0].textContent).toContain('Titre 1');
    expect(rows()).toHaveLength(10);

    // Une seule page : plus de pagination.
    host.tracks.set(many(4));
    fixture.detectChanges();
    expect(rows()).toHaveLength(4);
    expect(element.querySelector('[data-testid="muted-pager"]')).toBeNull();
  });

  it('dit la plage affichée et combien de titres « Voir N de plus » ajoute', () => {
    const { host, fixture, element, click } = render();
    const text = (testId: string) => element.querySelector(`[data-testid="${testId}"]`)?.textContent?.trim();
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('fr', { admin: { playlists: { detail: { muted: { range: '{{ from }} à {{ to }} sur {{ total }}', more: 'Voir {{ count }} de plus' } } } } });
    translate.use('fr');
    fixture.detectChanges();
    click('muted-next');
    expect(text('muted-range')).toBe('11 à 20 sur 25');

    host.wide.set(false);
    host.tracks.set(many(45));
    fixture.detectChanges();
    expect(text('muted-more')).toBe('Voir 20 de plus');
    click('muted-more');
    expect(text('muted-more')).toBe('Voir 5 de plus');
  });

  it('sur téléphone, 20 titres puis « Voir N de plus » jusqu\'au bout', () => {
    const { rows, click, host, fixture, element } = render();
    host.wide.set(false);
    host.tracks.set(many(45));
    fixture.detectChanges();

    expect(rows()).toHaveLength(20);
    click('muted-more');
    click('muted-more');

    expect(rows()).toHaveLength(45);
    expect(element.querySelector('[data-testid="muted-more"]')).toBeNull();
    expect(element.querySelector('[data-testid="muted-pager"]')).toBeNull();
  });

  it('la recherche revient à la première page ; aucune correspondance se dit', () => {
    const { rows, click, search, element } = render();
    click('muted-next');

    search('titre 2');
    expect(rows()[0].textContent).toContain('Titre 2');

    search('rien de tel');
    expect(rows()).toHaveLength(0);
    expect(element.querySelector('[data-testid="muted-no-match"]')).not.toBeNull();
  });

  it('une autre playlist repart sans recherche, à la première page', () => {
    const { rows, click, search, host, fixture, element } = render();
    search('titre');
    click('muted-next');

    host.key.set(2);
    fixture.detectChanges();

    expect(element.querySelector<HTMLInputElement>('[data-testid="muted-search"]')!.value).toBe('');
    expect(rows()[0].textContent).toContain('Titre 1');
  });

  it('« Exporter les muets (CSV) » est demandé à la page', () => {
    const { click, host } = render();

    click('muted-export');

    expect(host.exports).toBe(1);
  });

  it('les KO ont leur export, seulement quand il y en a', () => {
    const { click, host, fixture, element } = render();
    expect(element.querySelector('[data-testid="muted-export-ko"]')).toBeNull();

    host.tracks.set([{ artist: 'A', title: 'B', reason: 'not_found' }]);
    fixture.detectChanges();
    click('muted-export-ko');

    expect(host.exports).toBe(1);
  });

  it('aucun muet, ou liste pas en mémoire : un message, sans recherche ni export', () => {
    const { host, fixture, element } = render();

    host.tracks.set([]);
    fixture.detectChanges();
    expect(element.querySelector('[data-testid="detail-silent-none"]')).not.toBeNull();
    expect(element.querySelector('[data-testid="muted-export"]')).toBeNull();

    host.tracks.set(null);
    fixture.detectChanges();
    expect(element.querySelector('[data-testid="muted-unavailable"]')).not.toBeNull();
    expect(element.querySelector('[data-testid="muted-export"]')).toBeNull();
  });
});
