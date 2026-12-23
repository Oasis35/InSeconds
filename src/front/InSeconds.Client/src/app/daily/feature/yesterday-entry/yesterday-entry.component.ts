import { isPlatformBrowser } from '@angular/common';
import { ChangeDetectionStrategy, Component, OnInit, PLATFORM_ID, inject, signal } from '@angular/core';
import { yesterdayUtc } from '../../../core/game-day/game-day';
import { LanguageService } from '../../../core/i18n/language.service';
import { DailyApi } from '../../data-access/daily.api';
import { provideDailyApi } from '../../data-access/daily.providers';
import { Yesterday, yesterdayOf } from '../../domain/archive';
import { YesterdayCardComponent } from '../../ui/yesterday-card/yesterday-card.component';

/**
 * L'entrée « Hier » de l'accueil (`HOME_MODE_ENTRIES`, la dernière rubrique), pour tout le monde, invité compris : la route publique des réponses de la veille. Pas de défi
 * publié, moins de joueurs que le seuil ou une panne : rien ne s'affiche, l'accueil n'en dépend pas.
 */
@Component({
  selector: 'app-yesterday-entry',
  imports: [YesterdayCardComponent],
  providers: [provideDailyApi()],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block', '(document:visibilitychange)': 'refresh()' },
  template: `
    @if (day(); as day) {
      <app-yesterday-card class="mt-(--space-block)" [day]="day" [lang]="language.current()" />
    }
  `,
})
export class YesterdayEntryComponent implements OnInit {
  protected readonly language = inject(LanguageService);
  private readonly api = inject(DailyApi);
  private readonly browser = isPlatformBrowser(inject(PLATFORM_ID));
  protected readonly day = signal<Yesterday | null>(null);

  /** Le jour lu : une app restée ouverte après minuit UTC relit la nouvelle veille au retour sur l'onglet. */
  private asked = '';

  ngOnInit(): void {
    if (this.browser) void this.refresh();
  }

  protected async refresh(): Promise<void> {
    const date = yesterdayUtc(new Date());
    if (date === this.asked) return;
    this.asked = date;
    let day: Yesterday | null = null;
    try {
      const archive = await this.api.archiveDay(date);
      day = archive ? yesterdayOf(archive) : null;
    } catch {
      // Un plus, jamais une panne de l'accueil.
    }
    if (date === this.asked) this.day.set(day);
  }
}
