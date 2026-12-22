import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, effect, input, output, signal, untracked } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { ButtonComponent } from '../../../../ui/button/button.component';
import { AdminPlaylistDetail, AdminRefreshRun, AdminRefreshRunDetail } from '../../../domain/admin-playlist';
import { AdminLoadErrorComponent } from '../../load-state/admin-load-error.component';
import { PlaylistHistoryComponent } from '../playlist-history/playlist-history.component';

/** Le délai avant de relire la fiche après une relance : la vérification passe par une file serveur, qui rend la main en quelques secondes. */
const RELOAD_DELAY_MS = 6000;

/**
 * La fiche d'une playlist dans la feuille de détail : le déposant, les dates de vérification, les compteurs, les morceaux du défi le plus récent avec leur état
 * (jouable, muet, remplacé) et, pour une playlist faite à la main ou convertie, son pool avec la version jouable de chaque muet qui en a une. Seule action : « Actualiser » relance la vérification, rien ne se modifie. Ni code de lien, ni pochette, ni audio.
 */
@Component({
  selector: 'app-playlist-detail',
  imports: [DatePipe, TranslatePipe, ButtonComponent, AdminLoadErrorComponent, PlaylistHistoryComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex flex-col gap-4', 'data-testid': 'admin-playlist-detail' },
  template: `
    @if (detail(); as d) {
      <dl class="grid grid-cols-[7.5rem_minmax(0,1fr)] gap-x-3 gap-y-1 text-sm">
        <dt style="color:var(--text-faint)">{{ 'admin.playlists.detail.owner' | translate }}</dt>
        <dd data-testid="detail-owner">{{ d.playlist.creatorPseudo ?? '-' }} · {{ 'admin.playlists.kind.' + d.playlist.kind | translate }}</dd>
        @if (d.originUrl) {
          <dt style="color:var(--text-faint)">{{ 'admin.playlists.detail.origin' | translate }}</dt>
          <dd><a [href]="d.originUrl" target="_blank" rel="noopener noreferrer" class="underline" style="color:var(--text-hi)" data-testid="detail-origin">{{ 'admin.playlists.detail.originLink' | translate }}</a></dd>
        }
        <dt style="color:var(--text-faint)">{{ 'admin.playlists.detail.checked' | translate }}</dt>
        <dd data-testid="detail-checked" [style.color]="d.playlist.stale ? 'var(--color-warn)' : null">{{ d.playlist.checkedAt ? (d.playlist.checkedAt | date: 'dd/MM/yyyy HH:mm') : '-' }}</dd>
        <dt style="color:var(--text-faint)">{{ 'admin.playlists.detail.next' | translate }}</dt>
        <dd data-testid="detail-next">{{ d.playlist.nextCheckAt ? (d.playlist.nextCheckAt | date: 'dd/MM/yyyy HH:mm') : '-' }}</dd>
        <dt style="color:var(--text-faint)">{{ 'admin.playlists.detail.lastGame' | translate }}</dt>
        <dd>{{ d.playlist.lastPlayedAt ? (d.playlist.lastPlayedAt | date: 'dd/MM/yyyy HH:mm') : '-' }}</dd>
        <dt style="color:var(--text-faint)">{{ 'admin.playlists.detail.games' | translate }}</dt>
        <dd>{{ 'admin.playlists.detail.gamesValue' | translate: { sessions: d.playlist.sessions, finished: d.playlist.finished, abandoned: d.playlist.abandoned } }}</dd>
        <dt style="color:var(--text-faint)">{{ 'admin.playlists.detail.challenges' | translate }}</dt>
        <dd>{{ d.playlist.challenges }}</dd>
        @if (d.playlist.sentSilent > 0) {
          <dt style="color:var(--text-faint)">{{ 'admin.playlists.detail.alert' | translate }}</dt>
          <dd data-testid="detail-alert" style="color:var(--color-warn)">{{ ('admin.playlists.detail.alertValue.' + (d.playlist.sentSilent === 1 ? 'one' : 'other')) | translate: { count: d.playlist.sentSilent } }}</dd>
        }
      </dl>

      <div class="grid grid-cols-4 gap-1.5" data-testid="detail-counters">
        @for (counter of counters(d.playlist); track counter.key) {
          <div class="rounded-(--radius-button) p-2" style="border:1px solid var(--border-neutral)">
            <b class="block text-base tabular-nums" [style.color]="counter.alert ? 'var(--color-fail)' : null">{{ counter.value ?? '-' }}</b>
            <small style="color:var(--text-muted)">{{ 'admin.playlists.detail.' + counter.key | translate }}</small>
          </div>
        }
      </div>

      <div class="flex flex-col gap-1">
        <button type="button" appButton variant="neutral" size="sm" data-testid="detail-refresh" [disabled]="refreshing()" (click)="refresh.emit()">
          {{ (refreshing() ? 'admin.playlists.detail.refreshing' : 'admin.playlists.detail.refresh') | translate }}
        </button>
        @if (refreshQueued()) { <p class="text-xs" style="color:var(--text-muted)" role="status" data-testid="detail-refresh-queued">{{ 'admin.playlists.detail.refreshQueued' | translate }}</p> }
        @if (refreshErrorKey(); as key) { <p class="text-xs" style="color:var(--color-fail)" role="alert" data-testid="detail-refresh-error">{{ key | translate }}</p> }
      </div>

      <div class="flex gap-1.5" role="tablist">
        @for (name of tabs; track name) {
          <button type="button" role="tab" [attr.data-testid]="'detail-tab-' + name" [attr.aria-selected]="tab() === name" (click)="show(name)"
            class="min-h-11 px-3 rounded-(--radius-button) text-sm cursor-pointer"
            [style.border]="tab() === name ? '1px solid var(--text-hi)' : '1px solid var(--border-neutral)'" [style.color]="tab() === name ? 'var(--text-hi)' : 'var(--text-muted)'">
            {{ 'admin.playlists.detail.tab.' + name | translate }}
          </button>
        }
      </div>

      @if (tab() === 'history') {
        <app-playlist-history [runs]="history()" [errorKey]="historyErrorKey()" [openRunId]="openRunId()" [runDetail]="runDetail()" [runErrorKey]="runErrorKey()"
          (chosen)="runChosen.emit($event)" (retry)="historyRequested.emit()" />
      } @else {
      <section class="flex flex-col gap-1">
        <h3 class="text-sm font-semibold" style="color:var(--text-muted)">{{ 'admin.playlists.detail.tracks' | translate }}</h3>
        <ul class="flex flex-col" data-testid="detail-tracks">
          @for (track of d.tracks; track track.position) {
            <li class="flex items-center justify-between gap-2 py-2 text-sm" style="border-top:1px solid var(--border-subtle)">
              <span class="min-w-0"><span class="block truncate">{{ track.title }}</span><span class="block truncate text-xs" style="color:var(--text-muted)">{{ track.artist }}</span></span>
              <span class="shrink-0 text-xs font-semibold" [style.color]="tone(track.state)">
                {{ 'admin.playlists.trackState.' + track.state | translate }}
                @if (track.substitution) { · {{ 'admin.playlists.substitution.' + track.substitution | translate }} }
              </span>
            </li>
          }
        </ul>
      </section>

      @if (d.silent; as silent) {
        <section class="flex flex-col gap-1">
          <h3 class="text-sm font-semibold" style="color:var(--text-muted)">{{ 'admin.playlists.detail.silentList' | translate: { count: silent.length } }}</h3>
          @if (silent.length === 0) {
            <p class="text-sm" style="color:var(--text-muted)" data-testid="detail-silent-none">{{ 'admin.playlists.detail.silentNone' | translate }}</p>
          }
          <ul class="flex flex-col" data-testid="detail-silent">
            @for (track of silent; track $index) {
              <li class="py-2 text-sm truncate" style="border-top:1px solid var(--border-subtle)">{{ track.artist }} · {{ track.title }}</li>
            }
          </ul>
        </section>
      }

      @if (d.pool.length > 0) {
        <section class="flex flex-col gap-1">
          <h3 class="text-sm font-semibold" style="color:var(--text-muted)">{{ 'admin.playlists.detail.pool' | translate: { count: d.pool.length } }}</h3>
          <button type="button" class="self-start min-h-11 px-3 rounded-(--radius-button) text-sm cursor-pointer" data-testid="detail-pool-silent-only" [attr.aria-pressed]="silentOnly()" (click)="silentOnly.set(!silentOnly())"
            [style.border]="silentOnly() ? '1px solid var(--text-hi)' : '1px solid var(--border-neutral)'" [style.color]="silentOnly() ? 'var(--text-hi)' : 'var(--text-muted)'">
            {{ 'admin.playlists.detail.silentOnly' | translate }}
          </button>
          <ul class="flex flex-col" data-testid="detail-pool">
            @for (track of poolShown(d.pool); track $index) {
              <li class="flex flex-col gap-0.5 py-2 text-sm" style="border-top:1px solid var(--border-subtle)">
                <span class="flex items-center justify-between gap-2">
                  <span class="min-w-0 truncate">{{ track.artist }} · {{ track.title }}</span>
                  <span class="shrink-0 text-xs font-semibold" [style.color]="tone(track.state)">{{ 'admin.playlists.poolState.' + track.state | translate }}</span>
                </span>
                @if (track.state === 'replaced') {
                  <span class="text-xs truncate" style="color:var(--text-muted)" data-testid="pool-replacement">
                    → {{ track.replacementArtist }} · {{ track.replacementTitle }}
                    @if (track.replacementKind) { · {{ 'admin.playlists.substitution.' + track.replacementKind | translate }} }
                  </span>
                }
              </li>
            }
          </ul>
        </section>
      }
      }
    } @else if (errorKey()) {
      <app-admin-load-error [messageKey]="errorKey()!" [traceId]="traceId()" (retry)="retry.emit()" />
    } @else {
      <p class="text-sm" role="status" style="color:var(--text-muted)" data-testid="detail-loading">{{ 'admin.playlists.detailLoading' | translate }}</p>
    }
  `,
})
export class PlaylistDetailComponent {
  /** La fiche lue ; `null` tant que la lecture n'a pas abouti. */
  readonly detail = input<AdminPlaylistDetail | null>(null);
  /** La clé de traduction de l'échec de lecture, `null` sans échec. */
  readonly errorKey = input<string | null>(null);
  readonly traceId = input<string | null>(null);
  readonly retry = output();
  /** Une relance est en cours. */
  readonly refreshing = input(false);
  readonly refreshErrorKey = input<string | null>(null);
  /** La relance a été prise : un message annonce la mise à jour. */
  readonly refreshQueued = input(false);
  /** « Actualiser » : relancer la vérification de cette playlist. */
  readonly refresh = output();

  /** Les lignes du journal ; `null` tant qu'elles ne sont pas lues. */
  readonly history = input<readonly AdminRefreshRun[] | null>(null);
  readonly historyErrorKey = input<string | null>(null);
  readonly openRunId = input<number | null>(null);
  readonly runDetail = input<AdminRefreshRunDetail | null>(null);
  readonly runErrorKey = input<string | null>(null);
  /** L'onglet Historique s'ouvre (ou « Réessayer ») : la page lit le journal. */
  readonly historyRequested = output();
  readonly runChosen = output<number | null>();

  private readonly playlistId = computed(() => this.detail()?.playlist.id ?? null);
  /** Le filtre du pool : seulement les muets sans solution. */
  protected readonly silentOnly = signal(false);
  protected poolShown(pool: AdminPlaylistDetail['pool']): AdminPlaylistDetail['pool'] {
    return this.silentOnly() ? pool.filter(t => t.state === 'silent') : pool;
  }
  protected readonly tabs = ['tracks', 'history'] as const;
  protected readonly tab = signal<'tracks' | 'history'>('tracks');

  protected show(name: 'tracks' | 'history'): void {
    this.tab.set(name);
    if (name === 'history' && this.history() === null) this.historyRequested.emit();
  }
  /** Quelques secondes après une relance prise : la page relit la fiche. */
  readonly reloadRequested = output();

  constructor() {
    // Une autre playlist : on revient aux morceaux.
    effect(() => {
      const id = this.playlistId();
      untracked(() => {
        if (id !== null) {
          this.tab.set('tracks');
          this.silentOnly.set(false);
        }
      });
    });
    effect(onCleanup => {
      if (!this.refreshQueued()) return;
      const timer = setTimeout(() => this.reloadRequested.emit(), RELOAD_DELAY_MS);
      onCleanup(() => clearTimeout(timer));
    });
  }

  /** La couleur de l'état d'un morceau : muet en rouge, remplacé en jaune, le reste en sourdine. */
  protected tone(state: string): string {
    if (state === 'silent') return 'var(--color-fail)';
    return state === 'replaced' ? 'var(--color-warn)' : 'var(--text-muted)';
  }

  /** Les quatre compteurs de la fiche, dans l'ordre ; les muets sans solution se lisent en rouge. */
  protected counters(p: AdminPlaylistDetail['playlist']): readonly { key: string; value: number | null; alert: boolean }[] {
    return [
      { key: 'announced', value: p.announced, alert: false },
      { key: 'playable', value: p.playable, alert: false },
      { key: 'silent', value: p.silent, alert: (p.silent ?? 0) > 0 },
      { key: 'replaced', value: p.replaced, alert: false },
    ];
  }
}
