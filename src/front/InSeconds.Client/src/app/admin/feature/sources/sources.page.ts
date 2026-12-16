import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { AppError } from '../../../core/errors/app-error';
import { errorMessageKey } from '../../../core/errors/error-messages';
import { ButtonComponent } from '../../../ui/button/button.component';
import { AdminLoadErrorComponent } from '../../ui/load-state/admin-load-error.component';
import { SourcesStore } from '../../data-access/sources.store';
import { YoutubeStatus, biggestShortfall, bandShape } from '../../domain/sources';
import { PoolBalanceComponent } from '../../ui/sources/pool-balance/pool-balance.component';
import { SourceTileComponent } from '../../ui/sources/source-tile/source-tile.component';
import { AdminEmptyStateComponent } from '../../ui/load-state/admin-empty-state.component';

/**
 * `/admin/sources` (l'onglet « Sources » de Contenu) : ce qui remplit le sas tout seul, **regroupé par source**. En tête, la répartition du pool par années face à une
 * cible (le pool n'est pas une source), puis un groupe par source, dans l'ordre de la carte du sas : les contributeurs (leur état, leurs compteurs et les morceaux au vote), puis Deezer (son logo
 * officiel en intitulé) : les playlists suivies (coller un lien ou un identifiant, vérifier, suivre, retirer), les suggestions (leur état, « Lancer
 * maintenant ») et les fans des artistes (« Relire les fans » pour les candidats d'avant). Puis YouTube (son logo en intitulé) : la tuile des clips, l'état de ses deux interrupteurs (en lecture seule) et « Chercher les clips maintenant ». Une source de plus sera un groupe de plus.
 * **Aucun réglage ne se modifie ici** : chaque tuile renvoie à la page Réglages (`settings-link`). Rien n'entre dans le pool sans le clic de l'admin dans « À valider ».
 */
@Component({
  selector: 'app-sources-page',
  imports: [AdminEmptyStateComponent, DatePipe, RouterLink, TranslatePipe, ButtonComponent, AdminLoadErrorComponent, PoolBalanceComponent, SourceTileComponent],
  providers: [SourcesStore],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block w-full min-w-0' },
  template: `
    <div class="flex flex-col gap-3 w-full max-w-2xl lg:max-w-none">
      <div>
        <h1 class="text-2xl font-semibold m-0" style="color:var(--text-hi)">{{ 'admin.sasSources.title' | translate }}</h1>
        <p class="text-sm mt-1" style="color:var(--text-muted)">{{ 'admin.sasSources.help' | translate }}</p>
      </div>

      @if (store.error(); as error) {
        <app-admin-load-error [messageKey]="errorMessageKey(error.code)" [traceId]="error.traceId" (retry)="store.load()" />
      }

      @if (store.sources(); as sources) {
        <div class="flex flex-col gap-5">
          <div class="grid gap-3 lg:grid-cols-2 xl:grid-cols-4 lg:items-start">
          <app-source-tile testId="sources-pool" [heading]="'admin.sasSources.balance.title' | translate" [summaryWarn]="shortfall() !== null"
            [summary]="(shortfall() ? 'admin.sasSources.balance.summaryShort' : 'admin.sasSources.balance.summaryOk') | translate: shortfallParams()">
            <app-pool-balance [pool]="sources.pool" />
            @if (shortfall()) {
              <p class="mt-3 text-sm" style="color:var(--text-accent)" data-testid="sources-shortfall">{{ 'admin.sasSources.balance.shortfall' | translate: shortfallParams() }}</p>
            }
          </app-source-tile>
          </div>

          @if (store.contributions(); as contributions) {
            <section class="flex flex-col gap-2" data-testid="sources-group-contributors">
              <h2 class="m-0 flex items-center gap-2.5 text-sm font-semibold" style="color:var(--color-violet)">{{ 'admin.sasSources.groups.contributors' | translate }}<span class="flex-1 h-px" style="background:var(--border-subtle)" aria-hidden="true"></span></h2>
              <div class="grid gap-3 lg:grid-cols-2 xl:grid-cols-4 lg:items-start">
                <app-source-tile testId="sources-contributors" [heading]="'admin.sasSources.contributors.title' | translate"
                  [summary]="(contributions.enabled ? 'admin.sasSources.contributors.summaryOn' : 'admin.sasSources.contributors.summaryOff') | translate: { count: contributions.contributors }">
                  <dl class="grid grid-cols-[1fr_auto] gap-x-3 gap-y-1 text-sm">
                    <dt style="color:var(--text-muted)">{{ 'admin.sasSources.contributors.people' | translate }}</dt>
                    <dd class="text-right m-0" data-testid="contributors-count">
                      <a [routerLink]="['/admin/joueurs']" class="underline min-h-11 inline-flex items-center" style="color:var(--text-hi)"
                        data-testid="contributors-link">{{ 'admin.sasSources.contributors.peopleLink' | translate: { count: contributions.contributors } }}</a>
                    </dd>
                    <dt style="color:var(--text-muted)">{{ 'admin.sasSources.contributors.week' | translate }}</dt>
                    <dd class="text-right tabular-nums m-0" style="color:var(--text-hi)" data-testid="contributors-week">{{
                      'admin.sasSources.contributors.weekCount' | translate: { count: contributions.proposalsThisWeek } }}</dd>
                  </dl>
                  @if (store.votes(); as votes) {
                    <div class="mt-4 pt-3" style="border-top:1px solid var(--border-subtle)" data-testid="sources-votes">
                      <h4 class="text-sm m-0" style="color:var(--text-hi)">{{ 'admin.sasSources.contributors.votesTitle' | translate }}</h4>
                      <dl class="mt-3 grid grid-cols-[1fr_auto] gap-x-3 gap-y-1 text-sm">
                        <dt style="color:var(--text-muted)">{{ 'admin.sasSources.contributors.votesOpen' | translate }}</dt>
                        <dd class="text-right tabular-nums m-0" style="color:var(--text-hi)" data-testid="votes-open">{{ votes.open }}</dd>
                      </dl>
                    </div>
                  }
                  <a routerLink="/admin/reglages" class="mt-3 inline-flex items-center min-h-11 text-sm underline" style="color:var(--text-hi)" data-testid="contributors-settings-link">{{ 'admin.sasSources.settingsLink' | translate }}</a>
                </app-source-tile>
              </div>
            </section>
          }

          <section class="flex flex-col gap-2" data-testid="sources-group-deezer">
            <h2 class="m-0 flex items-center gap-2.5" data-testid="sources-group-deezer-title">
              <img src="logos/deezer.svg" alt="Deezer" class="block h-6 w-auto" data-testid="source-logo-deezer" />
              <span class="flex-1 h-px" style="background:var(--border-subtle)" aria-hidden="true"></span>
            </h2>
            <div class="grid gap-3 lg:grid-cols-2 xl:grid-cols-4 lg:items-start">
            <app-source-tile testId="sources-playlists" [heading]="'admin.sasSources.playlists.title' | translate"
              [summary]="'admin.sasSources.playlists.count' | translate: { count: sources.playlists.length }">
              @if (sources.playlists.length === 0) {
                <app-admin-empty-state testId="playlists-empty" messageKey="admin.sasSources.playlists.none" />
              }
              <ul class="flex flex-col">
                @for (p of sources.playlists; track p.playlistId) {
                  <li class="flex items-center justify-between gap-3 py-2" style="border-top:1px solid var(--border-subtle)" data-testid="playlist">
                    <span class="min-w-0 flex flex-col">
                      <span class="text-sm truncate" style="color:var(--text-hi)">{{ p.title }}</span>
                      <span class="text-xs" style="color:var(--text-muted)">
                        @if (p.lastReadAt) {
                          {{ 'admin.sasSources.playlists.lastRun' | translate: { count: p.trackCount, date: (p.lastReadAt | date: 'dd/MM'), added: p.lastAdded ?? 0 } }}
                        } @else {
                          {{ 'admin.sasSources.playlists.neverRead' | translate: { count: p.trackCount } }}
                        }
                      </span>
                    </span>
                    <button type="button" appButton variant="ghost" size="sm" class="shrink-0" [disabled]="store.busy()" (click)="unfollow(p.playlistId)"
                      [attr.aria-label]="'admin.sasSources.playlists.unfollow' | translate: { title: p.title }" data-testid="playlist-unfollow">{{ 'admin.sasSources.playlists.unfollowShort' | translate }}</button>
                  </li>
                }
              </ul>

              @if (sources.playlists.length >= sources.maxPlaylists) {
                <p class="mt-2 text-xs" style="color:var(--text-muted)" data-testid="playlists-full">{{ 'admin.sasSources.playlists.full' | translate: { max: sources.maxPlaylists } }}</p>
              } @else {
                <label class="mt-3 flex flex-col gap-1.5">
                  <span class="text-xs" style="color:var(--text-muted)">{{ 'admin.sasSources.playlists.inputLabel' | translate }}</span>
                  <input type="text" class="app-input" inputmode="url" autocomplete="off" [value]="input()" (input)="setInput($event)" (keydown.enter)="follow()"
                    [placeholder]="'admin.sasSources.playlists.placeholder' | translate" data-testid="playlist-input" />
                </label>
                @if (store.checked(); as checked) {
                  <p class="mt-2 text-sm" style="color:var(--color-success)" role="status" data-testid="playlist-checked">
                    ✓ {{ (checked.alreadyFollowed ? 'admin.sasSources.playlists.checkedFollowed' : 'admin.sasSources.playlists.checked') | translate: { title: checked.title, count: checked.trackCount } }}
                  </p>
                }
                @if (playlistErrorKey(); as key) {
                  <p role="alert" class="mt-2 text-xs" style="color:var(--text-error)" data-testid="playlist-error">{{ key | translate }}</p>
                }
                <div class="mt-3 flex flex-wrap gap-2">
                  <button type="button" appButton size="sm" [disabled]="store.busy() || input().trim() === ''" (click)="follow()" data-testid="playlist-follow">{{ 'admin.sasSources.playlists.follow' | translate }}</button>
                  <button type="button" appButton variant="neutral" size="sm" [disabled]="store.busy() || input().trim() === ''" (click)="check()" data-testid="playlist-check">{{ 'admin.sasSources.playlists.check' | translate }}</button>
                </div>
              }
            </app-source-tile>

            <app-source-tile testId="sources-rhythm" [heading]="'admin.sasSources.rhythm.title' | translate"
              [summary]="(sources.enabled ? 'admin.sasSources.rhythm.summaryOn' : 'admin.sasSources.rhythm.summaryOff') | translate: { count: sources.perRun }">
              <div class="flex flex-wrap gap-2">
                <button type="button" appButton variant="neutral" size="sm" class="min-h-11" [disabled]="store.busy() || !sources.enabled" (click)="run()" data-testid="rhythm-run">{{ 'admin.sasSources.rhythm.run' | translate }}</button>
              </div>
              @if (!sources.enabled) {
                <p class="mt-2 text-xs" style="color:var(--text-muted)">{{ 'admin.sasSources.rhythm.offHelp' | translate }}</p>
              }
              <a routerLink="/admin/reglages" class="mt-3 inline-flex items-center min-h-11 text-sm underline" style="color:var(--text-hi)" data-testid="rhythm-settings-link">{{ 'admin.sasSources.settingsLink' | translate }}</a>
              @if (store.lastRun() === true) {
                <p class="mt-2 text-sm" style="color:var(--text-hi)" role="status" data-testid="rhythm-started">{{ 'admin.sasSources.rhythm.started' | translate }}</p>
              }
              @if (rhythmErrorKey(); as key) {
                <p role="alert" class="mt-2 text-xs" style="color:var(--text-error)" data-testid="rhythm-error">{{ key | translate }}</p>
              }
            </app-source-tile>

            <app-source-tile testId="sources-fans" [heading]="'admin.sasSources.fans.title' | translate" [summaryWarn]="sources.candidatesWithoutFans > 0 && store.fansQueued() === null"
              [summary]="fansSummaryKey(sources.candidatesWithoutFans) | translate: { count: store.fansQueued() ?? sources.candidatesWithoutFans }">
              <p class="m-0 text-sm" style="color:var(--text-muted)" data-testid="fans-help">{{ 'admin.sasSources.fans.help' | translate: { count: sources.candidatesWithoutFans } }}</p>
              <div class="mt-3">
                <button type="button" appButton variant="neutral" size="sm" [disabled]="store.busy() || sources.candidatesWithoutFans === 0" (click)="rereadFans()" data-testid="fans-reread">{{ 'admin.sasSources.fans.reread' | translate }}</button>
              </div>
              @if (store.fansQueued() !== null) {
                <p class="mt-2 text-sm" style="color:var(--text-hi)" role="status" data-testid="fans-queued">{{ 'admin.sasSources.fans.queued' | translate: { count: store.fansQueued() } }}</p>
              }
              @if (fansErrorKey(); as key) {
                <p role="alert" class="mt-2 text-xs" style="color:var(--text-error)" data-testid="fans-error">{{ key | translate }}</p>
              }
            </app-source-tile>
            </div>
          </section>

          <section class="flex flex-col gap-2" data-testid="sources-group-youtube">
            <h2 class="m-0 flex items-center gap-2.5" data-testid="sources-group-youtube-title">
              <img src="logos/youtube-logo.png" alt="YouTube" class="block h-6 w-auto" data-testid="source-logo-youtube" />
              <span class="flex-1 h-px" style="background:var(--border-subtle)" aria-hidden="true"></span>
            </h2>
            <div class="grid gap-3 lg:grid-cols-2 xl:grid-cols-4 lg:items-start">
              <app-source-tile testId="sources-clips" [heading]="'admin.sasSources.clips.title' | translate" [summaryWarn]="clipsQuotaClosed()"
                [summary]="clipsSummaryKey(sources.youtube) | translate: { searches: sources.youtube.searchesToday, pending: sources.youtube.pendingCount }">
                @if (!sources.youtube.configured) {
                  <p id="clips-no-key-help" class="m-0 text-sm" style="color:var(--text-muted)" data-testid="clips-no-key-help">{{ 'admin.sasSources.clips.noKeyHelp' | translate }}</p>
                } @else {
                  <dl class="m-0 grid grid-cols-[1fr_auto] gap-x-3 gap-y-1 text-sm">
                    <dt style="color:var(--text-muted)">{{ 'admin.sasSources.clips.enabled' | translate }}</dt>
                    <dd class="text-right m-0" style="color:var(--text-hi)" data-testid="clips-enabled">{{ (sources.youtube.enabled ? 'admin.sasSources.clips.open' : 'admin.sasSources.clips.closed') | translate }}</dd>
                    <dt style="color:var(--text-muted)">{{ 'admin.sasSources.clips.findEnabled' | translate }}</dt>
                    <dd class="text-right m-0" style="color:var(--text-hi)" data-testid="clips-find-enabled">{{ (sources.youtube.findClipsEnabled ? 'admin.sasSources.clips.openF' : 'admin.sasSources.clips.closedF') | translate }}</dd>
                  </dl>
                }
                @if (sources.youtube.configured) {
                  <dl class="mt-3 grid grid-cols-[1fr_auto] gap-x-3 gap-y-1 text-sm">
                    <dt style="color:var(--text-muted)">{{ 'admin.sasSources.clips.searches' | translate }}</dt>
                    <dd class="text-right tabular-nums m-0" style="color:var(--text-hi)" data-testid="clips-searches">{{ sources.youtube.searchesToday }}</dd>
                    @if (sources.youtube.pendingCount > 0) {
                      <dt style="color:var(--text-muted)">{{ 'admin.sasSources.clips.pending' | translate }}</dt>
                      <dd class="text-right tabular-nums m-0" style="color:var(--text-hi)" data-testid="clips-pending">{{ sources.youtube.pendingCount }}</dd>
                    }
                  </dl>
                }
                @if (sources.youtube.configured) {
                  <div class="mt-3">
                    <button type="button" appButton variant="neutral" size="sm" class="min-h-11" [disabled]="store.busy() || !sources.youtube.enabled || clipsQuotaClosed()"
                      [attr.aria-describedby]="clipsDisabledReason(sources.youtube)" (click)="findClips()" data-testid="clips-find">{{ 'admin.sasSources.clips.find' | translate }}</button>
                  </div>
                  @if (!sources.youtube.enabled) {
                    <p id="clips-off-help" class="mt-2 text-xs" style="color:var(--text-muted)" data-testid="clips-off-help">{{ 'admin.sasSources.clips.offHelp' | translate }}</p>
                  }
                  <a routerLink="/admin/reglages" class="mt-3 inline-flex items-center min-h-11 text-sm underline" style="color:var(--text-hi)" data-testid="clips-settings-link">{{ 'admin.sasSources.settingsLink' | translate }}</a>
                  @if (store.clipsFound() !== null) {
                    <p class="mt-2 text-sm" style="color:var(--text-hi)" role="status" data-testid="clips-found">{{ 'admin.sasSources.clips.found' | translate: { count: store.clipsFound() } }}</p>
                  }
                  @if (clipsQuotaClosed()) {
                    <p id="clips-quota" class="mt-2 text-xs" style="color:var(--text-accent)" role="status" data-testid="clips-quota">{{ 'admin.sasSources.clips.quotaClosed' | translate }}</p>
                  }
                  @if (clipsErrorKey(); as key) {
                    <p role="alert" class="mt-2 text-xs" style="color:var(--text-error)" data-testid="clips-error">{{ key | translate }}</p>
                  }
                }
              </app-source-tile>
            </div>
          </section>
        </div>
      }
    </div>
  `,
})
export class SourcesPage {
  protected readonly store = inject(SourcesStore);
  protected readonly errorMessageKey = errorMessageKey;

  protected readonly input = signal('');
  protected readonly playlistErrorKey = signal<string | null>(null);
  protected readonly rhythmErrorKey = signal<string | null>(null);
  protected readonly fansErrorKey = signal<string | null>(null);
  protected readonly clipsErrorKey = signal<string | null>(null);

  protected readonly shortfall = computed(() => {
    const sources = this.store.sources();
    return sources ? biggestShortfall(sources.pool) : null;
  });
  protected readonly shortfallParams = computed(() => {
    const band = this.shortfall();
    return band ? { band: this.bandText(band) } : {};
  });

  constructor() {
    void this.store.load();
  }

  protected setInput(event: Event): void {
    this.input.set((event.target as HTMLInputElement).value);
    this.playlistErrorKey.set(null);
    this.store.clearChecked();
  }

  protected async check(): Promise<void> {
    this.playlistErrorKey.set(this.keyOf(await this.store.check(this.input().trim())));
  }

  protected async follow(): Promise<void> {
    const value = this.input().trim();
    if (value === '' || this.store.busy()) return;
    const error = await this.store.follow(value);
    this.playlistErrorKey.set(this.keyOf(error));
    if (!error) this.input.set('');
  }

  protected async unfollow(playlistId: number): Promise<void> {
    this.playlistErrorKey.set(this.keyOf(await this.store.unfollow(playlistId)));
  }

  /** Le résumé de la tuile des fans : ce qui attend, ce qui est en file après le clic, ou rien à relire. */
  protected fansSummaryKey(withoutFans: number): string {
    if (this.store.fansQueued() !== null) return 'admin.sasSources.fans.summaryQueued';
    return withoutFans > 0 ? 'admin.sasSources.fans.summaryTodo' : 'admin.sasSources.fans.summaryDone';
  }

  protected async rereadFans(): Promise<void> {
    this.fansErrorKey.set(this.keyOf(await this.store.rereadFans()));
  }

  /** Le quota de recherche de YouTube est épuisé : connu seulement par le refus du dernier clic (le serveur ne le dit pas à la lecture) ; l'écran relu (`load`) l'oublie. */
  protected clipsQuotaClosed(): boolean {
    return this.store.clipsRefusal() === 'quotaExceeded';
  }

  /** Le résumé de la tuile : la clé, le quota ou l'interrupteur quand ils bloquent, sinon les recherches du jour et ce qui attend. */
  protected clipsSummaryKey(youtube: YoutubeStatus): string {
    if (!youtube.configured) return 'admin.sasSources.clips.summaryNoKey';
    if (this.clipsQuotaClosed()) return 'admin.sasSources.clips.summaryQuota';
    if (!youtube.enabled) return 'admin.sasSources.clips.summaryOff';
    return youtube.pendingCount > 0 ? 'admin.sasSources.clips.summaryPending' : 'admin.sasSources.clips.summary';
  }

  /** L'`id` de la phrase qui explique pourquoi « Chercher les clips » est grisé ; `null` quand il ne l'est pas pour une raison écrite. */
  protected clipsDisabledReason(youtube: YoutubeStatus): string | null {
    if (this.clipsQuotaClosed()) return 'clips-quota';
    return youtube.enabled ? null : 'clips-off-help';
  }

  protected async findClips(): Promise<void> {
    this.clipsErrorKey.set(null);
    const error = await this.store.findClips();
    const refusal = this.store.clipsRefusal();
    const notConfigured = refusal === 'notConfigured' ? 'admin.sasSources.clips.notConfigured' : null;
    this.clipsErrorKey.set(error ? this.keyOf(error) : notConfigured);
  }

  protected async run(): Promise<void> {
    this.rhythmErrorKey.set(this.keyOf(await this.store.run()));
  }

  private bandText(band: { from: number | null; to: number | null }): string {
    switch (bandShape(band)) {
      case 'upTo':
        return `≤ ${band.to}`;
      case 'from':
        return `${band.from}+`;
      default:
        return `${band.from}-${band.to}`;
    }
  }

  private keyOf(error: AppError | null): string | null {
    return error ? errorMessageKey(error.code) : null;
  }
}
