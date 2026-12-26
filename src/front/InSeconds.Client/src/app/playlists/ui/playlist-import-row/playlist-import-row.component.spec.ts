import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { PlaylistImport } from '../../domain/imports';
import { PlaylistImportRowComponent } from './playlist-import-row.component';

const item: PlaylistImport = { id: 'a', link: 'l', title: 'Sons du week-end', coverUrl: null, status: 'preparing', done: 38, total: 100, ahead: 0, errorCode: null };

describe('PlaylistImportRowComponent', () => {
  function render(value: PlaylistImport) {
    TestBed.configureTestingModule({ providers: [provideTranslateService()] });
    const fixture = TestBed.createComponent(PlaylistImportRowComponent);
    fixture.componentRef.setInput('item', value);
    fixture.componentRef.setInput('errorKey', 'errors.playlists.not_enough_tracks');
    fixture.detectChanges();
    return { fixture, el: fixture.nativeElement as HTMLElement };
  }
  const find = (el: HTMLElement, id: string) => el.querySelector<HTMLElement>(`[data-testid="${id}"]`);

  it('montre l\'avancement et permet de retirer', () => {
    const { fixture, el } = render(item);
    const removed = vi.fn();
    fixture.componentInstance.removed.subscribe(removed);

    expect(find(el, 'import-meta')!.textContent).toContain('playlists.import.preparing');
    expect(el.querySelector('app-import-ring')).not.toBeNull();
    expect(find(el, 'import-retry')).toBeNull();
    find(el, 'import-remove')!.click();
    expect(removed).toHaveBeenCalledOnce();
  });

  it('dit combien passent avant', () => {
    expect(find(render({ ...item, status: 'waiting', done: 0, ahead: 1 }).el, 'import-meta')!.textContent).toContain('playlists.import.waitingOne');
  });

  it('après un échec, dit la raison et propose de réessayer', () => {
    const { fixture, el } = render({ ...item, status: 'failed', errorCode: 'playlists.not_enough_tracks' });
    const retried = vi.fn();
    fixture.componentInstance.retried.subscribe(retried);

    expect(find(el, 'import-meta')!.textContent).toContain('errors.playlists.not_enough_tracks');
    find(el, 'import-retry')!.click();
    expect(retried).toHaveBeenCalledOnce();
  });
});
