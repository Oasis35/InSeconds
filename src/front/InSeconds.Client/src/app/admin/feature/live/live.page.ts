import { ChangeDetectionStrategy, Component, DOCUMENT, DestroyRef, inject } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { errorMessageKey } from '../../../core/errors/error-messages';
import { LanguageService } from '../../../core/i18n/language.service';
import { AdminLiveStore } from '../../data-access/live.store';
import { LiveAboardComponent } from '../../ui/live/live-aboard/live-aboard.component';
import { LiveTracksComponent } from '../../ui/live/live-tracks/live-tracks.component';
import { AdminLoadErrorComponent } from '../../ui/load-state/admin-load-error.component';
import { ModeActivityComponent } from '../../ui/mode-activity/mode-activity.component';

/** Qui est à bord change vite : la page se relit à ce rythme, tant qu'elle est visible. */
const POLL_MS = 15_000;

/**
 * `/admin/live` (Jeux) : qui est à bord en ce moment, la fréquentation du live (aujourd'hui, puis une période), et les morceaux à regarder de près
 * (les plus ratés, ceux que les joueurs veulent entendre moins souvent). Rien qui désigne le morceau en cours : l'admin joue aussi
 * (piège 31). Les faux adversaires ne comptent nulle part.
 */
@Component({
  selector: 'app-admin-live-page',
  imports: [TranslatePipe, AdminLoadErrorComponent, LiveAboardComponent, LiveTracksComponent, ModeActivityComponent],
  providers: [AdminLiveStore],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex w-full min-w-0 justify-center' },
  template: `
    <h1 class="sr-only">{{ 'admin.nav.live' | translate }}</h1>
    <section class="flex w-full min-w-0 max-w-2xl flex-col gap-4 lg:max-w-none" data-testid="admin-live-page">
      @if (store.error(); as error) {
        <app-admin-load-error [messageKey]="messageKey(error.code)" [traceId]="error.traceId" (retry)="store.load()" />
      } @else if (store.live(); as live) {
        <app-mode-activity [activity]="live.activity" extraLabelKey="admin.activity.answers" [lang]="language.current()">
          <app-live-aboard [open]="live.open" [aboard]="live.aboard" />
        </app-mode-activity>
        <div class="grid min-w-0 gap-4 lg:grid-cols-2 lg:items-start">
          <app-live-tracks data-testid="live-most-missed" titleKey="admin.live.mostMissed" countKey="admin.live.missedOutOf" [lang]="language.current()" [tracks]="live.mostMissed" />
          <app-live-tracks data-testid="live-least-liked" titleKey="admin.live.leastLiked" countKey="admin.live.votesOutOf" [lang]="language.current()" [tracks]="live.leastLiked" />
        </div>
      } @else {
        <p class="rounded-(--radius-card) bg-(--bg-surface) p-5 text-center text-sm text-(--text-muted)" role="status" data-testid="live-loading">{{ 'admin.stats.loading' | translate }}</p>
      }
    </section>
  `,
})
export class LivePage {
  protected readonly store = inject(AdminLiveStore);
  protected readonly language = inject(LanguageService);
  protected readonly messageKey = errorMessageKey;

  constructor() {
    const document = inject(DOCUMENT);
    const poll = (): void => {
      if (document.visibilityState !== 'hidden') void this.store.poll();
    };
    const timer = setInterval(poll, POLL_MS);
    // Au retour sur l'onglet, sans attendre le prochain tour : qui était à bord n'y est peut-être plus.
    document.addEventListener('visibilitychange', poll);
    inject(DestroyRef).onDestroy(() => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', poll);
    });
    void this.store.load();
  }
}
