import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { TrackChartDialogComponent } from './track-chart-dialog.component';
import type { TrackResultRow } from './track-results-list.component';

describe('TrackChartDialogComponent', () => {
  const row = (over: Partial<TrackResultRow> = {}): TrackResultRow => ({
    position: 1, artist: 'Daft Punk', title: 'Around the World', coverUrl: null, artistCorrect: true, titleCorrect: false,
    listenedSeconds: 2, averageSecondsWhenCorrect: 3, score: 700, deezerTrackId: 1, distribution: [], notFoundCount: 0, ...over,
  });

  function render(data: TrackResultRow) {
    TestBed.configureTestingModule({ providers: [provideTranslateService({ fallbackLang: 'fr' }), { provide: DIALOG_DATA, useValue: { row: data } }, { provide: DialogRef, useValue: { close: vi.fn(), containerInstance: null } }] });
    const fixture = TestBed.createComponent(TrackChartDialogComponent);
    fixture.detectChanges();
    return fixture;
  }

  it("titre la fenêtre du morceau et de l'artiste", () => {
    const element = render(row()).nativeElement as HTMLElement;

    expect(element.querySelector('h2')!.textContent).toContain('Daft Punk - Around the World');
    expect(element.textContent).toContain('gameplay.trackList.guessTimeTitle');
  });

  it("surligne le temps du joueur quand il a trouvé l'artiste ou le titre", () => {
    const fixture = render(row());

    expect((fixture.componentInstance as unknown as { found: boolean }).found).toBe(true);
  });

  it("ne surligne aucun temps quand le joueur n'a rien trouvé", () => {
    const fixture = render(row({ artistCorrect: false, titleCorrect: false }));

    expect((fixture.componentInstance as unknown as { found: boolean }).found).toBe(false);
  });
});
