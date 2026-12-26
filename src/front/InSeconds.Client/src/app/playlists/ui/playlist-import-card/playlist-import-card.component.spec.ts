import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideTranslateService } from '@ngx-translate/core';
import { PlaylistImport } from '../../domain/imports';
import { PlaylistImportCardComponent } from './playlist-import-card.component';

const item: PlaylistImport = { id: 'a', link: 'l', title: 'Sons du week-end', coverUrl: null, status: 'preparing', done: 38, total: 100, ahead: 0, errorCode: null };

describe('PlaylistImportCardComponent', () => {
  function render(value: PlaylistImport): HTMLElement {
    TestBed.configureTestingModule({ providers: [provideTranslateService(), provideRouter([])] });
    const fixture = TestBed.createComponent(PlaylistImportCardComponent);
    fixture.componentRef.setInput('item', value);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('montre l\'avancement et mène à « Tes playlists », sans ▶', () => {
    const el = render(item);
    expect(el.querySelector('[data-testid="import-card-meta"]')!.textContent).toContain('38 / 100');
    expect(el.querySelector('a')!.getAttribute('href')).toBe('/playlists/new');
    expect(el.querySelector('button')).toBeNull();
  });

  it('dit « en attente » et « échec »', () => {
    expect(render({ ...item, status: 'waiting' }).textContent).toContain('playlists.import.waiting');
    TestBed.resetTestingModule();
    const failed = render({ ...item, status: 'failed' });
    expect(failed.textContent).toContain('playlists.import.failed');
    expect(failed.querySelector('app-import-ring')).toBeNull();
  });
});
