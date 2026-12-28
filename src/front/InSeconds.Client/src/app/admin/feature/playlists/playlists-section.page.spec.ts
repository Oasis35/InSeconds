import { Component, inject } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { AdminPlaylistsStore } from '../../data-access/playlists.store';
import { fakeAdminPlaylistsApi, provideAdminPlaylistsApiFake } from '../../data-access/testing/fake-admin-playlists-api';
import { PlaylistsSectionPage } from './playlists-section.page';

const seen: unknown[] = [];

@Component({ template: '' })
class ChildComponent {
  constructor() {
    seen.push(inject(AdminPlaylistsStore));
  }
}

@Component({ template: '' })
class ElsewhereComponent {}

describe('PlaylistsSectionPage', () => {
  it('la liste et la page d\'une playlist ont le même store ; quitter Playlists l\'oublie', async () => {
    seen.length = 0;
    TestBed.configureTestingModule({ providers: [
      provideAdminPlaylistsApiFake(fakeAdminPlaylistsApi()),
      provideRouter([
        { path: 'liste', component: PlaylistsSectionPage, children: [{ path: '', component: ChildComponent }, { path: ':id/fiche', component: ChildComponent }] },
        { path: 'ailleurs', component: ElsewhereComponent },
      ]),
    ] });
    const harness = await RouterTestingHarness.create();
    for (const url of ['/liste', '/liste/1/fiche', '/ailleurs', '/liste']) await harness.navigateByUrl(url);
    expect(seen).toHaveLength(3);
    expect(seen[1]).toBe(seen[0]);
    expect(seen[2]).not.toBe(seen[0]);
  });
});
