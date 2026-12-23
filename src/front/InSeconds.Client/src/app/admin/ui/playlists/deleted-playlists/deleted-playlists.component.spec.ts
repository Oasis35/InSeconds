import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { adminDeletedPlaylist } from '../../../data-access/testing/fake-admin-playlists-api';
import { DeletedPlaylistsComponent } from './deleted-playlists.component';

describe('DeletedPlaylistsComponent', () => {
  const DAY = 86_400_000;

  function render(inputs: Record<string, unknown>) {
    TestBed.configureTestingModule({ providers: [provideTranslateService()] });
    const fixture = TestBed.createComponent(DeletedPlaylistsComponent);
    for (const [key, value] of Object.entries(inputs)) fixture.componentRef.setInput(key, value);
    fixture.detectChanges();
    return { fixture, el: fixture.nativeElement as HTMLElement };
  }

  it('montre le titre, l\'origine et « supprimée par son créateur », jamais un pseudo', () => {
    const { el } = render({ playlists: [adminDeletedPlaylist({ title: 'Vieux tubes', kind: 'spotify', announced: 40 })] });

    expect(el.querySelector('[data-testid="deleted-title"]')?.textContent).toContain('Vieux tubes');
    expect(el.textContent).toContain('admin.playlists.kind.spotify');
    expect(el.textContent).toContain('admin.playlists.deleted.byCreator');
  });

  it('une playlist sans titre garde une ligne lisible', () => {
    const { el } = render({ playlists: [adminDeletedPlaylist({ title: null })] });

    expect(el.querySelector('[data-testid="deleted-title"]')?.textContent).toContain('admin.playlists.deleted.untitled');
  });

  it('dit depuis combien de temps elle est supprimée et dans combien l\'effacement automatique', () => {
    const now = Date.now();
    const { el } = render({ playlists: [adminDeletedPlaylist({ deletedAt: new Date(now - 3 * DAY).toISOString(), purgeAt: new Date(now + 177 * DAY).toISOString() })] });

    const dates = el.querySelector('[data-testid="deleted-dates"]')?.textContent?.replace(/\s+/g, ' ') ?? '';
    expect(dates).toContain('admin.playlists.deleted.ago.other');
    expect(dates).toContain('admin.playlists.deleted.erase.other');
  });

  it('émet la playlist demandée, et les boutons attendent pendant un effacement', () => {
    const playlist = adminDeletedPlaylist({ playlistId: 7 });
    const { fixture, el } = render({ playlists: [playlist] });
    const asked = vi.fn();
    fixture.componentInstance.eraseAsked.subscribe(asked);

    el.querySelector<HTMLButtonElement>('[data-testid="deleted-erase"]')!.click();
    expect(asked).toHaveBeenCalledWith(playlist);

    fixture.componentRef.setInput('erasing', 7);
    fixture.detectChanges();
    expect(el.querySelector<HTMLButtonElement>('[data-testid="deleted-erase"]')!.disabled).toBe(true);
  });
});
