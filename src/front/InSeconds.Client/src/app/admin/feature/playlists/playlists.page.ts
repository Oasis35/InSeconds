import { ChangeDetectionStrategy, Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { Router } from '@angular/router';
import { ModalService } from '../../../ui/modal/modal.service';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { errorMessageKey } from '../../../core/errors/error-messages';
import { FileDownload } from '../../../core/download/file-download';
import { LanguageService } from '../../../core/i18n/language.service';
import { WIDE_SCREEN } from '../../../core/layout/wide-screen';
import { PlaylistActivityStore } from '../../data-access/playlist-activity.store';
import { AdminPlaylistsStore } from '../../data-access/playlists.store';
import { AdminDeletedPlaylist, AdminPlaylistKind, AdminPlaylistView } from '../../domain/admin-playlist';
import { MutedExport, koTracks, mutedCsv, mutedFileName } from '../../domain/muted-tracks';
import { AdminDetailComponent } from '../../ui/detail/admin-detail.component';
import { AdminEmptyStateComponent } from '../../ui/load-state/admin-empty-state.component';
import { AdminLoadErrorComponent } from '../../ui/load-state/admin-load-error.component';
import { ModeActivityComponent } from '../../ui/mode-activity/mode-activity.component';
import { DeletedPlaylistsComponent } from '../../ui/playlists/deleted-playlists/deleted-playlists.component';
import { OwnerListComponent } from '../../ui/playlists/owner-list/owner-list.component';
import { DetailSection, PlaylistDetailComponent } from '../../ui/playlists/playlist-detail/playlist-detail.component';
import { PlaylistRowComponent } from '../../ui/playlists/playlist-row/playlist-row.component';
import { injectNestedDetailParam } from '../detail/detail-param';

/**
 * `/admin/playlists` : la fréquentation des défis sur playlist (aujourd'hui, puis une période), et dessous les playlists déposées par les joueurs, la plus récemment active d'abord. Une recherche (titre ou pseudo du déposant),
 * des vues (tout, en problème, jamais jouées, anciennes), l'origine, et « Par déposant » qui remonte à toutes les playlists d'une personne. Choisir une playlist ouvre sa
 * fiche (`?playlist=<id>` : plein écran sur téléphone, colonne de droite de la page sur PC, qui défile avec elle ; `&liste=` pour la liste ouverte) : dates de vérification, compteurs, titres muets (avec
 * leur export CSV), morceaux du dernier défi, pool et journal. La liste n'est lue qu'à l'ouverture ; un échec de lecture se réessaie sur place. Jamais le code du lien, ni pochette ni audio.
 */
@Component({
  selector: 'app-admin-playlists-page',
  imports: [TranslatePipe, ModeActivityComponent, AdminDetailComponent, AdminEmptyStateComponent, AdminLoadErrorComponent, PlaylistRowComponent, PlaylistDetailComponent, OwnerListComponent, DeletedPlaylistsComponent],
  providers: [AdminPlaylistsStore, PlaylistActivityStore],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex w-full min-w-0 flex-col items-center gap-4' },
  template: `
    <h1 class="sr-only">{{ 'admin.nav.playlists' | translate }}</h1>
    <div class="w-full min-w-0 max-w-2xl lg:max-w-none" data-testid="playlists-activity">
      @if (activity.error(); as error) {
        <app-admin-load-error [messageKey]="messageKey(error.code)" [traceId]="error.traceId" (retry)="activity.load()" />
      } @else if (activity.activity(); as figures) {
        <app-mode-activity [activity]="figures" extraLabelKey="admin.activity.created" [lang]="language.current()" />
      } @else {
        <!-- La place des deux cartes : la liste ne descend pas quand elles arrivent. -->
        <p class="min-h-[27rem] rounded-(--radius-card) bg-(--bg-surface) p-5 text-center text-sm text-(--text-muted) lg:min-h-[20rem]" role="status" data-testid="activity-loading">{{ 'admin.stats.loading' | translate }}</p>
      }
    </div>
    <!-- PC, fiche ouverte : deux colonnes, comme l'écran Jour. -->
    <div [class]="selected() ? 'grid w-full min-w-0 max-w-2xl gap-4 lg:max-w-none lg:grid-cols-2 lg:items-start' : 'flex w-full min-w-0 max-w-2xl flex-col lg:max-w-none'">
    <section class="flex min-w-0 flex-col gap-4" data-testid="admin-playlists-page">
      <div class="@container rounded-xl flex flex-col overflow-hidden bg-(--bg-surface)">
        <div class="flex flex-wrap items-center justify-between gap-3 p-4">
          <h2 class="text-sm font-semibold text-(--text-muted)">
            {{ 'admin.playlists.title' | translate }}
            @if (store.isFulfilled() && store.playlists().length > 0) {
              <span class="font-normal tabular-nums" data-testid="playlists-count">· {{ store.filtered().length }} / {{ store.playlists().length }}</span>
            }
          </h2>
          <label for="playlists-filter-text" class="sr-only">{{ 'admin.playlists.filterPlaceholder' | translate }}</label>
          <input id="playlists-filter-text" type="search" [value]="store.filters().text" (input)="store.setText($any($event.target).value)"
            [placeholder]="'admin.playlists.filterPlaceholder' | translate" class="app-input w-full sm:w-64 px-3 py-2 rounded-lg text-sm outline-none" />
        </div>

        @if (store.isFulfilled() && (store.playlists().length > 0 || store.deleted().length > 0)) {
          <div class="flex flex-wrap items-center gap-2 px-4 pb-3" data-testid="playlists-filters">
            @for (view of views; track view) {
              <button type="button" data-testid="view-chip" (click)="showDeleted.set(false); store.setView(view)" [attr.aria-pressed]="!showDeleted() && store.filters().view === view"
                class="min-h-11 px-3 rounded-(--radius-button) text-sm cursor-pointer"
                [style.border]="chipBorder(!showDeleted() && store.filters().view === view)" [style.color]="chipColor(!showDeleted() && store.filters().view === view)">
                {{ 'admin.playlists.view.' + view | translate }}@if (view === 'problems' && store.problemCount() > 0) { <span class="tabular-nums"> · {{ store.problemCount() }}</span> }
              </button>
            }
            @if (store.deleted().length > 0) {
              <button type="button" data-testid="deleted-chip" (click)="showDeleted.set(!showDeleted())" [attr.aria-pressed]="showDeleted()"
                class="min-h-11 px-3 rounded-(--radius-button) text-sm cursor-pointer"
                [style.border]="chipBorder(showDeleted())" [style.color]="chipColor(showDeleted())">
                {{ 'admin.playlists.deleted.chip' | translate }}<span class="tabular-nums"> · {{ store.deleted().length }}</span>
              </button>
            }
            @for (origin of origins; track origin) {
              <button type="button" data-testid="origin-chip" (click)="store.setOrigin(store.filters().origin === origin ? 'all' : origin)" [attr.aria-pressed]="store.filters().origin === origin"
                class="min-h-11 px-3 rounded-(--radius-button) text-sm cursor-pointer"
                [style.border]="chipBorder(store.filters().origin === origin)" [style.color]="chipColor(store.filters().origin === origin)">
                {{ 'admin.playlists.kind.' + origin | translate }}
              </button>
            }
            <button type="button" data-testid="owners-toggle" (click)="ownersOpen.set(!ownersOpen())" [attr.aria-expanded]="ownersOpen()"
              class="min-h-11 px-3 rounded-(--radius-button) text-sm cursor-pointer"
              [style.border]="store.filters().owner !== null ? '1px solid var(--color-accent-3)' : '1px solid var(--border-neutral)'" [style.color]="store.filters().owner !== null ? 'var(--color-accent-3)' : 'var(--text-muted)'">
              {{ store.filters().owner ?? ('admin.playlists.byOwner' | translate) }} <span aria-hidden="true">{{ ownersOpen() ? '▴' : '▾' }}</span>
            </button>
            @if (store.filters().owner !== null) {
              <button type="button" data-testid="owner-clear" (click)="store.setOwner(null)" [attr.aria-label]="'admin.playlists.ownerClear' | translate"
                class="min-h-11 min-w-11 rounded-(--radius-button) text-sm cursor-pointer" style="border:1px solid var(--border-neutral);color:var(--text-light)"><span aria-hidden="true">✕</span></button>
            }
          </div>
          @if (ownersOpen()) {
            <app-admin-owner-list [owners]="store.owners()" [selected]="store.filters().owner" (chosen)="chooseOwner($event)" />
          }
        }

        @if (showDeleted() && store.deleted().length > 0) {
          @if (store.eraseError(); as error) {
            <p class="px-4 pb-3 text-sm text-(--text-error)" role="alert" data-testid="deleted-error">{{ messageKey(error.code) | translate }}</p>
          }
          <app-admin-deleted-playlists [playlists]="store.deleted()" [erasing]="store.erasing()" (eraseAsked)="confirmErase($event)" />
        } @else if (store.error(); as error) {
          <div class="px-4 pb-4">
            <app-admin-load-error [messageKey]="messageKey(error.code)" [traceId]="error.traceId" (retry)="store.load()" />
          </div>
        } @else if (!store.isFulfilled()) {
          <p class="text-sm px-4 pb-4 text-(--text-muted)" role="status" data-testid="playlists-loading">{{ 'admin.playlists.loading' | translate }}</p>
        } @else if (store.playlists().length === 0) {
          <app-admin-empty-state messageKey="admin.playlists.empty" />
        } @else if (store.filtered().length === 0) {
          <app-admin-empty-state messageKey="admin.playlists.noMatch" actionKey="admin.common.clearFilters" (action)="store.clearFilters()" />
        } @else {
          <div class="hidden @4xl:grid @4xl:grid-cols-[minmax(0,2fr)_5.5rem_minmax(0,1fr)_minmax(0,11rem)_4rem_9rem] gap-3 px-4 py-2.5 text-xs"
            style="border-top:1px solid var(--border-medium);color:var(--text-muted)" aria-hidden="true">
            <span>{{ 'admin.playlists.colPlaylist' | translate }}</span>
            <span>{{ 'admin.playlists.colOrigin' | translate }}</span>
            <span>{{ 'admin.playlists.colOwner' | translate }}</span>
            <span>{{ 'admin.playlists.colCounts' | translate }}</span>
            <span class="text-right">{{ 'admin.playlists.colGames' | translate }}</span>
            <span>{{ 'admin.playlists.colChecked' | translate }}</span>
          </div>
          <ul class="flex flex-col">
            @for (playlist of store.filtered(); track playlist.id) {
              <li appPlaylistRow [playlist]="playlist" [open]="selected()?.id === playlist.id" (opened)="detail.open(playlist.id.toString())"></li>
            }
          </ul>
        }
      </div>
    </section>

    @if (selected(); as playlist) {
      <app-admin-detail [heading]="playlist.shownTitle" [mode]="wide() ? 'inline' : 'modal'" [contentKey]="playlist.id" (closed)="detail.close()">
        <app-playlist-detail [wide]="wide()" [list]="detail.inner()" (listChosen)="showList($event)" (replacementsRequested)="showReplacements($event)" [detail]="store.selectedDetail()?.detail ?? null" [errorKey]="detailErrorKey()" [traceId]="store.selectedDetail()?.error?.traceId ?? null" [refreshing]="store.selectedDetail()?.refreshing ?? false" [refreshErrorKey]="refreshErrorKey()" [refreshQueued]="store.selectedDetail()?.refreshQueued ?? false" (retry)="store.reloadDetail()" [history]="store.journal().runs" [historyErrorKey]="historyErrorKey()" [openRunId]="store.journal().openRunId" [runDetail]="store.journal().runDetail" [runErrorKey]="runErrorKey()" (historyRequested)="store.loadHistory()" (runChosen)="store.openRun($event)" (refresh)="store.refresh()" [masking]="store.selectedDetail()?.masking ?? false" [maskErrorKey]="maskErrorKey()" (maskRequested)="store.setTitleMasked($event)" (reloadRequested)="reloadAfterRefresh()" (pollRequested)="store.poll()" (exportRequested)="exportMuted($event)" />
      </app-admin-detail>
    }
    </div>
  `,
})
export class PlaylistsPage {
  protected readonly store = inject(AdminPlaylistsStore);
  protected readonly activity = inject(PlaylistActivityStore);
  protected readonly language = inject(LanguageService);
  protected readonly messageKey = errorMessageKey;
  private readonly download = inject(FileDownload);
  private readonly router = inject(Router);
  private readonly translate = inject(TranslateService);
  /** PC : la fiche en colonne à droite, la liste reste visible ; téléphone : la feuille plein écran. */
  protected readonly wide = inject(WIDE_SCREEN);
  /** La fiche d'une playlist : son identifiant dans l'adresse (`?playlist=…`), Retour la ferme ; sa liste ouverte aussi (`&liste=…`), Retour revient d'abord à la fiche sur téléphone. */
  protected readonly detail = injectNestedDetailParam('playlist', 'liste');
  protected readonly views: readonly AdminPlaylistView[] = ['all', 'problems', 'neverPlayed', 'stale'];
  protected readonly origins: readonly AdminPlaylistKind[] = ['deezer', 'spotify', 'hand'];
  protected chipBorder(active: boolean): string {
    return active ? '1px solid var(--text-hi)' : '1px solid var(--border-neutral)';
  }

  protected chipColor(active: boolean): string {
    return active ? 'var(--text-hi)' : 'var(--text-muted)';
  }

  protected readonly ownersOpen = signal(false);
  /** La puce « Supprimées » est choisie : la liste montre les playlists que leur créateur a supprimées. */
  protected readonly showDeleted = signal(false);
  private readonly modal = inject(ModalService);
  protected readonly selected = computed(() => {
    const value = this.detail.value();
    if (value === null) return null;
    return this.store.playlists().find(p => p.id === Number(value)) ?? null;
  });
  protected readonly detailErrorKey = computed(() => {
    const error = this.store.selectedDetail()?.error;
    return error ? errorMessageKey(error.code) : null;
  });

  protected readonly historyErrorKey = computed(() => {
    const error = this.store.journal().error;
    return error ? errorMessageKey(error.code) : null;
  });
  protected readonly runErrorKey = computed(() => {
    const error = this.store.journal().runError;
    return error ? errorMessageKey(error.code) : null;
  });
  protected readonly refreshErrorKey = computed(() => {
    const error = this.store.selectedDetail()?.refreshError;
    return error ? errorMessageKey(error.code) : null;
  });

  protected readonly maskErrorKey = computed(() => {
    const error = this.store.selectedDetail()?.maskError;
    return error ? errorMessageKey(error.code) : null;
  });

  constructor() {
    // La fiche se lit pour la playlist de l'adresse ; la feuille fermée (ou un lien périmé) la remet à zéro.
    effect(() => {
      const value = this.detail.value();
      const id = value === null || Number.isNaN(Number(value)) ? null : Number(value);
      untracked(() => void this.store.show(id));
    });
    // Une playlist de l'adresse que la liste ne connaît pas (purgée, lien périmé) : la feuille se referme.
    effect(() => {
      if (this.store.isFulfilled() && this.detail.value() !== null && this.selected() === null) untracked(() => this.detail.close());
    });

    void this.store.load();
    void this.activity.load();
  }

  /** « Supprimer définitivement » : la confirmation dit ce qui part, puis la playlist est effacée pour de bon. */
  protected async confirmErase(playlist: AdminDeletedPlaylist): Promise<void> {
    const confirmed = await this.modal.confirm({
      title: this.translate.instant('admin.playlists.deleted.confirm.title', { title: playlist.title ?? this.translate.instant('admin.playlists.deleted.untitled') }),
      body: this.translate.instant('admin.playlists.deleted.confirm.body'),
      confirmLabel: this.translate.instant('admin.playlists.deleted.erase.action'),
      cancelLabel: this.translate.instant('admin.playlists.deleted.confirm.cancel'),
      tone: 'danger',
    });
    if (confirmed) await this.store.eraseDeleted(playlist.playlistId);
    if (this.store.deleted().length === 0) this.showDeleted.set(false);
  }

  /** « Voir ses N remplacements » : la revue des remplacements, limitée à cette playlist. */
  protected showReplacements(playlistId: number): void {
    void this.router.navigate(['/admin/remplacements'], { queryParams: { playlist: playlistId } });
  }

  /** Quelques secondes après « Actualiser » : la fiche et la liste se relisent pour montrer ce que la vérification a trouvé. */
  protected reloadAfterRefresh(): void {
    void this.store.reloadDetail();
    // Le journal déjà lu se relit : la vérification vient peut-être d'y ajouter une ligne.
    if (this.store.journal().runs !== null) void this.store.loadHistory();
    void this.store.load();
  }

  /** Une liste de la fiche : un écran à part sur téléphone (l'adresse s'empile), un onglet sur PC ; `null` revient à la fiche. */
  protected showList(list: DetailSection | null): void {
    if (list === null) this.detail.closeInner();
    else this.detail.openInner(list, !this.wide());
  }

  /** Les exports CSV : tous les muets de la playlist ouverte, ou ses KO seuls, quelle que soit la recherche. */
  protected exportMuted(kind: MutedExport): void {
    const detail = this.store.selectedDetail()?.detail;
    const tracks = kind === 'ko' ? koTracks(detail?.silent ?? []) : detail?.silent;
    if (!detail || !tracks?.length) return;
    const label = (key: string): string => this.translate.instant(`admin.playlists.detail.muted.${key}`);
    const labels = { artist: label('csvArtist'), title: label('csvTitle'), status: label('csvStatus'), not_found: label('reason.not_found'), refused: label('reason.refused') };
    this.download.saveText(mutedFileName(detail.playlist.title, detail.playlist.id, new Date(), kind), mutedCsv(tracks, labels), 'text/csv;charset=utf-8');
  }

  /** Un déposant choisi dans « Par déposant » : la liste se filtre et le panneau se replie ; `null` relâche le filtre. */
  protected chooseOwner(owner: string | null): void {
    this.store.setOwner(owner);
    if (owner !== null) this.ownersOpen.set(false);
  }
}
