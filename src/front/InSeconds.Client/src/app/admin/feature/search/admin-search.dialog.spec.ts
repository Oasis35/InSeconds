import { DialogRef } from '@angular/cdk/dialog';
import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { AdminSearchApi } from '../../data-access/admin-search.api';
import { AdminSearchStore } from '../../data-access/admin-search.store';
import { AdminSearchDialog } from './admin-search.dialog';

describe('AdminSearchDialog', () => {
  const close = vi.fn();

  async function render() {
    const api = {
      load: vi.fn(async () => ({
        index: { players: [{ id: 'p1', pseudo: 'Bob' }], groups: [], tracks: [{ id: 10, artist: 'Abba', title: 'Waterloo' }] },
        failed: false,
      })),
    };
    TestBed.configureTestingModule({
      providers: [provideTranslateService(), AdminSearchStore, { provide: AdminSearchApi, useValue: api }, { provide: DialogRef, useValue: { close } }],
    });
    const fixture = TestBed.createComponent(AdminSearchDialog);
    const element = fixture.nativeElement as HTMLElement;
    const settle = async () => {
      await fixture.whenStable();
      await new Promise<void>(resolve => setTimeout(resolve, 0));
      fixture.detectChanges();
    };
    fixture.detectChanges();
    await settle();
    const type = async (text: string) => {
      const field = element.querySelector('[data-testid="admin-search-field"]') as HTMLInputElement;
      field.value = text;
      field.dispatchEvent(new Event('input'));
      await settle();
    };
    return { api, element, type };
  }

  it("lit les listes à l'ouverture et invite à taper avant tout texte", async () => {
    const { api, element } = await render();

    expect(api.load).toHaveBeenCalledTimes(1);
    expect(element.querySelector('[data-testid="search-hint"]')).not.toBeNull();
  });

  it('montre les résultats et rend le choix en fermant', async () => {
    const { element, type } = await render();

    await type('abba');
    (element.querySelector('[data-testid="search-hit-track"]') as HTMLElement).click();

    expect(close).toHaveBeenCalledWith({ kind: 'track', hit: { id: 10, artist: 'Abba', title: 'Waterloo' } });
  });

  it('dit que rien ne correspond', async () => {
    const { element, type } = await render();

    await type('zzz');

    expect(element.querySelector('[data-testid="search-empty"]')).not.toBeNull();
  });
});
