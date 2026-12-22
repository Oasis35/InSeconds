import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { AdminSilentSearch } from '../../../domain/silent-search';
import { SilentSyncComponent } from './silent-sync.component';

const RUNNING: AdminSilentSearch = { replaced: 5, withoutVersion: 3, left: 12, state: 'running', since: '2026-12-22T09:00:00Z' };

describe('SilentSyncComponent', () => {
  let fixture: ComponentFixture<SilentSyncComponent>;

  function render(search: AdminSilentSearch): void {
    TestBed.configureTestingModule({ imports: [SilentSyncComponent], providers: [provideTranslateService({ lang: 'fr' })] });
    fixture = TestBed.createComponent(SilentSyncComponent);
    fixture.componentRef.setInput('search', search);
    fixture.detectChanges();
  }

  const el = (id: string) => (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>(`[data-testid="${id}"]`);

  it('montre la part des remplacés et des sans solution, le reste vide', () => {
    render(RUNNING);

    expect(el('sync-bar-replaced')!.style.width).toBe('25%');
    expect(el('sync-bar-without')!.style.width).toBe('15%');
    expect(el('sync-counts')!.textContent).toContain('admin.playlists.sync.counts');
  });

  it.each([
    ['running', 'var(--text-light)'], ['done', 'var(--color-success)'], ['unavailable', 'var(--color-warn)'], ['stalled', 'var(--color-warn)'], ['idle', 'var(--text-light)'],
  ] as const)('l\'état %s a son libellé, sa couleur et sa ligne d\'explication', (state, color) => {
    render({ ...RUNNING, state, since: state === 'idle' ? null : RUNNING.since });

    expect(el('sync-state')!.textContent).toBe(`admin.playlists.sync.state.${state}`);
    expect(el('sync-state')!.style.color).toBe(color);
    expect(el('sync-note')!.textContent).toBe(`admin.playlists.sync.note.${state}`);
  });

  it('une recherche finie à une date inconnue n\'a pas de ligne d\'explication', () => {
    render({ replaced: 0, withoutVersion: 0, left: 0, state: 'done', since: null });

    expect(el('sync-note')).toBeNull();
    expect(el('sync-bar-replaced')!.style.width).toBe('0%');
  });
});
