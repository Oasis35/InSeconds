import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, ElementRef, Injector, afterNextRender, computed, effect, inject, input, output, signal, untracked } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { ButtonComponent } from '../../../../ui/button/button.component';
import { AdminPlaylistDetail, AdminRefreshRun, AdminRefreshRunDetail } from '../../../domain/admin-playlist';
import { AdminLoadErrorComponent } from '../../load-state/admin-load-error.component';
import { MutedTracksComponent } from '../muted-tracks/muted-tracks.component';
import { PlaylistHistoryComponent } from '../playlist-history/playlist-history.component';

/** Le délai avant de relire la fiche après une relance : la vérification passe par une file serveur, qui rend la main en quelques secondes. */
const RELOAD_DELAY_MS = 6000;

/** Les listes de la fiche : les titres muets, le dernier tirage, les morceaux ajoutés à la main et le journal des vérifications. */
type DetailSection = 'silent' | 'tracks' | 'pool' | 'history';

/**
 * La fiche d'une playlist : le déposant, les dates de vérification, les compteurs, puis ses listes (titres muets sans solution, morceaux du défi le plus récent avec
 * leur état, pool d'une playlist faite à la main ou convertie avec la version jouable de chaque muet qui en a une, journal des vérifications). Sur PC (`wide`), les
 * listes sont des onglets sous la fiche, les muets ouverts d'office ; sur téléphone, la fiche est courte et chaque ligne ouvre l'écran d'une liste.
 * Seule action : « Actualiser » relance la vérification, rien ne se modifie. Ni code de lien, ni pochette, ni audio.
 */
@Component({
  selector: 'app-playlist-detail',
  imports: [DatePipe, TranslatePipe, ButtonComponent, AdminLoadErrorComponent, MutedTracksComponent, PlaylistHistoryComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex flex-col gap-4', 'data-testid': 'admin-playlist-detail' },
  template: `
    @if (detail(); as d) {
      @if (subScreen(); as name) {
        <div class="flex items-center gap-2">
          <button type="button" data-testid="detail-back" (click)="back()" [attr.aria-label]="'admin.playlists.detail.back' | translate"
            class="inline-flex size-11 shrink-0 items-center justify-center rounded-(--radius-button) text-lg cursor-pointer" style="border:1px solid var(--border-neutral);color:var(--text-light)"><span aria-hidden="true">‹</span></button>
          <h3 class="text-base font-semibold" style="color:var(--text-hi)" data-testid="detail-screen-title">
            {{ 'admin.playlists.detail.menu.' + name | translate }}@if (countOf(name) !== null) {<span class="tabular-nums"> · {{ countOf(name) }}</span>}
          </h3>
        </div>
      } @else {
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

        @if (wide()) {
          <div class="flex flex-wrap gap-1.5" role="tablist">
            @for (entry of sections(); track entry.name) {
              <button type="button" role="tab" [attr.data-testid]="'detail-tab-' + entry.name" [attr.aria-selected]="section() === entry.name" (click)="show(entry.name)"
                class="min-h-11 px-3 rounded-(--radius-button) text-sm whitespace-nowrap cursor-pointer"
                [style.border]="section() === entry.name ? '1px solid var(--text-hi)' : '1px solid var(--border-neutral)'" [style.color]="section() === entry.name ? 'var(--text-hi)' : 'var(--text-muted)'">
                {{ 'admin.playlists.detail.tab.' + entry.name | translate }}@if (entry.count !== null) {<span class="tabular-nums"> · {{ entry.count }}</span>}
              </button>
            }
          </div>
        } @else {
          <ul class="flex flex-col" data-testid="detail-menu">
            @for (entry of sections(); track entry.name) {
              <li style="border-top:1px solid var(--border-subtle)">
                <button type="button" [attr.data-testid]="'detail-row-' + entry.name" (click)="open(entry.name)" class="flex min-h-14 w-full items-center justify-between gap-2 text-left text-sm cursor-pointer">
                  <span style="color:var(--text-hi)">{{ 'admin.playlists.detail.menu.' + entry.name | translate }}</span>
                  <span class="shrink-0 tabular-nums" style="color:var(--text-muted)">{{ entry.count }} <span aria-hidden="true">›</span></span>
                </button>
              </li>
            }
          </ul>
          @if (d.silent?.length) {
            <button type="button" appButton variant="neutral" size="sm" data-testid="detail-export" (click)="exportRequested.emit()">{{ 'admin.playlists.detail.muted.export' | translate }}</button>
          }
        }
      }

      @switch (section()) {
        @case ('silent') {
          <app-muted-tracks [tracks]="d.silent" [wide]="wide()" [resetKey]="d.playlist.id" (exportRequested)="exportRequested.emit()" />
        }
        @case ('tracks') {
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
        }
        @case ('pool') {
          <section class="flex flex-col gap-1">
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
        @case ('history') {
          <app-playlist-history [runs]="history()" [errorKey]="historyErrorKey()" [openRunId]="openRunId()" [runDetail]="runDetail()" [runErrorKey]="runErrorKey()"
            (chosen)="runChosen.emit($event)" (retry)="historyRequested.emit()" />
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
  /** PC : des onglets et la liste des muets paginée ; téléphone : des lignes qui ouvrent chacune l'écran de leur liste. */
  readonly wide = input(false);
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
  /** « Exporter en CSV » : la page écrit le fichier de tous les titres muets. */
  readonly exportRequested = output();

  /** Les lignes du journal ; `null` tant qu'elles ne sont pas lues. */
  readonly history = input<readonly AdminRefreshRun[] | null>(null);
  readonly historyErrorKey = input<string | null>(null);
  readonly openRunId = input<number | null>(null);
  readonly runDetail = input<AdminRefreshRunDetail | null>(null);
  readonly runErrorKey = input<string | null>(null);
  /** L'historique s'ouvre (ou « Réessayer ») : la page lit le journal. */
  readonly historyRequested = output();
  readonly runChosen = output<number | null>();
  /** Quelques secondes après une relance prise : la page relit la fiche. */
  readonly reloadRequested = output();

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);
  private readonly playlistId = computed(() => this.detail()?.playlist.id ?? null);
  /** La liste demandée ; `null` : aucune (les muets sur PC, la fiche courte sur téléphone). */
  private readonly chosen = signal<DetailSection | null>(null);
  /** Le filtre du pool : seulement les muets sans solution. */
  protected readonly silentOnly = signal(false);

  /** Les listes proposées, avec leur effectif (`null` quand il n'est pas connu) ; pas de pool vide. */
  protected readonly sections = computed<readonly { name: DetailSection; count: number | null }[]>(() => {
    const detail = this.detail();
    if (!detail) return [];
    return [
      { name: 'silent', count: detail.silent?.length ?? null },
      { name: 'tracks', count: detail.tracks.length },
      ...(detail.pool.length > 0 ? [{ name: 'pool' as const, count: detail.pool.length }] : []),
      { name: 'history', count: null },
    ];
  });
  /** La liste montrée ; `null` sur la fiche courte du téléphone. */
  protected readonly section = computed<DetailSection | null>(() => {
    const chosen = this.chosen();
    const offered = chosen !== null && this.sections().some(s => s.name === chosen);
    if (offered) return chosen;
    return this.wide() ? 'silent' : null;
  });
  /** Téléphone : la liste qui occupe tout l'écran, à la place de la fiche. */
  protected readonly subScreen = computed(() => (this.wide() ? null : this.section()));

  protected countOf(name: DetailSection): number | null {
    return this.sections().find(s => s.name === name)?.count ?? null;
  }

  protected show(name: DetailSection): void {
    this.chosen.set(name);
    if (name === 'history' && this.history() === null) this.historyRequested.emit();
  }

  /** Téléphone : ouvre l'écran d'une liste, le focus sur son Retour. */
  protected open(name: DetailSection): void {
    this.show(name);
    this.focusOnNextRender('detail-back');
  }

  /** Téléphone : revient à la fiche, le focus sur la ligne d'où l'on vient. */
  protected back(): void {
    const from = this.section();
    this.chosen.set(null);
    this.focusOnNextRender(`detail-row-${from}`);
  }

  private focusOnNextRender(testId: string): void {
    afterNextRender(() => this.host.nativeElement.querySelector<HTMLElement>(`[data-testid="${testId}"]`)?.focus(), { injector: this.injector });
  }

  protected poolShown(pool: AdminPlaylistDetail['pool']): AdminPlaylistDetail['pool'] {
    return this.silentOnly() ? pool.filter(t => t.state === 'silent') : pool;
  }

  constructor() {
    // Une autre playlist : on revient à l'ouverture de la fiche.
    effect(() => {
      const id = this.playlistId();
      untracked(() => {
        if (id !== null) {
          this.chosen.set(null);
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
