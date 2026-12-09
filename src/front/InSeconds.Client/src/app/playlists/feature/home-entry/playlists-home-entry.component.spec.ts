import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideTranslateService } from '@ngx-translate/core';
import { SessionStore } from '../../../core/session/session.store';
import { PlaylistsHomeEntryComponent } from './playlists-home-entry.component';

describe('PlaylistsHomeEntryComponent', () => {
  const player = (permissions: string[]) => ({ id: 'p1', pseudo: 'Alice', email: 'a@example.com', isGuest: false, isAdmin: false, permissions });

  function render(permissions: string[] | null) {
    TestBed.configureTestingModule({ providers: [provideTranslateService(), provideRouter([])] });
    if (permissions) TestBed.inject(SessionStore).signedIn(player(permissions));
    const fixture = TestBed.createComponent(PlaylistsHomeEntryComponent);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('montre la tuile à un testeur, avec le bouton vers la création', () => {
    const element = render(['players.tester']);

    expect(element.querySelector('[data-testid="playlists-tile"]')).not.toBeNull();
    expect(element.querySelector('[data-testid="playlists-tile-cta"]')?.getAttribute('href')).toBe('/playlists/new');
  });

  it('ne montre rien à un compte sans le droit testeur', () => {
    expect(render(['catalogue.contribute']).querySelector('[data-testid="playlists-tile"]')).toBeNull();
  });

  it('ne montre rien à un visiteur sans identité', () => {
    expect(render(null).querySelector('[data-testid="playlists-tile"]')).toBeNull();
  });
});
