import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { AdminRefreshRun, AdminRefreshRunDetail } from '../../../domain/admin-playlist';
import { AdminLoadErrorComponent } from '../../load-state/admin-load-error.component';

/** Une valeur avant et après : « 38 → 36 », ou un trait quand on ne la connaît pas. */
export function beforeAfter(before: number | null, after: number | null): string {
  if (before === null && after === null) return '-';
  return before === after ? String(after) : `${before ?? '?'} → ${after ?? '?'}`;
}

/**
 * L'historique d'une playlist : un tableau récapitulatif, une ligne par vérification qui a changé quelque chose (date, origine, taille, jouables, muets), la plus récente d'abord.
 * Choisir une ligne déplie le détail par morceau (ajoutés, retirés, devenus muets, redevenus jouables : artiste et titre). Une vérification qui ne change rien n'y figure pas.
 * Lecture seule.
 */
@Component({
  selector: 'app-playlist-history',
  imports: [DatePipe, TranslatePipe, AdminLoadErrorComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex flex-col gap-2', 'data-testid': 'admin-playlist-history' },
  template: `
    @if (runs(); as list) {
      @if (list.length === 0) {
        <p class="text-sm" style="color:var(--text-muted)" data-testid="history-empty">{{ 'admin.playlists.history.empty' | translate }}</p>
      } @else {
        <ul class="flex flex-col">
          @for (run of list; track run.id) {
            <li style="border-top:1px solid var(--border-subtle)">
              <button type="button" data-testid="history-run" (click)="chosen.emit(openRunId() === run.id ? null : run.id)" [attr.aria-expanded]="openRunId() === run.id"
                class="w-full min-h-11 flex flex-col gap-0.5 py-2 text-left cursor-pointer text-sm">
                <span class="flex items-center justify-between gap-2">
                  <span style="color:var(--text-hi)">{{ run.at | date: 'dd/MM/yyyy HH:mm' }}</span>
                  <span class="text-xs" style="color:var(--text-muted)">
                    {{ 'admin.playlists.history.scope.' + run.scope | translate }}@if (run.forced) { · {{ 'admin.playlists.history.forced' | translate }} }
                  </span>
                </span>
                <span class="text-xs tabular-nums" style="color:var(--text-muted)" data-testid="history-summary">
                  @if (run.gone) {
                    <b style="color:var(--color-fail)">{{ 'admin.playlists.gone' | translate }}</b>
                  } @else {
                    @if (run.scope === 'source') { {{ 'admin.playlists.history.announced' | translate }} {{ beforeAfter(run.announcedBefore, run.announcedAfter) }} · }
                    {{ 'admin.playlists.history.playable' | translate }} {{ beforeAfter(run.playableBefore, run.playableAfter) }}
                    · {{ 'admin.playlists.history.silent' | translate }} {{ beforeAfter(run.silentBefore, run.silentAfter) }}
                    @if (run.changedTracks > 0) { · {{ ('admin.playlists.history.changedTracks.' + (run.changedTracks === 1 ? 'one' : 'other')) | translate: { count: run.changedTracks } }} }
                  }
                </span>
              </button>
              @if (openRunId() === run.id) {
                <div class="pb-2 pl-3" data-testid="history-run-detail">
                  @if (runDetail(); as detail) {
                    @if (detail.changes.length === 0) {
                      <p class="text-xs" style="color:var(--text-muted)">{{ 'admin.playlists.history.noTracks' | translate }}</p>
                    }
                    <ul class="flex flex-col">
                      @for (change of detail.changes; track $index) {
                        <li class="flex items-center justify-between gap-2 py-1 text-xs" data-testid="history-change">
                          <span class="min-w-0">
                            <span class="block truncate">{{ change.artist }} · {{ change.title }}</span>
                            @if (change.replacement) { <span class="block truncate" style="color:var(--text-muted)" data-testid="history-replacement">→ {{ change.replacement }}</span> }
                          </span>
                          <span class="shrink-0 font-semibold" [style.color]="tone(change.kind)">{{ 'admin.playlists.history.change.' + change.kind | translate }}</span>
                        </li>
                      }
                    </ul>
                  } @else if (runErrorKey()) {
                    <p class="text-xs" style="color:var(--color-fail)" role="alert">{{ runErrorKey()! | translate }}</p>
                  } @else {
                    <p class="text-xs" role="status" style="color:var(--text-muted)">{{ 'admin.playlists.detailLoading' | translate }}</p>
                  }
                </div>
              }
            </li>
          }
        </ul>
      }
    } @else if (errorKey()) {
      <app-admin-load-error [messageKey]="errorKey()!" (retry)="retry.emit()" />
    } @else {
      <p class="text-sm" role="status" style="color:var(--text-muted)" data-testid="history-loading">{{ 'admin.playlists.detailLoading' | translate }}</p>
    }
  `,
})
export class PlaylistHistoryComponent {
  /** Les lignes du journal ; `null` tant que la lecture n'a pas abouti. */
  readonly runs = input<readonly AdminRefreshRun[] | null>(null);
  readonly errorKey = input<string | null>(null);
  readonly openRunId = input<number | null>(null);
  readonly runDetail = input<AdminRefreshRunDetail | null>(null);
  readonly runErrorKey = input<string | null>(null);
  /** Une ligne choisie (ou `null` : la refermer). */
  readonly chosen = output<number | null>();
  readonly retry = output();

  protected readonly beforeAfter = beforeAfter;

  /** Devenu muet ou sans version en rouge, le reste en sourdine. */
  protected tone(kind: string): string {
    return kind === 'turned_silent' || kind === 'no_version' ? 'var(--color-fail)' : 'var(--text-muted)';
  }
}
