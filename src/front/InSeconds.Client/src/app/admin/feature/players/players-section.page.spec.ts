import { Component, inject } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { AdminPlayersStore } from '../../data-access/players.store';
import { fakeAdminPlayersApi, provideAdminPlayersApiFake } from '../../data-access/testing/fake-admin-players-api';
import { fakeCatalogueApi, provideCatalogueApiFake } from '../../data-access/testing/fake-catalogue-api';
import { PlayersSectionPage } from './players-section.page';

const seen: unknown[] = [];

@Component({ template: '' })
class ChildComponent {
  constructor() {
    seen.push(inject(AdminPlayersStore));
  }
}

@Component({ template: '' })
class ElsewhereComponent {}

describe('PlayersSectionPage', () => {
  it('la liste et la page d\'un joueur ont le même store ; quitter Joueurs l\'oublie', async () => {
    seen.length = 0;
    TestBed.configureTestingModule({ providers: [
      provideAdminPlayersApiFake(fakeAdminPlayersApi()), provideCatalogueApiFake(fakeCatalogueApi()),
      provideRouter([
        { path: 'joueurs', component: PlayersSectionPage, children: [{ path: '', component: ChildComponent }, { path: ':id/fiche', component: ChildComponent }] },
        { path: 'ailleurs', component: ElsewhereComponent },
      ]),
    ] });
    const harness = await RouterTestingHarness.create();
    for (const url of ['/joueurs', '/joueurs/a/fiche', '/ailleurs', '/joueurs']) await harness.navigateByUrl(url);
    expect(seen).toHaveLength(3);
    expect(seen[1]).toBe(seen[0]);
    expect(seen[2]).not.toBe(seen[0]);
  });
});
