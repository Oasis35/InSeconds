import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { Router, RouterLink, provideRouter } from '@angular/router';
import { provideTranslateService } from '@ngx-translate/core';
import { flushMicrotasks } from '../../../core/testing/settle';
import { CHALLENGE, FakePlaylistsApi, provideFakePlaylistsApi } from '../../data-access/testing/fake-playlists-api';
import { PlaylistLauncher } from '../launch/playlist-launcher';
import { AddPlaylistSheetComponent } from './add-playlist-sheet.component';

describe('AddPlaylistSheetComponent', () => {
  let api: FakePlaylistsApi;

  function render(offerCompose = false, appleMusicOpen = false) {
    api = new FakePlaylistsApi();
    const ref = { close: vi.fn(), disableClose: false };
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(), provideRouter([]), provideFakePlaylistsApi(api), PlaylistLauncher,
        { provide: DialogRef, useValue: ref }, { provide: DIALOG_DATA, useValue: { offerCompose, appleMusicOpen } },
      ],
    });
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const fixture = TestBed.createComponent(AddPlaylistSheetComponent);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const settle = async () => { await flushMicrotasks(); await fixture.whenStable(); fixture.detectChanges(); };
    const find = <T extends HTMLElement>(id: string) => el.querySelector<T>(`[data-testid="${id}"]`);
    const type = async (value: string) => {
      const input = find<HTMLInputElement>('playlists-tile-input')!;
      input.value = value;
      input.dispatchEvent(new Event('input'));
      await settle();
    };
    const submit = async () => { find('playlists-tile-submit')!.click(); await settle(); };
    return { fixture, find, type, submit, ref, navigate };
  }

  it('un champ vide sans « Jouer », et aucune lecture du presse-papiers', async () => {
    const readText = vi.spyOn(navigator.clipboard, 'readText');
    const { find } = render();

    expect(find<HTMLInputElement>('playlists-tile-input')!.value).toBe('');
    expect(find('playlists-tile-submit')).toBeNull();
    expect(readText).not.toHaveBeenCalled();
    readText.mockRestore();
  });

  it.each([[false, 'playlists.create.placeholder'], [true, 'playlists.create.placeholderAppleMusic']])('le champ dit les services ouverts (Apple Music : %s)', (open, key) => {
    expect(render(false, open).find<HTMLInputElement>('playlists-tile-input')!.placeholder).toBe(key);
  });

  it('un lien tapé fait apparaître « Jouer », qui crée le défi, ouvre le jeu en démarrage direct et ferme la feuille', async () => {
    const { type, submit, ref, navigate } = render();
    api.outcomes = [{ kind: 'ok', challenge: CHALLENGE }];
    await type('https://link.deezer.com/s/3xK9');

    await submit();

    expect(api.calls).toEqual(['create:https://link.deezer.com/s/3xK9']);
    expect(navigate).toHaveBeenCalledWith(['/p', CHALLENGE.code], { state: { autoStart: true } });
    expect(ref.close).toHaveBeenCalled();
  });

  it('un défi qui demande un choix (petite playlist) mène à l\'écran du défi prêt, avec le défi', async () => {
    const { type, submit, navigate } = render();
    const small = { ...CHALLENGE, smallPlaylist: true };
    api.outcomes = [{ kind: 'ok', challenge: small }];
    await type('https://link.deezer.com/s/3xK9');

    await submit();

    expect(navigate).toHaveBeenCalledWith(['/playlists/new'], { state: { challenge: small } });
  });

  it('un refus est dit sous le champ, la feuille reste et le texte aussi', async () => {
    const { find, type, submit, ref } = render();
    api.outcomes = [{ kind: 'playlist_not_found' }];
    await type('https://link.deezer.com/s/3xK9');

    await submit();

    expect(find('playlists-tile-error')?.textContent?.trim()).toBe('errors.playlists.playlist_not_found');
    expect(find<HTMLInputElement>('playlists-tile-input')!.value).toBe('https://link.deezer.com/s/3xK9');
    expect(ref.close).not.toHaveBeenCalled();
    expect(ref.disableClose).toBe(false);
  });

  it('« Annuler » ferme la feuille', () => {
    const { find, ref } = render();

    find('playlists-tile-cancel')!.click();

    expect(ref.close).toHaveBeenCalled();
  });

  it('la composition à la main n\'est proposée qu\'à qui n\'a pas de playlist, et dit à l\'écran de l\'ouvrir d\'emblée', () => {
    expect(render(false).find('playlists-tile-compose')).toBeNull();
    TestBed.resetTestingModule();

    const { fixture, find } = render(true);
    expect(find('playlists-tile-compose')?.getAttribute('href')).toBe('/playlists/new');
    expect(fixture.debugElement.query(By.css('[data-testid="playlists-tile-compose"]')).injector.get(RouterLink).state).toEqual({ compose: true });
  });
});
