import { ChangeDetectionStrategy, Component, Injector, computed, effect, inject, signal, untracked } from '@angular/core';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { AudioPreviewPlayer } from '../../../core/audio-preview/audio-preview.player';
import { errorMessageKey } from '../../../core/errors/error-messages';
import { ModalService } from '../../../ui/modal/modal.service';
import { ChangeSubstitutionDialog } from './change-substitution/change-substitution.dialog';
import { CatalogueApi } from '../../data-access/catalogue.api';
import { AdminSubstitutionsStore } from '../../data-access/substitutions.store';
import { AdminSubstitution, SubstitutionView, playlistTally } from '../../domain/admin-substitution';
import { injectDetailParam } from '../detail/detail-param';
import { ButtonComponent } from '../../../ui/button/button.component';
import { CountChipComponent } from '../../ui/count-chip/count-chip.component';
import { AdminEmptyStateComponent } from '../../ui/load-state/admin-empty-state.component';
import { AdminLoadErrorComponent } from '../../ui/load-state/admin-load-error.component';
import { SubstitutionCardComponent, SubstitutionPlayState } from '../../ui/substitutions/substitution-card/substitution-card.component';

/** Largeur de la fenêtre « Changer », centrée sur l'écran. */
const DIALOG_MAX_WIDTH = '30rem';
/** Le code d'erreur d'une playlist qui n'existe plus (adresse périmée) : seule sortie, retirer le filtre. */
const PLAYLIST_NOT_FOUND = 'catalogue.substitution_playlist_not_found';

/**
 * `/admin/remplacements` : la revue des remplacements automatiques (un titre sans extrait remplacé par une version jouable). Les compteurs d'en-tête sont des
 * filtres (« À relire » par défaut, « Relus », « Refusés », « Choisis », « Versions proches »), une recherche par artiste ou titre, et « Échantillon de 20 » : les plus
 * risqués d'abord, complétés au hasard, pour contrôler sans tout relire. Une puce « Utilisé dans » de chaque ligne (ou le bouton de la fiche d'une playlist) limite la revue à une
 * playlist (`?playlist=<id>`, Retour du navigateur la retire) : un bandeau dit « N remplacés sur M », et la vue « Tous » montre toutes ses lignes, refusées comprises. Chaque ligne a son bouton ▶ (l'extrait du remplaçant, redemandé à Deezer à chaque écoute,
 * piège 14), « C'est bon » (la ligne est relue et verrouillée, piège 61) et « Refuser » (le titre redevient muet, après confirmation). La liste n'est lue qu'à l'ouverture.
 * Jamais d'audio, de pochette ni d'adresse d'extrait gardés (piège 47).
 */
@Component({
  selector: 'app-admin-substitutions-page',
  imports: [TranslatePipe, ButtonComponent, CountChipComponent, AdminEmptyStateComponent, AdminLoadErrorComponent, SubstitutionCardComponent],
  providers: [AdminSubstitutionsStore, AudioPreviewPlayer],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex w-full min-w-0 justify-center' },
  template: `
    <section class="flex w-full min-w-0 max-w-2xl flex-col gap-4 lg:max-w-4xl" data-testid="admin-substitutions-page">
      <div class="@container rounded-xl flex flex-col overflow-hidden" style="background:var(--bg-surface)">
        <div class="flex flex-wrap items-center justify-between gap-3 p-4">
          <h2 class="text-sm font-semibold" style="color:var(--text-muted)">{{ 'admin.substitutions.title' | translate }}</h2>
          @if (!playlistMissing()) {
            <label for="substitutions-filter-text" class="sr-only">{{ 'admin.substitutions.filterPlaceholder' | translate }}</label>
            <input id="substitutions-filter-text" type="search" [value]="store.filters().text" [disabled]="store.filters().sample" (input)="store.setText($any($event.target).value)"
              [placeholder]="'admin.substitutions.filterPlaceholder' | translate" class="app-input w-full sm:w-64 px-3 py-2 rounded-lg text-sm outline-none" />
          }
        </div>

        @if (store.playlist(); as playlist) {
          <div class="mx-4 mb-3 flex items-center justify-between gap-3 rounded-(--radius-button) px-3 py-2" style="border:1px solid var(--border-neutral)" data-testid="playlist-banner">
            <div class="min-w-0">
              <p class="text-xs" style="color:var(--text-muted)">{{ 'admin.substitutions.playlist.label' | translate }}</p>
              <p class="wrap-anywhere" style="color:var(--text-hi)" data-testid="playlist-banner-title">{{ playlist.title }}</p>
              <p class="text-xs tabular-nums" style="color:var(--text-muted)" data-testid="playlist-banner-tally">
                {{ (playlist.announced === null ? 'admin.substitutions.playlist.replaced.' : 'admin.substitutions.playlist.replacedOf.') + (tally().replaced === 1 ? 'one' : 'other') | translate: { count: tally().replaced, announced: playlist.announced } }}
                · {{ 'admin.substitutions.playlist.reviewed.' + (tally().reviewed === 1 ? 'one' : 'other') | translate: { count: tally().reviewed } }}
              </p>
            </div>
            <button type="button" data-testid="remove-playlist" (click)="removePlaylist()" [attr.aria-label]="'admin.substitutions.playlist.remove' | translate"
              class="min-h-11 min-w-11 lg:min-h-8 lg:min-w-8 shrink-0 inline-flex items-center justify-center rounded-(--radius-button) bg-transparent cursor-pointer hover:text-(--text-hi)" style="color:var(--text-muted)">
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" aria-hidden="true"><path d="M5 5l14 14M19 5L5 19" /></svg>
            </button>
          </div>
        }

        @if (!playlistMissing()) {
        <div class="flex flex-wrap items-center gap-2 px-4 pb-3" data-testid="substitutions-filters">
          @for (view of shownViews(); track view) {
            @if (view === 'all' || view === 'toReview' || countOf(view) > 0 || activeView() === view) {
              <button type="button" appCountChip data-testid="view-chip" [active]="activeView() === view" (click)="store.setView(view)">
                {{ 'admin.substitutions.view.' + view | translate }} <span class="tabular-nums">· {{ countOf(view) }}</span>
              </button>
            }
          }
          @if (!store.filters().sample && (store.counts().closeVersions > 0 || store.filters().closeOnly)) {
            <button type="button" appCountChip data-testid="close-chip" [active]="store.filters().closeOnly" (click)="store.setCloseOnly(!store.filters().closeOnly)">
              {{ 'admin.substitutions.closeOnly' | translate }} <span class="tabular-nums">· {{ store.counts().closeVersions }}</span>
            </button>
          }
          <button type="button" appButton variant="neutral" size="sm" class="min-h-11 lg:min-h-8" data-testid="sample-button" (click)="store.sample()">
            {{ 'admin.substitutions.sample' | translate }}
          </button>
        </div>
        @if (store.filters().sample) {
          <p class="px-4 pb-3 text-xs" style="color:var(--text-muted)" data-testid="sample-note">{{ 'admin.substitutions.sampleNote' | translate }}</p>
        }
        }

        @if (store.actionError(); as actionError) {
          <p class="px-4 pb-3 text-sm" role="alert" data-testid="substitutions-action-error" style="color:var(--color-fail)">
            {{ messageKey(actionError.code) | translate }}
            @if (actionError.traceId) { <span class="text-xs" style="color:var(--text-muted)"> · {{ actionError.traceId }}</span> }
          </p>
        }

        @if (store.error(); as error) {
          <div class="px-4 pb-4">
            @if (error.code === playlistNotFound) {
              <p class="text-sm pb-3" role="alert" data-testid="playlist-not-found" style="color:var(--color-fail)">{{ messageKey(error.code) | translate }}</p>
              <button type="button" appButton variant="secondary" size="sm" class="min-h-11 lg:min-h-8" data-testid="remove-playlist-filter" (click)="removePlaylist()">{{ 'admin.substitutions.playlist.remove' | translate }}</button>
            } @else {
              <app-admin-load-error [messageKey]="messageKey(error.code)" [traceId]="error.traceId" (retry)="store.load()" />
              @if (store.filters().playlist !== null) {
                <button type="button" appButton variant="neutral" size="sm" class="mt-3 min-h-11 lg:min-h-8" data-testid="remove-playlist-filter-retry" (click)="removePlaylist()">{{ 'admin.substitutions.playlist.remove' | translate }}</button>
              }
            }
          </div>
        } @else if (!store.isFulfilled() && store.items().length === 0) {
          <p class="text-sm px-4 pb-4" role="status" style="color:var(--text-muted)" data-testid="substitutions-loading">{{ 'admin.substitutions.loading' | translate }}</p>
        } @else if (store.items().length === 0) {
          @if (store.hasFilters()) {
            <app-admin-empty-state messageKey="admin.substitutions.noMatch" actionKey="admin.common.clearFilters" (action)="store.clearFilters()" />
          } @else {
            <app-admin-empty-state [messageKey]="store.filters().playlist === null ? 'admin.substitutions.empty' : 'admin.substitutions.playlist.empty'" />
          }
        } @else {
          <ul class="flex flex-col" data-testid="substitutions-list" [attr.aria-busy]="!store.isFulfilled()">
            @for (item of store.items(); track item.id) {
              <li appSubstitutionCard [substitution]="item" [playState]="playStateOf(item)" [busy]="store.actingId() !== null"
                (listen)="listen($event)" (playlistRequested)="openPlaylist($event)" (changeRequested)="change($event)" (confirm)="store.confirm($event.id)" (reject)="reject($event)" (restore)="store.restore($event.id)"></li>
            }
          </ul>
          @if (store.pageCount() > 1) {
            <nav class="flex items-center justify-between gap-3 p-4" style="border-top:1px solid var(--border-subtle)" [attr.aria-label]="'admin.substitutions.pages' | translate">
              <button type="button" appButton variant="neutral" size="sm" class="min-h-11 lg:min-h-8" data-testid="previous-page" [disabled]="store.page() <= 1" (click)="store.setPage(store.page() - 1)">
                {{ 'admin.substitutions.previous' | translate }}
              </button>
              <span class="text-sm tabular-nums" style="color:var(--text-muted)" data-testid="page-indicator">{{ store.page() }} / {{ store.pageCount() }}</span>
              <button type="button" appButton variant="neutral" size="sm" class="min-h-11 lg:min-h-8" data-testid="next-page" [disabled]="store.page() >= store.pageCount()" (click)="store.setPage(store.page() + 1)">
                {{ 'admin.substitutions.next' | translate }}
              </button>
            </nav>
          }
        }
      </div>
    </section>
  `,
})
export class SubstitutionsPage {
  protected readonly store = inject(AdminSubstitutionsStore);
  protected readonly messageKey = errorMessageKey;
  private readonly player = inject(AudioPreviewPlayer);
  private readonly catalogue = inject(CatalogueApi);
  private readonly modal = inject(ModalService);
  private readonly translate = inject(TranslateService);
  private readonly injector = inject(Injector);

  protected readonly playlistNotFound = PLAYLIST_NOT_FOUND;
  /** Une playlist de l'adresse qui n'existe plus : ni recherche, ni filtres, ni échantillon (ils relanceraient la même erreur), seulement la sortie. */
  protected readonly playlistMissing = computed(() => this.store.error()?.code === PLAYLIST_NOT_FOUND);
  /** La playlist de l'adresse (`?playlist=`), tenue par l'adresse pour que Retour du navigateur la retire. */
  private readonly playlistParam = injectDetailParam('playlist');
  /** Les vues proposées : « Tous » (toutes les lignes, refusées comprises) n'a de sens que pour une playlist. */
  protected readonly shownViews = computed<readonly SubstitutionView[]>(() =>
    this.store.filters().playlist === null ? ['toReview', 'reviewed', 'rejected', 'chosen'] : ['all', 'toReview', 'reviewed', 'rejected', 'chosen']);
  /** Les remplacements de la playlist ouverte (actifs : à relire, relus ou choisis) et ce qui en est relu, pour son bandeau. */
  protected readonly tally = computed(() => playlistTally(this.store.counts()));
  /** La vue allumée : aucune pendant l'échantillon, qui n'est pas une vue. */
  protected readonly activeView = computed(() => (this.store.filters().sample ? null : this.store.filters().view));
  /** La ligne dont l'extrait n'a pas pu être lu au dernier essai. */
  private readonly failedId = signal<number | null>(null);
  private readonly activeId = computed(() => {
    const key = this.player.key();
    return key === null ? null : Number(key);
  });

  constructor() {
    // L'adresse décide de la playlist : à l'ouverture, puis à chaque changement (puce, croix, Retour du navigateur). La liste est lue une fois par changement.
    let opened = false;
    effect(() => {
      const playlist = parsePlaylist(this.playlistParam.value());
      untracked(() => {
        if (opened && playlist === this.store.filters().playlist) return;
        opened = true;
        void this.store.openPlaylist(playlist);
      });
    });
    // La ligne dont l'extrait joue quitte la liste (décidée, autre filtre ou autre page) : le son s'arrête, comme dans Morceaux.
    effect(() => {
      const id = this.activeId();
      if (id !== null && !this.store.items().some(i => i.id === id)) untracked(() => this.player.stop());
    });
  }

  protected countOf(view: SubstitutionView): number {
    const counts = this.store.counts();
    switch (view) {
      case 'toReview': return counts.toReview;
      case 'reviewed': return counts.reviewed;
      case 'rejected': return counts.rejected;
      case 'chosen': return counts.chosen;
      case 'all': return counts.toReview + counts.reviewed + counts.rejected + counts.chosen;
    }
  }

  /** Une puce « Utilisé dans » : la revue se limite à cette playlist. */
  protected openPlaylist(id: number): void {
    this.player.stop();
    this.playlistParam.open(String(id));
  }

  /** La croix du bandeau (ou « Retirer le filtre » d'une playlist introuvable) : toutes les playlists. */
  protected removePlaylist(): void {
    this.playlistParam.close();
  }

  protected playStateOf(item: AdminSubstitution): SubstitutionPlayState {
    if (this.failedId() === item.id) return 'failed';
    if (this.activeId() !== item.id) return 'idle';
    if (this.player.url() === null) return 'loading';
    return this.player.playing() ? 'playing' : 'idle';
  }

  /**
   * Écoute le remplaçant dans la ligne, sans fenêtre : l'adresse est redemandée à chaque écoute (elle expire, piège 14), un second clic met en pause, une autre ligne
   * coupe la première. Seul le résultat de **même identifiant Deezer** est joué ; sans extrait chez Deezer, le bouton le dit.
   */
  protected async listen(item: AdminSubstitution): Promise<void> {
    const key = String(item.id);
    this.failedId.set(null);
    await this.player.listen(key, () => this.catalogue.findPreviewUrl({ artist: item.replacementArtist, title: item.replacementTitle, deezerTrackId: item.replacementDeezerTrackId }));
    if (this.player.key() === key && this.player.url() === null) {
      this.player.stop();
      this.failedId.set(item.id);
    }
  }

  /** « Changer » : la fenêtre centrée où l'admin choisit lui-même le remplaçant (le lecteur et le store de la page lui sont fournis par l'injecteur). */
  protected change(item: AdminSubstitution): void {
    this.player.stop();
    this.modal.open(ChangeSubstitutionDialog, { data: item, maxWidth: DIALOG_MAX_WIDTH, injector: this.injector });
  }

  /** Refuse après confirmation : le titre redevient muet pour les prochains tirages, et le couple n'est plus jamais reproposé. */
  protected async reject(item: AdminSubstitution): Promise<void> {
    const confirmed = await this.modal.confirm({
      title: this.translate.instant('admin.substitutions.rejectTitle'),
      body: this.translate.instant('admin.substitutions.rejectBody', { artist: item.originalArtist, title: item.originalTitle }),
      confirmLabel: this.translate.instant('admin.substitutions.reject'),
      cancelLabel: this.translate.instant('admin.substitutions.cancel'),
      tone: 'danger',
    });
    if (confirmed) await this.store.reject(item.id);
  }
}

/** L'identifiant de playlist de l'adresse ; une valeur qui n'en est pas un (adresse bricolée) revient à toutes les playlists. */
function parsePlaylist(value: string | null): number | null {
  // Au plus neuf chiffres : au-delà d'un entier 32 bits le serveur refuse la valeur (400), et la page n'aurait plus que « Réessayer ».
  return value !== null && /^[1-9]\d{0,8}$/.test(value) ? Number(value) : null;
}
