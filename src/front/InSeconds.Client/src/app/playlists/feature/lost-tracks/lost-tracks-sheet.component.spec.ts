import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { of } from 'rxjs';
import { flushMicrotasks } from '../../../core/testing/settle';
import { ModalService } from '../../../ui/modal/modal.service';
import { LostTrack } from '../../domain/challenge';
import { LOST_PAGE, LostTracksData, LostTracksSheetComponent } from './lost-tracks-sheet.component';

describe('LostTracksSheetComponent', () => {
  const tracks = (n: number): LostTrack[] => Array.from({ length: n }, (_, i) => ({ artist: `Artiste ${i}`, title: `Titre ${i}` }));

  function render(lost: LostTrack[], searchResult: boolean | null = true) {
    const found: LostTrack[] = [];
    const searches: unknown[] = [];
    let closed = false;
    const data: LostTracksData = { code: 'ABCD2345', lost, onFound: l => found.push(l) };
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(), { provide: DIALOG_DATA, useValue: data }, { provide: DialogRef, useValue: { close: () => (closed = true) } },
        { provide: ModalService, useValue: { openSheet: (_c: unknown, options: { data: unknown }) => { searches.push(options.data); return { closed: of(searchResult ?? undefined) }; } } },
      ],
    });
    const fixture = TestBed.createComponent(LostTracksSheetComponent);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const rows = () => el.querySelectorAll('[data-testid="lost-row"]');
    const settle = async () => { await flushMicrotasks(); await fixture.whenStable(); fixture.detectChanges(); };
    return { fixture, el, rows, settle, found, searches, isClosed: () => closed };
  }

  it('montre les premiers morceaux perdus, puis « + N autres » déplie le reste', () => {
    const { fixture, el, rows } = render(tracks(LOST_PAGE + 3));

    expect(rows()).toHaveLength(LOST_PAGE);
    expect(el.querySelector('[data-testid="lost-more"]')?.textContent).toContain('playlists.lost.more');

    el.querySelector<HTMLElement>('[data-testid="lost-more"]')!.click();
    fixture.detectChanges();

    expect(rows()).toHaveLength(LOST_PAGE + 3);
    expect(el.querySelector('[data-testid="lost-more"]')).toBeNull();
  });

  it('« Chercher » ouvre la recherche de ce morceau ; un ajout le sort de la liste et prévient l\'écran', async () => {
    const lost = tracks(3);
    const { rows, el, settle, found, searches } = render(lost);

    el.querySelectorAll<HTMLElement>('[data-testid="lost-find"]')[1].click();
    await settle();

    expect(searches).toEqual([{ code: 'ABCD2345', lost: lost[1] }]);
    expect(found).toEqual([lost[1]]);
    expect(rows()).toHaveLength(2);
  });

  it('une recherche fermée sans ajout ne change rien', async () => {
    const { rows, el, settle, found } = render(tracks(2), null);

    el.querySelector<HTMLElement>('[data-testid="lost-find"]')!.click();
    await settle();

    expect(found).toEqual([]);
    expect(rows()).toHaveLength(2);
  });

  it('le dernier morceau retrouvé ferme le panneau', async () => {
    const { el, settle, isClosed } = render(tracks(1));

    el.querySelector<HTMLElement>('[data-testid="lost-find"]')!.click();
    await settle();

    expect(isClosed()).toBe(true);
  });
});
