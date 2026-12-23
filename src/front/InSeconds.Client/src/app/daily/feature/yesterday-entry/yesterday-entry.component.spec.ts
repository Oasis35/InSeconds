import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideTranslateService } from '@ngx-translate/core';
import { yesterdayUtc } from '../../../core/game-day/game-day';
import { DailyApi } from '../../data-access/daily.api';
import { ArchiveDay } from '../../domain/archive';
import { YesterdayEntryComponent } from './yesterday-entry.component';

describe('YesterdayEntryComponent', () => {
  const day = (hasStats: boolean) => ({
    date: '2026-12-22', hasStats, tracks: [{ position: 1, artist: 'Eminem', title: 'Stan', notFoundPercent: hasStats ? 19 : null }],
  }) as unknown as ArchiveDay;

  async function render(archiveDay: (date: string) => Promise<ArchiveDay | null>) {
    const asked = vi.fn(archiveDay);
    TestBed.configureTestingModule({ providers: [provideTranslateService(), provideRouter([])] });
    TestBed.overrideComponent(YesterdayEntryComponent, { set: { providers: [{ provide: DailyApi, useValue: { archiveDay: asked } }] } });
    const fixture = TestBed.createComponent(YesterdayEntryComponent);
    await fixture.whenStable();
    return { asked, card: (fixture.nativeElement as HTMLElement).querySelector('[data-testid="home-yesterday"]') };
  }

  it('lit le défi de la veille, jamais celui du jour', async () => {
    const { asked, card } = await render(() => Promise.resolve(day(true)));

    expect(asked).toHaveBeenCalledExactlyOnceWith(yesterdayUtc(new Date()));
    expect(card?.textContent).toContain('Eminem');
  });

  it.each([
    ['sous le seuil de joueurs', () => Promise.resolve(day(false))],
    ['sans défi publié hier', () => Promise.resolve(null)],
    ['en panne', () => Promise.reject(new Error('panne'))],
  ])('rien %s', async (_, archiveDay) => {
    expect((await render(archiveDay)).card).toBeNull();
  });
});
