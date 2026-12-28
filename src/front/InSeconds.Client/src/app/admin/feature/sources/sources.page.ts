import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { AppError } from '../../../core/errors/app-error';
import { errorMessageKey } from '../../../core/errors/error-messages';
import { ButtonComponent } from '../../../ui/button/button.component';
import { AdminLoadErrorComponent } from '../../ui/load-state/admin-load-error.component';
import { AdminCounts } from '../../data-access/admin-counts';
import { SourcesStore } from '../../data-access/sources.store';
import { YoutubeStatus, bandText, biggestShortfall, countActiveSources, lastDeezerPass, neverReadCount, poolShortfalls } from '../../domain/sources';
import { PoolBalanceComponent } from '../../ui/sources/pool-balance/pool-balance.component';
import { SOURCE_ROW_GRID, SourceRowComponent } from '../../ui/sources/source-row/source-row.component';
import { SourcesFlowComponent } from '../../ui/sources/sources-flow/sources-flow.component';
import { AdminEmptyStateComponent } from '../../ui/load-state/admin-empty-state.component';

/**
 * `/admin/sources` (l'onglet « Sources » de Contenu) : d'où viennent les morceaux du sas. En tête, le fil (sources ouvertes, morceaux à valider, pool, ce qui manque), puis le
 * tableau « Qui alimente le sas » : une ligne par source (Deezer, YouTube, Contributeurs, puis MusicBrainz, qui n'apporte rien mais vérifie les années) avec son état, son dernier passage, son réglage en lecture seule, son action et un
 * « Détail » replié (playlists suivies et fans pour Deezer, interrupteurs pour YouTube, votes pour les contributeurs). En bas, le pool par années face à sa cible. Une source de plus
 * sera une ligne de plus. **Aucun réglage ne se modifie ici** : chaque détail renvoie à la page Réglages. Rien n'entre dans le pool sans le clic de l'admin dans « À valider ».
 */
@Component({
  selector: 'app-sources-page',
  imports: [AdminEmptyStateComponent, DatePipe, RouterLink, TranslatePipe, ButtonComponent, AdminLoadErrorComponent, PoolBalanceComponent, SourceRowComponent, SourcesFlowComponent],
  providers: [SourcesStore],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block w-full min-w-0' },
  template: `
    <div class="flex flex-col gap-4 w-full max-w-2xl lg:max-w-none">
      <div>
        <h1 class="text-2xl font-semibold m-0 text-(--text-hi)">{{ 'admin.sasSources.title' | translate }}</h1>
        <p class="text-sm mt-1 text-(--text-muted)">{{ 'admin.sasSources.help' | translate }}</p>
      </div>

      @if (store.error(); as error) {
        <app-admin-load-error [messageKey]="errorMessageKey(error.code)" [traceId]="error.traceId" (retry)="store.load()" />
      }

      @if (store.sources(); as sources) {
        <div class="flex flex-col gap-4">
          <app-sources-flow [active]="activeCount().active" [total]="activeCount().total" [lastPass]="lastPass()?.date ?? null" [toValidate]="counts.candidates()"
            [poolTotal]="sources.pool.total" [worst]="shortfalls()[0] ?? null" />

          <section class="rounded-(--radius-card) overflow-hidden" style="background:var(--bg-surface);border:1px solid var(--border-subtle)" data-testid="sources-table">
            <h2 class="m-0 px-4 pt-4 pb-2 text-base font-semibold text-(--text-hi)">{{ 'admin.sasSources.table.title' | translate }}</h2>
            <div class="hidden px-4 pb-2 text-xs" [class]="rowGrid" style="color:var(--text-faint)" aria-hidden="true">
              <span>{{ 'admin.sasSources.table.source' | translate }}</span>
              <span>{{ 'admin.sasSources.table.state' | translate }}</span>
              <span>{{ 'admin.sasSources.table.last' | translate }}</span>
              <span>{{ 'admin.sasSources.table.setting' | translate }}</span>
              <span></span>
            </div>

            <app-source-row testId="sources-deezer" data-testid="sources-group-deezer">
              <span sourceName class="flex items-center gap-2" data-testid="sources-group-deezer-title">
                <img src="logos/deezer.svg" alt="Deezer" class="block h-5 w-auto" data-testid="source-logo-deezer" />
                <span class="text-xs font-normal text-(--text-muted)">{{ 'admin.sasSources.table.playlists' | translate }}</span>
              </span>
              <span sourceState data-testid="deezer-state"><span class="mr-1.5 inline-block size-2 rounded-full" [style.background]="sources.enabled ? 'var(--color-success)' : 'var(--text-faint)'" aria-hidden="true"></span>{{ (sources.enabled ? 'admin.sasSources.state.open' : 'admin.sasSources.state.closed') | translate }}</span>
              <span sourceLast data-testid="deezer-last">
                @if (lastPass(); as pass) {
                  {{ 'admin.sasSources.table.lastDeezer' | translate: { date: (pass.date | date: 'dd/MM'), added: pass.added } }}
                } @else {
                  <span style="color:var(--text-muted)">{{ 'admin.sasSources.table.neverPassed' | translate }}</span>
                }
              </span>
              <span sourceSetting class="flex flex-col">
                <span data-testid="rhythm-setting">{{ 'admin.sasSources.table.perRun' | translate: { count: sources.perRun } }}</span>
                <span class="text-xs text-(--text-muted)" data-testid="deezer-playlists-count">{{ 'admin.sasSources.playlists.count' | translate: { count: sources.playlists.length } }}</span>
                @if (neverRead() > 0) {
                  <span class="text-xs text-(--text-accent)" data-testid="deezer-never-read">{{ 'admin.sasSources.table.neverRead' | translate: { count: neverRead() } }}</span>
                }
                @if (sources.candidatesWithoutFans > 0 && store.fansQueued() === null) {
                  <span class="text-xs text-(--text-accent)" data-testid="deezer-fans-hint">{{ 'admin.sasSources.fans.summaryTodo' | translate: { count: sources.candidatesWithoutFans } }}</span>
                }
              </span>
              <button sourceActions type="button" appButton variant="neutral" size="sm" class="min-h-11!" [disabled]="store.busy() || !sources.enabled" (click)="run()"
                [attr.aria-label]="'admin.sasSources.rhythm.run' | translate" data-testid="rhythm-run">{{ 'admin.sasSources.rhythm.runShort' | translate }}</button>
              <ng-container ngProjectAs="[sourceStatus]">
                @if (!sources.enabled) {
                  <p class="m-0 text-xs text-(--text-muted)" data-testid="rhythm-off-help">{{ 'admin.sasSources.rhythm.offHelp' | translate }}</p>
                }
                @if (store.lastRun() === true) {
                  <p class="m-0 text-sm text-(--text-hi)" role="status" data-testid="rhythm-started">{{ 'admin.sasSources.rhythm.started' | translate }}</p>
                }
                @if (rhythmErrorKey(); as key) {
                  <p role="alert" class="m-0 text-xs text-(--text-error)" data-testid="rhythm-error">{{ key | translate }}</p>
                }
              </ng-container>

              <div class="grid gap-6 lg:grid-cols-2">
                <div>
                  <h3 class="m-0 text-sm font-semibold text-(--text-hi)">{{ 'admin.sasSources.playlists.title' | translate }}</h3>
                  @if (sources.playlists.length === 0) {
                    <app-admin-empty-state testId="playlists-empty" messageKey="admin.sasSources.playlists.none" />
                  }
                  <ul class="mt-1 flex flex-col">
                    @for (p of sources.playlists; track p.playlistId) {
                      <li class="flex items-center justify-between gap-3 py-2" style="border-top:1px solid var(--border-subtle)" data-testid="playlist">
                        <span class="min-w-0 flex flex-col">
                          <a [href]="deezerPlaylistUrl(p.playlistId)" target="_blank" rel="noopener noreferrer" class="text-sm truncate underline-offset-2 hover:underline text-(--text-hi)"
                            data-testid="playlist-link">{{ p.title }} ↗</a>
                          <span class="text-xs text-(--text-muted)">
                            @if (p.lastReadAt) {
                              {{ 'admin.sasSources.playlists.lastRun' | translate: { count: p.trackCount, date: (p.lastReadAt | date: 'dd/MM'), added: p.lastAdded ?? 0, id: p.playlistId } }}
                            } @else {
                              {{ 'admin.sasSources.playlists.neverRead' | translate: { count: p.trackCount, id: p.playlistId } }}
                            }
                          </span>
                        </span>
                        <button type="button" appButton variant="ghost" size="sm" class="shrink-0 min-h-11! underline" [disabled]="store.busy()" (click)="unfollow(p.playlistId)"
                          [attr.aria-label]="'admin.sasSources.playlists.unfollow' | translate: { title: p.title }" data-testid="playlist-unfollow">{{ 'admin.sasSources.playlists.unfollowShort' | translate }}</button>
                      </li>
                    }
                  </ul>
                </div>

                <div class="flex flex-col gap-5">
                  <div>
                    @if (sources.playlists.length >= sources.maxPlaylists) {
                      <p class="m-0 text-xs text-(--text-muted)" data-testid="playlists-full">{{ 'admin.sasSources.playlists.full' | translate: { max: sources.maxPlaylists } }}</p>
                    } @else {
                      <label class="flex flex-col gap-1.5">
                        <span class="text-xs text-(--text-muted)">{{ 'admin.sasSources.playlists.inputLabel' | translate }}</span>
                        <input type="text" class="app-input" inputmode="url" autocomplete="off" [value]="input()" (input)="setInput($event)" (keydown.enter)="follow()"
                          [placeholder]="'admin.sasSources.playlists.placeholder' | translate" data-testid="playlist-input" />
                      </label>
                      @if (store.checked(); as checked) {
                        <p class="mt-2 text-sm text-(--color-success)" role="status" data-testid="playlist-checked">
                          ✓ {{ (checked.alreadyFollowed ? 'admin.sasSources.playlists.checkedFollowed' : 'admin.sasSources.playlists.checked') | translate: { title: checked.title, count: checked.trackCount } }}
                        </p>
                      }
                      @if (playlistErrorKey(); as key) {
                        <p role="alert" class="mt-2 text-xs text-(--text-error)" data-testid="playlist-error">{{ key | translate }}</p>
                      }
                      <div class="mt-3 flex flex-wrap gap-2">
                        <button type="button" appButton size="sm" class="min-h-11!" [disabled]="store.busy() || input().trim() === ''" (click)="follow()" data-testid="playlist-follow">{{ 'admin.sasSources.playlists.follow' | translate }}</button>
                        <button type="button" appButton variant="neutral" size="sm" class="min-h-11!" [disabled]="store.busy() || input().trim() === ''" (click)="check()" data-testid="playlist-check">{{ 'admin.sasSources.playlists.check' | translate }}</button>
                      </div>
                    }
                  </div>

                  <div data-testid="sources-fans">
                    <h3 class="m-0 text-sm font-semibold text-(--text-hi)">{{ 'admin.sasSources.fans.title' | translate }}</h3>
                    <p class="m-0 mt-1 text-xs" [style.color]="sources.candidatesWithoutFans > 0 && store.fansQueued() === null ? 'var(--text-accent)' : 'var(--text-muted)'"
                      data-testid="sources-fans-summary">{{ fansSummaryKey(sources.candidatesWithoutFans) | translate: { count: store.fansQueued() ?? sources.candidatesWithoutFans } }}</p>
                    <p class="m-0 mt-2 text-sm text-(--text-muted)" data-testid="fans-help">{{ 'admin.sasSources.fans.help' | translate: { count: sources.candidatesWithoutFans } }}</p>
                    <div class="mt-3">
                      <button type="button" appButton variant="neutral" size="sm" class="min-h-11!" [disabled]="store.busy() || sources.candidatesWithoutFans === 0" (click)="rereadFans()" data-testid="fans-reread">{{ 'admin.sasSources.fans.reread' | translate }}</button>
                    </div>
                    @if (store.fansQueued() !== null) {
                      <p class="mt-2 text-sm text-(--text-hi)" role="status" data-testid="fans-queued">{{ 'admin.sasSources.fans.queued' | translate: { count: store.fansQueued() } }}</p>
                    }
                    @if (fansErrorKey(); as key) {
                      <p role="alert" class="mt-2 text-xs text-(--text-error)" data-testid="fans-error">{{ key | translate }}</p>
                    }
                  </div>
                </div>
              </div>
              <a routerLink="/admin/reglages" class="mt-4 inline-flex items-center min-h-11 text-sm underline text-(--text-hi)" data-testid="rhythm-settings-link">{{ 'admin.sasSources.settingsLink' | translate }}</a>
            </app-source-row>

            <app-source-row testId="sources-youtube" data-testid="sources-group-youtube" [expandable]="sources.youtube.configured">
              <span sourceName class="flex items-center gap-2" data-testid="sources-group-youtube-title">
                <img src="logos/youtube-logo.png" alt="YouTube" class="block h-6 w-auto" data-testid="source-logo-youtube" />
                <span class="text-xs font-normal text-(--text-muted)">{{ 'admin.sasSources.table.clips' | translate }}</span>
              </span>
              <span sourceState data-testid="clips-state">
                <span class="mr-1.5 inline-block size-2 rounded-full" [style.background]="sources.youtube.configured && sources.youtube.enabled ? 'var(--color-success)' : 'var(--text-faint)'" aria-hidden="true"></span>{{
                  (!sources.youtube.configured ? 'admin.sasSources.state.noKey' : sources.youtube.enabled ? 'admin.sasSources.state.open' : 'admin.sasSources.state.closed') | translate }}
              </span>
              <span sourceLast data-testid="sources-clips-summary" [style.color]="clipsQuotaClosed() ? 'var(--text-accent)' : null">{{
                clipsSummaryKey(sources.youtube) | translate: { searches: sources.youtube.searchesToday, pending: sources.youtube.pendingCount } }}</span>
              <span sourceSetting data-testid="clips-auto">
                @if (sources.youtube.configured) {
                  {{ 'admin.sasSources.clips.findEnabled' | translate }} : {{ (sources.youtube.findClipsEnabled ? 'admin.sasSources.clips.openF' : 'admin.sasSources.clips.closedF') | translate }}
                }
              </span>
              @if (sources.youtube.configured) {
                <button sourceActions type="button" appButton variant="neutral" size="sm" class="min-h-11!" [disabled]="store.busy() || !sources.youtube.enabled || clipsQuotaClosed()"
                  [attr.aria-describedby]="clipsDisabledReason(sources.youtube)" [attr.aria-label]="'admin.sasSources.clips.find' | translate" (click)="findClips()" data-testid="clips-find">{{ 'admin.sasSources.clips.findShort' | translate }}</button>
              }
              <ng-container ngProjectAs="[sourceStatus]">
                @if (!sources.youtube.configured) {
                  <p id="clips-no-key-help" class="m-0 text-xs text-(--text-muted)" data-testid="clips-no-key-help">{{ 'admin.sasSources.clips.noKeyHelp' | translate }}</p>
                } @else if (!sources.youtube.enabled) {
                  <p id="clips-off-help" class="m-0 text-xs text-(--text-muted)" data-testid="clips-off-help">{{ 'admin.sasSources.clips.offHelp' | translate }}</p>
                }
                @if (store.clipsFound() !== null) {
                  <p class="m-0 text-sm text-(--text-hi)" role="status" data-testid="clips-found">{{ 'admin.sasSources.clips.found' | translate: { count: store.clipsFound() } }}</p>
                }
                @if (clipsQuotaClosed()) {
                  <p id="clips-quota" class="m-0 text-xs text-(--text-accent)" role="status" data-testid="clips-quota">{{ 'admin.sasSources.clips.quotaClosed' | translate }}</p>
                }
                @if (clipsErrorKey(); as key) {
                  <p role="alert" class="m-0 text-xs text-(--text-error)" data-testid="clips-error">{{ key | translate }}</p>
                }
              </ng-container>

              @if (sources.youtube.configured) {
                <dl class="m-0 grid max-w-md grid-cols-[1fr_auto] gap-x-3 gap-y-1 text-sm">
                  <dt style="color:var(--text-muted)">{{ 'admin.sasSources.clips.enabled' | translate }}</dt>
                  <dd class="text-right m-0 text-(--text-hi)" data-testid="clips-enabled">{{ (sources.youtube.enabled ? 'admin.sasSources.clips.open' : 'admin.sasSources.clips.closed') | translate }}</dd>
                  <dt style="color:var(--text-muted)">{{ 'admin.sasSources.clips.findEnabled' | translate }}</dt>
                  <dd class="text-right m-0 text-(--text-hi)" data-testid="clips-find-enabled">{{ (sources.youtube.findClipsEnabled ? 'admin.sasSources.clips.openF' : 'admin.sasSources.clips.closedF') | translate }}</dd>
                  <dt style="color:var(--text-muted)">{{ 'admin.sasSources.clips.searches' | translate }}</dt>
                  <dd class="text-right tabular-nums m-0 text-(--text-hi)" data-testid="clips-searches">{{ sources.youtube.searchesToday }}</dd>
                  @if (sources.youtube.pendingCount > 0) {
                    <dt style="color:var(--text-muted)">{{ 'admin.sasSources.clips.pending' | translate }}</dt>
                    <dd class="text-right tabular-nums m-0 text-(--text-hi)" data-testid="clips-pending">{{ sources.youtube.pendingCount }}</dd>
                  }
                </dl>
                <a routerLink="/admin/reglages" class="mt-3 inline-flex items-center min-h-11 text-sm underline text-(--text-hi)" data-testid="clips-settings-link">{{ 'admin.sasSources.settingsLink' | translate }}</a>
              }
            </app-source-row>

            @if (store.contributions(); as contributions) {
              <app-source-row testId="sources-contributors" data-testid="sources-group-contributors">
                <span sourceName data-testid="sources-group-contributors-title" style="color:var(--color-sky)">{{ 'admin.sasSources.contributors.title' | translate }}</span>
                <span sourceState data-testid="contributors-state"><span class="mr-1.5 inline-block size-2 rounded-full" [style.background]="contributions.enabled ? 'var(--color-success)' : 'var(--text-faint)'" aria-hidden="true"></span>{{
                  (contributions.enabled ? 'admin.sasSources.state.open' : 'admin.sasSources.state.closed') | translate }}</span>
                <span sourceLast data-testid="contributors-week">{{ 'admin.sasSources.table.weekLast' | translate: { count: contributions.proposalsThisWeek } }}</span>
                <span sourceSetting class="flex flex-col">
                  <span data-testid="contributors-people">{{ 'admin.sasSources.table.people' | translate: { count: contributions.contributors } }}</span>
                  @if (store.votes(); as votes) {
                    <span class="text-xs text-(--text-muted)" data-testid="contributors-votes-open">{{ 'admin.sasSources.table.votesOpen' | translate: { count: votes.open } }}</span>
                  }
                </span>
                <a sourceActions [routerLink]="['/admin/joueurs']" class="min-h-11 inline-flex items-center text-sm underline text-(--text-hi)" data-testid="contributors-link">{{ 'admin.sasSources.table.players' | translate }}</a>

                <dl class="m-0 grid max-w-md grid-cols-[1fr_auto] gap-x-3 gap-y-1 text-sm">
                  <dt style="color:var(--text-muted)">{{ 'admin.sasSources.contributors.people' | translate }}</dt>
                  <dd class="text-right m-0 text-(--text-hi)" data-testid="contributors-count">{{ contributions.contributors }}</dd>
                  <dt style="color:var(--text-muted)">{{ 'admin.sasSources.contributors.week' | translate }}</dt>
                  <dd class="text-right tabular-nums m-0 text-(--text-hi)">{{ contributions.proposalsThisWeek }}</dd>
                  @if (store.votes(); as votes) {
                    <dt style="color:var(--text-muted)" data-testid="sources-votes">{{ 'admin.sasSources.contributors.votesOpen' | translate }}</dt>
                    <dd class="text-right tabular-nums m-0 text-(--text-hi)" data-testid="votes-open">{{ votes.open }}</dd>
                  }
                </dl>
                <a routerLink="/admin/reglages" class="mt-3 inline-flex items-center min-h-11 text-sm underline text-(--text-hi)" data-testid="contributors-settings-link">{{ 'admin.sasSources.settingsLink' | translate }}</a>
              </app-source-row>
            }

            <app-source-row testId="sources-musicbrainz" data-testid="sources-group-musicbrainz" settingLabelKey="admin.sasSources.musicBrainz.checkedLabel">
              <span sourceName class="flex items-center gap-2" data-testid="sources-group-musicbrainz-title">
                <img src="logos/musicbrainz-logo.svg" alt="MusicBrainz" class="block h-4 w-auto" data-testid="source-logo-musicbrainz" />
                <span class="text-xs font-normal text-(--text-muted)">{{ 'admin.sasSources.musicBrainz.years' | translate }}</span>
              </span>
              <span sourceState data-testid="musicbrainz-state"><span class="mr-1.5 inline-block size-2 rounded-full" [style.background]="sources.musicBrainz.enabled ? 'var(--color-success)' : 'var(--text-faint)'" aria-hidden="true"></span>{{ (sources.musicBrainz.enabled ? 'admin.sasSources.state.open' : 'admin.sasSources.state.closed') | translate }}</span>
              <span sourceLast data-testid="musicbrainz-last">
                @if (sources.musicBrainz.lastCheckedAt; as date) {
                  {{ 'admin.sasSources.musicBrainz.last' | translate: { date: (date | date: 'dd/MM'), count: sources.musicBrainz.lastCheckedCount } }}
                } @else {
                  <span style="color:var(--text-muted)">{{ 'admin.sasSources.table.neverPassed' | translate }}</span>
                }
              </span>
              <span sourceSetting class="flex flex-col">
                <span data-testid="musicbrainz-pool">{{ 'admin.sasSources.musicBrainz.pool' | translate: { checked: sources.musicBrainz.poolChecked, total: sources.musicBrainz.poolTotal } }}</span>
                @if (sources.musicBrainz.waiting.length > 0) {
                  <span class="text-xs" [style.color]="verifiable() > 0 ? 'var(--text-accent)' : 'var(--text-muted)'" data-testid="musicbrainz-waiting">{{ 'admin.sasSources.musicBrainz.waiting' | translate: { count: sources.musicBrainz.waiting.length } }}</span>
                }
                <span class="text-xs text-(--text-muted)" data-testid="musicbrainz-candidates">{{ 'admin.sasSources.musicBrainz.candidates' | translate: { checked: sources.musicBrainz.candidatesChecked, total: sources.musicBrainz.candidatesTotal } }}</span>
              </span>
              <button sourceActions type="button" appButton variant="neutral" size="sm" class="min-h-11!" [disabled]="store.busy() || !sources.musicBrainz.enabled" (click)="verifyMusicBrainz()"
                [attr.aria-label]="'admin.sasSources.musicBrainz.verify' | translate" data-testid="musicbrainz-verify">{{ 'admin.sasSources.musicBrainz.verifyShort' | translate }}</button>
              <ng-container ngProjectAs="[sourceStatus]">
                @if (store.verifyQueued() !== null) {
                  <p class="m-0 text-sm text-(--text-hi)" role="status" data-testid="musicbrainz-queued">{{ 'admin.sasSources.musicBrainz.queued' | translate: { count: store.verifyQueued() } }}</p>
                }
                @if (musicBrainzErrorKey(); as key) {
                  <p role="alert" class="m-0 text-xs text-(--text-error)" data-testid="musicbrainz-error">{{ key | translate }}</p>
                }
              </ng-container>

              @if (sources.musicBrainz.waiting.length === 0) {
                <app-admin-empty-state testId="musicbrainz-empty" messageKey="admin.sasSources.musicBrainz.none" />
              } @else {
                <ul class="m-0 flex max-h-80 flex-col overflow-y-auto p-0">
                  @for (track of sources.musicBrainz.waiting; track track.id) {
                    <li class="flex items-center justify-between gap-3 py-2 text-sm" style="border-top:1px solid var(--border-subtle)" data-testid="musicbrainz-track">
                      <span class="min-w-0 flex flex-col">
                        <span class="truncate text-(--text-hi)">{{ track.title }}</span>
                        <span class="truncate text-xs text-(--text-muted)">{{ track.artist }}</span>
                      </span>
                      @if (!track.hasIsrc) {
                        <span class="shrink-0 text-xs text-(--text-muted)">{{ 'admin.sasSources.musicBrainz.noCode' | translate }}</span>
                      }
                    </li>
                  }
                </ul>
              }
            </app-source-row>
          </section>

          <section class="rounded-(--radius-card) p-4" style="background:var(--bg-surface);border:1px solid var(--border-subtle)" data-testid="sources-pool">
            <div class="mb-4 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
              <h2 class="m-0 text-base font-semibold text-(--text-hi)">{{ 'admin.sasSources.balance.title' | translate }}</h2>
              <p class="m-0 text-xs" [style.color]="shortfall() ? 'var(--text-accent)' : 'var(--text-muted)'" data-testid="sources-pool-summary">{{
                (shortfall() ? 'admin.sasSources.balance.summaryShort' : 'admin.sasSources.balance.summaryOk') | translate: shortfallParams() }}</p>
            </div>
            <app-pool-balance [pool]="sources.pool" />
          </section>
        </div>
      }
    </div>
  `,
})
export class SourcesPage {
  protected readonly store = inject(SourcesStore);
  protected readonly counts = inject(AdminCounts);
  protected readonly errorMessageKey = errorMessageKey;
  protected readonly rowGrid = SOURCE_ROW_GRID;

  protected readonly input = signal('');
  protected readonly playlistErrorKey = signal<string | null>(null);
  protected readonly rhythmErrorKey = signal<string | null>(null);
  protected readonly fansErrorKey = signal<string | null>(null);
  protected readonly clipsErrorKey = signal<string | null>(null);
  protected readonly musicBrainzErrorKey = signal<string | null>(null);

  protected readonly shortfalls = computed(() => {
    const sources = this.store.sources();
    return sources ? poolShortfalls(sources.pool) : [];
  });
  protected readonly shortfall = computed(() => {
    const sources = this.store.sources();
    return sources ? biggestShortfall(sources.pool) : null;
  });
  protected readonly shortfallParams = computed(() => {
    const band = this.shortfall();
    return band ? { band: bandText(band) } : {};
  });
  /** Les morceaux en attente que « Vérifier » peut demander : seuls ceux-là appellent un geste. */
  protected readonly verifiable = computed(() => this.store.sources()?.musicBrainz.waiting.filter(t => t.hasIsrc).length ?? 0);
  protected readonly lastPass = computed(() => lastDeezerPass(this.store.sources()?.playlists ?? []));
  protected readonly neverRead = computed(() => neverReadCount(this.store.sources()?.playlists ?? []));
  protected readonly activeCount = computed(() => {
    const sources = this.store.sources();
    return sources ? countActiveSources(sources, this.store.contributions()) : { active: 0, total: 0 };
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

  /** La page publique de la playlist chez Deezer (le lien ne porte que l'identifiant déjà affiché). */
  protected deezerPlaylistUrl(playlistId: number): string {
    return `https://www.deezer.com/playlist/${playlistId}`;
  }

  protected async verifyMusicBrainz(): Promise<void> {
    this.musicBrainzErrorKey.set(this.keyOf(await this.store.verifyMusicBrainz()));
  }

  protected async run(): Promise<void> {
    this.rhythmErrorKey.set(this.keyOf(await this.store.run()));
  }

  private keyOf(error: AppError | null): string | null {
    return error ? errorMessageKey(error.code) : null;
  }
}
