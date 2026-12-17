import { ChangeDetectionStrategy, Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { LanguageService } from '../../../core/i18n/language.service';
import { SessionStore } from '../../../core/session/session.store';
import { BrandComponent } from '../../../ui/brand/brand.component';
import { DecorBackgroundComponent } from '../../../ui/decor-background/decor-background.component';
import { HomeLegalLineComponent } from '../../../ui/legal-line/home-legal-line.component';
import { GroupNews } from '../../data-access/group-news';
import { PlaylistsApi } from '../../data-access/playlists.api';
import { GroupAlert, groupByMonth } from '../../domain/group-alert';
import { PLAYLISTS_TESTER_PERMISSION } from '../../domain/tester';
import { GroupChallengesComponent } from '../group-challenges/group-challenges.component';

/**
 * L'historique des défis de groupe (`/history/groups`) : tous les défis terminés du joueur (fini, clos ou joué par tout le groupe), regroupés par mois, du plus récent au plus
 * ancien, jusqu'à la purge des défis (90 jours après leur dernière partie). Chaque ligne ouvre la feuille du défi : qui a joué, les scores, sa place. Ce qui attend d'être joué
 * ou reste ouvert est dans « Tes playlists » (onglet « Défis de groupe »).
 */
@Component({
  selector: 'app-group-history-page',
  imports: [TranslatePipe, RouterLink, BrandComponent, DecorBackgroundComponent, HomeLegalLineComponent, GroupChallengesComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="da-bg min-h-app relative flex flex-col" style="color:var(--text-body)">
      <app-decor-background />
      <main class="relative mx-auto flex w-full max-w-lg flex-1 flex-col gap-4 overflow-x-clip px-5 pb-5 pt-2">
        <app-brand [homeLink]="true" />
        <div class="flex flex-col">
          <a routerLink="/history/daily" class="flex min-h-11 items-center text-sm text-(--text-muted)" data-testid="group-history-back">‹ {{ 'playlists.history.back' | translate }}</a>
          <h1 class="text-2xl font-bold" style="font-family:var(--font-display);color:var(--text-hi)">{{ 'playlists.history.title' | translate }}</h1>
        </div>
        @if (state() === 'loading') {
          <p class="text-sm text-(--text-muted)" data-testid="group-history-loading">{{ 'playlists.follow.loading' | translate }}</p>
        } @else if (months().length === 0) {
          <p class="text-sm text-(--text-muted)" data-testid="group-history-empty">{{ 'playlists.history.empty' | translate }}</p>
        } @else {
          <div class="rounded-(--radius-card) border border-(--border-medium) px-[18px] pb-3 pt-1 backdrop-blur" style="background:var(--bg-surface)" data-testid="group-history">
            @for (month of months(); track month.key) {
              <h2 class="mt-3 text-xs font-semibold text-(--text-muted)" data-testid="group-history-month">{{ monthLabel(month.date) }}</h2>
              <app-group-challenges [alerts]="month.alerts" [seen]="seen()" [headings]="false" />
            }
          </div>
        }
        <app-home-legal-line class="mt-auto" />
      </main>
    </div>
  `,
})
export class GroupHistoryPage {
  private readonly session = inject(SessionStore);
  private readonly api = inject(PlaylistsApi);
  private readonly language = inject(LanguageService);
  protected readonly seen = signal(inject(GroupNews).seen());

  protected readonly state = signal<'loading' | 'ready'>('loading');
  private readonly ended = signal<readonly GroupAlert[]>([]);
  protected readonly months = computed(() => groupByMonth(this.ended()));

  constructor() {
    effect(() => {
      if (this.session.has(PLAYLISTS_TESTER_PERMISSION) && this.session.isLinked()) untracked(() => void this.load());
      else if (this.session.loaded()) untracked(() => this.state.set('ready'));
    });
  }

  /** Le mois dit dans la langue du joueur (« décembre 2026 »), en UTC comme la fin des défis. */
  protected monthLabel(date: Date): string {
    const label = new Intl.DateTimeFormat(this.language.current() === 'en' ? 'en-GB' : 'fr-FR', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(date);
    return label.charAt(0).toUpperCase() + label.slice(1);
  }

  private async load(): Promise<void> {
    const alerts = await this.api.groupChallenges();
    this.ended.set((alerts ?? []).filter(alert => !alert.isActive));
    this.state.set('ready');
  }
}
