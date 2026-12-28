import { Component, inject } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { AdminGroupsStore } from '../../data-access/groups.store';
import { fakeAdminGroupsApi, provideAdminGroupsApiFake } from '../../data-access/testing/fake-admin-groups-api';
import { GroupsSectionPage } from './groups-section.page';

const seen: unknown[] = [];

@Component({ template: '' })
class ChildComponent {
  constructor() {
    seen.push(inject(AdminGroupsStore));
  }
}

@Component({ template: '' })
class ElsewhereComponent {}

describe('GroupsSectionPage', () => {
  it('la liste et la page d\'un groupe ont le même store ; quitter Groupes l\'oublie', async () => {
    seen.length = 0;
    TestBed.configureTestingModule({ providers: [
      provideAdminGroupsApiFake(fakeAdminGroupsApi()),
      provideRouter([
        { path: 'liste', component: GroupsSectionPage, children: [{ path: '', component: ChildComponent }, { path: ':id/fiche', component: ChildComponent }] },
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
