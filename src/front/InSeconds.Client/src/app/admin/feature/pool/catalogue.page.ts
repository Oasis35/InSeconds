import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, Injector, computed, effect, inject, signal, untracked } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { WIDE_SCREEN } from '../../../core/layout/wide-screen';
import { AudioPreviewPlayer } from '../../../core/audio-preview/audio-preview.player';
import { PreviewTrackData, PreviewTrackDialog } from '../../../core/audio-preview/preview-track.dialog';
import { errorMessageKey } from '../../../core/errors/error-messages';
import { AdminDetailComponent } from '../../ui/detail/admin-detail.component';
import { TrackDetailComponent } from '../../ui/pool/track-detail/track-detail.component';
import { injectDetailParam } from '../detail/detail-param';
import { AdminLoadErrorComponent } from '../../ui/load-state/admin-load-error.component';
import { firstValueFrom } from 'rxjs';
import { ModalService } from '../../../ui/modal/modal.service';
import { CatalogueApi } from '../../data-access/catalogue.api';
import { DeezerSearchStore } from '../../data-access/deezer-search.store';
import { ForcedTracksStore } from '../../data-access/forced-tracks.store';
import { PoolStore } from '../../data-access/pool.store';
import { forceBlockOf } from '../../domain/forced-tracks';
import { DeezerResult, PoolTrack } from '../../domain/pool-track';
import { MODE_VIEWS, POOL_VIEW } from '../../domain/pool-views';
import { PoolForcedTracksComponent } from '../../ui/pool/pool-forced-tracks/pool-forced-tracks.component';
import { PoolCooldownComponent } from '../../ui/pool/pool-cooldown/pool-cooldown.component';
import { PoolActionsMenuComponent } from '../../ui/pool/pool-actions-menu/pool-actions-menu.component';
import { PoolSummaryComponent } from '../../ui/pool/pool-summary/pool-summary.component';
import { PoolFilterBarComponent } from '../../ui/pool/pool-filter-bar/pool-filter-bar.component';
import { PoolTableComponent } from '../../ui/pool/pool-table/pool-table.component';
import { PoolToolbarComponent } from '../../ui/pool/pool-toolbar/pool-toolbar.component';
import { PoolViewSelectorComponent } from '../../ui/pool/pool-view-selector/pool-view-selector.component';
import { SearchPanelComponent } from '../../ui/pool/search-panel/search-panel.component';
import { DeleteTrackDialog } from './delete-track/delete-track.dialog';
import { ResultAction, ResultActionsSheet } from './result-actions/result-actions.sheet';
import { EditTrackDialog } from './edit-track/edit-track.dialog';
import { ReplaceTrackDialog } from './replace-track/replace-track.dialog';

const TOGGLE_ERROR_VISIBLE_MS = 4000;
const DIALOG_MAX_WIDTH = '26rem';

/**
 * `/admin/catalogue` (onglet « Morceaux ») : le pool de morceaux, commun à tous les modes. En tête, le cooldown de réutilisation, replié
 * en une ligne (on le déplie pour le régler). Puis un sélecteur donne le pool général (tableau
 * filtrable, triable et paginé, panneau de recherche Deezer pour ajouter, fenêtres d'écoute, de renommage et de
 * suppression) ou la vue d'un mode, en lecture seule (écouter, retrouver le morceau dans le pool). La vue (`?view=daily`,
 * absente pour le pool général) et la page de la grille (`?page=3`, à partir de 1) vivent dans l'adresse : un
 * rechargement ou un lien partagé rouvre la même vue et la même page.
 */
@Component({
  selector: 'app-catalogue-page',
  imports: [
    TranslatePipe, AdminLoadErrorComponent, PoolToolbarComponent, PoolFilterBarComponent, PoolTableComponent,
    SearchPanelComponent, PoolViewSelectorComponent, PoolCooldownComponent, PoolSummaryComponent, PoolActionsMenuComponent, PoolForcedTracksComponent, AdminDetailComponent, TrackDetailComponent, NgTemplateOutlet,
  ],
  providers: [PoolStore, ForcedTracksStore, DeezerSearchStore, AudioPreviewPlayer],
  changeDetection: ChangeDetectionStrategy.OnPush,
  // Pleine largeur : centrée par la coquille (`items-center`), la page prendrait sinon la largeur du
  // tableau et déborderait de l'écran du téléphone au lieu de faire défiler le tableau seul.
  host: { class: 'flex w-full min-w-0 justify-center' },
  template: `
    <div class="flex flex-col gap-4 w-full max-w-2xl lg:max-w-none" [style.padding-right]="wide() && selected() ? '27rem' : null">
      <app-pool-cooldown [cooldown]="pool.cooldown()" [status]="pool.cooldownSave()" [errorKey]="pool.cooldownErrorKey()" (savePercent)="pool.saveCooldown($event)" />

      <app-pool-view-selector [view]="pool.view()" (viewChange)="setView($event)" />

      @if (isPool()) {
        <app-pool-forced-tracks [forced]="forced.forced()" [tracks]="pool.tracks()" [saving]="forced.saving()"
          (remove)="forced.remove($event)" (clear)="forced.clear()" />
        @if (forced.error(); as forcedError) {
          <p class="text-xs" role="alert" style="color:var(--color-fail)" data-testid="forced-error">{{ errorMessageKey(forcedError.code) | translate }}</p>
        }
      }

      @if (isPool() && pool.tracks().length > 0) {
        <app-pool-summary [headcounts]="pool.headcounts()" />
      }

      <app-pool-toolbar
        [view]="pool.view()"
        [totalCount]="pool.tracks().length"
        [availableCount]="pool.availableCount()"
        [usedCount]="pool.usedCount()"
        [disabledCount]="pool.disabledCount()"
        [missingPreviewCount]="pool.missingPreviewCount()"
        [cooldownDays]="pool.cooldownDays()"
        [cooldownTone]="pool.cooldownTone()"
        [statusFilter]="pool.filters().status"
        [previewFilter]="pool.filters().preview"
        (statusChange)="pool.setStatus($event)"
        (previewChange)="pool.setPreview($event)"
        (showAll)="showAllTracks()"
        [addPanelOpen]="search.open()"
        [hardestFirst]="pool.sort()?.column === 'found' && pool.sort()?.direction === 'asc'"
        (sortHardest)="pool.sortByHardest()"
        (toggleAdd)="togglePanel()">
        <app-pool-actions-menu [count]="pool.selectedIds().length" [hasUsedTrack]="pool.selectionHasUsedTrack()"
          [rechecking]="pool.recheckingIds().length > 0" (deselectAll)="pool.clearSelection()" (delete)="deleteSelection()"
          [forceAvailable]="forced.forced() !== null" [forceBlock]="forceBlock()" [forcing]="forced.saving()" (force)="forceSelection()"
          (recheck)="pool.recheckPreviews(pool.selectedIds())" />
      </app-pool-toolbar>

      @if (isPool() && search.open()) {
        <app-search-panel
          [query]="search.query()"
          [results]="search.results()"
          [searching]="search.searching()"
          [errorKey]="searchErrorKey()"
          [linked]="search.linked()"
          [existing]="pool.existingDeezerIds()"
          [addStatuses]="search.addStatuses()"
          [addErrorKeys]="addErrorKeys()"
          (queryChange)="onSearchQuery($event)"
          (toggleLink)="toggleLink()"
          (preview)="previewResult($event)"
          (add)="chooseResultAction($event)" />
      }

      <app-pool-filter-bar
        [filters]="pool.filters()"
        [view]="pool.view()"
        [genres]="pool.genres()"
        (textChange)="onFilterText($event)"
        (previewChange)="pool.setPreview($event)"
        (playedByChange)="pool.setPlayedBy($event)"
        (genreChange)="pool.setGenre($event)"
        (statusChange)="pool.setStatus($event)"
        (lastUsedFromChange)="pool.setLastUsedFrom($event)"
        (lastUsedToChange)="pool.setLastUsedTo($event)"
        (resetFilters)="pool.resetFilters()" />

      @if (!selected()) {
        <ng-container *ngTemplateOutlet="feedback" />
      }

      @if (pool.error(); as error) {
        <app-admin-load-error [messageKey]="errorMessageKey(error.code)" [traceId]="error.traceId" (retry)="pool.load()" />
      }

      <!-- Un chargement en échec n'est pas un pool vide : l'erreur est affichée au-dessus, sans « aucun morceau ». -->
      @if (!pool.error() || pool.tracks().length > 0) {
      <app-pool-table
        [tracks]="pool.pageTracks()"
        [view]="pool.view()"
        [selectedIds]="pool.selectedIds()"
        [wide]="wide()"
        [openId]="selected()?.id ?? null"
        [sort]="pool.sort()"
        [page]="pool.page()"
        [pages]="pool.pages()"
        [filteredCount]="pool.filtered().length"
        [totalCount]="pool.tracks().length"
        [loading]="pool.isPending() && pool.tracks().length === 0"
        (sortBy)="pool.sortBy($event)"
        (toggleSelection)="pool.toggleSelection($event)"
        (togglePage)="pool.togglePageSelection()"
        [activeId]="activeId()" [playing]="player.playing()" [loadingId]="loadingId()" [failedId]="failedId()"
        (open)="detail.open($event.id.toString())"
        (listen)="listenInRow($event)" (edit)="edit($event)" (delete)="deleteTracks([$event])"
        [togglingIds]="pool.togglingIds()" [recheckingIds]="pool.recheckingIds()" [forceAvailable]="forced.forced() !== null"
        [forceBlocks]="forceBlocks()" [forcing]="forced.saving()"
        (toggleDisabled)="pool.toggleDisabled($event)" (recheck)="pool.recheckPreviews([$event.id])" (force)="forceTrack($event)" (replace)="replace($event)"
        (previousPage)="pool.previousPage()"
        (nextPage)="pool.nextPage()" />
      }
    </div>

    @if (selected(); as track) {
      <app-admin-detail [heading]="track.artist" [modal]="!wide()" (closed)="detail.close()">
        <ng-container *ngTemplateOutlet="feedback" />
        <app-track-detail [track]="track" [view]="pool.view()"
          [rechecking]="pool.recheckingIds().includes(track.id)" [toggling]="pool.togglingIds().includes(track.id)"
          (listen)="listen($event)" (edit)="edit($event)" (replace)="replace($event)" (delete)="deleteTracks([$event])"
          (recheck)="pool.recheckPreviews([$event.id])" (toggleDisabled)="pool.toggleDisabled($event)" (openInPool)="openInPool($event)" />
      </app-admin-detail>
    }

    <ng-template #feedback>
      @if (pool.toggleError(); as kind) {
        <p class="text-xs" role="alert" style="color:var(--color-fail)">
          {{ (kind === 'inToday' ? 'admin.pool.disableInTodayError' : 'admin.pool.disableError') | translate }}
        </p>
      }

      @if (pool.recheckFailed()) {
        <p class="text-xs" role="alert" style="color:var(--color-fail)" data-testid="recheck-failed">{{ 'admin.pool.recheckError' | translate }}</p>
      }
      @if (pool.recheckSummary(); as summary) {
        <p class="text-xs" role="status" style="color:var(--text-light)" data-testid="recheck-summary">
          {{ 'admin.pool.recheckSummary' | translate: summary }}
        </p>
      }
    </ng-template>
  `,
})
export class CataloguePage {
  protected readonly pool = inject(PoolStore);
  protected readonly forced = inject(ForcedTracksStore);
  protected readonly search = inject(DeezerSearchStore);
  private readonly player = inject(AudioPreviewPlayer);
  private readonly catalogue = inject(CatalogueApi);
  protected readonly errorMessageKey = errorMessageKey;
  protected readonly isPool = computed(() => this.pool.view() === POOL_VIEW);
  private readonly modal = inject(ModalService);
  private readonly injector = inject(Injector);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  /** La feuille de détail d'un morceau : son identifiant dans l'adresse (`?morceau=12`), Retour la ferme. */
  protected readonly detail = injectDetailParam('morceau');
  protected readonly wide = inject(WIDE_SCREEN);
  /** La ligne dont l'extrait est chargé dans le lecteur de la page : la clé du lecteur est l'identifiant du morceau (la fenêtre d'écoute n'en pose pas). */
  protected readonly activeId = computed(() => {
    const key = this.player.key();
    return key === null ? null : Number(key);
  });
  /** Son adresse d'extrait est en cours de demande : rien n'est encore chargé dans le lecteur. */
  protected readonly loadingId = computed(() => (this.player.url() === null ? this.activeId() : null));
  /** Le morceau dont l'extrait n'a pas pu être lu au dernier essai. */
  protected readonly failedId = signal<number | null>(null);
  protected readonly selected = computed(() => {
    const value = this.detail.value();
    // Le pool général sur PC n'a pas de feuille de détail (ses actions sont sur la ligne) : une adresse `?morceau=` s'y referme.
    if (value === null || (this.wide() && this.isPool())) return null;
    return this.pool.tracks().find(t => t.id === Number(value)) ?? null;
  });

  /** Pourquoi la sélection ne peut pas être imposée pour demain (règle de l'API) ; `null` : elle le peut. */
  protected readonly forceBlock = computed(() => forceBlockOf(this.pool.selectedTracks(), this.forced.forced(), new Date(this.pool.readAt())));

  /** Pourquoi chaque morceau de la page ne peut pas être imposé seul pour demain (menu « ⋯ » de sa ligne) ; `null` : il le peut. */
  protected readonly forceBlocks = computed(() => {
    const now = new Date(this.pool.readAt());
    const forced = this.forced.forced();
    return Object.fromEntries(this.pool.pageTracks().map(t => [t.id, forceBlockOf([t], forced, now)]));
  });

  protected readonly searchErrorKey = computed(() => {
    const error = this.search.searchError();
    return error ? errorMessageKey(error.code) : null;
  });
  protected readonly addErrorKeys = computed(() => Object.fromEntries(
    Object.entries(this.search.addErrors()).map(([id, error]) => [id, errorMessageKey(error.code)]),
  ));

  constructor() {
    // La vue (`?view=`) puis la page de la grille (`?page=3`, numérotée à partir de 1) vivent dans l'adresse : un
    // rechargement ou un lien partagé rouvre la même vue et la même page. La vue d'abord : en changer remet la page à zéro.
    const view = this.route.snapshot.queryParamMap.get('view');
    if (MODE_VIEWS.some(mode => mode.id === view)) this.pool.setView(view as string);
    void this.forced.load();
    const page = Number(this.route.snapshot.queryParamMap.get('page'));
    if (Number.isInteger(page) && page >= 1) this.pool.goToPage(page - 1);
    // Le lien « Actifs sans extrait » de la page Système (`?extrait=absent`) ouvre le pool filtré sur le même nombre que la santé du catalogue
    // (actifs seulement) ; le paramètre est retiré ensuite.
    if (this.route.snapshot.queryParamMap.get('extrait') === 'absent') this.pool.setPreview('missingActive');

    // Vue et page → adresse, seulement une fois le pool chargé (avant, la grille n'a qu'une page et celle de
    // l'adresse serait effacée). `replaceUrl` : « précédent » ne revient pas page par page, ni vue par vue.
    effect(() => {
      if (!this.pool.isFulfilled()) return;
      const current = this.pool.page() + 1;
      const view = this.pool.view();
      untracked(() => void this.router.navigate([], {
        relativeTo: this.route,
        queryParams: { page: current > 1 ? current : null, view: view === POOL_VIEW ? null : view, extrait: null },
        queryParamsHandling: 'merge',
        replaceUrl: true,
      }));
    });

    // L'erreur d'une désactivation s'efface seule.
    effect(onCleanup => {
      if (!this.pool.toggleError()) return;
      const timer = setTimeout(() => this.pool.dismissToggleError(), TOGGLE_ERROR_VISIBLE_MS);
      onCleanup(() => clearTimeout(timer));
    });

    // Un morceau de l'adresse que le pool ne connaît pas (supprimé, lien périmé) : la feuille se referme.
    effect(() => {
      if (this.pool.isFulfilled() && this.detail.value() !== null && this.selected() === null) untracked(() => this.detail.close());
    });

    // L'échec d'un morceau s'efface dès qu'un autre extrait est chargé (autre ligne ou fenêtre d'écoute de la feuille).
    effect(() => {
      const id = this.activeId();
      if (id !== null) untracked(() => { if (this.failedId() !== id) this.failedId.set(null); });
    });

    // Un seul lecteur : la ligne en lecture qui quitte le pool (supprimée) coupe le son.
    effect(() => {
      const id = this.activeId();
      if (id !== null && !this.pool.tracks().some(t => t.id === id)) untracked(() => this.player.stop());
    });

    void this.pool.load();
  }

  protected showAllTracks(): void {
    this.pool.setStatus('all');
    this.pool.setPreview('all');
  }

  /** Un morceau d'une vue de mode s'ouvre dans le pool : la feuille se ferme, le pool est filtré sur lui. */
  protected openInPool(track: PoolTrack): void {
    this.detail.close();
    this.pool.openInPool(track);
  }

  // --- panneau de recherche : liaison avec le filtre du tableau ---

  /** Change de vue ; le panneau d'ajout (propre au pool général) se ferme et son lecteur s'arrête. */
  protected setView(view: string): void {
    if (view !== POOL_VIEW && this.search.open()) this.togglePanel();
    this.pool.setView(view);
  }

  protected togglePanel(): void {
    this.search.toggleOpen();
    if (!this.search.open()) this.player.stop();
    // Rouvert en étant lié : la recherche reprend le texte du filtre (elle a été vidée à la fermeture).
    else if (this.search.linked()) this.search.setQuery(this.pool.filters().text);
  }

  /**
   * Liées, taper dans l'un des deux champs met à jour l'autre ; indépendantes, rien ne se propage.
   * Panneau fermé, rien n'est recherché chez Deezer (il reprendra le filtre à sa réouverture).
   */
  protected onFilterText(text: string): void {
    this.pool.setText(text);
    if (this.search.linked() && this.search.open()) this.search.setQuery(text);
  }

  protected onSearchQuery(query: string): void {
    this.search.setQuery(query);
    if (this.search.linked()) this.pool.setText(query);
  }

  protected toggleLink(): void {
    this.search.toggleLinked();
    if (this.search.linked()) this.search.setQuery(this.pool.filters().text);
  }

  // --- fenêtres ---

  /** Un résultat Deezer s'écoute dans la même fenêtre qu'un morceau du pool, avec l'extrait déjà reçu. */
  protected previewResult(result: DeezerResult): void {
    this.modal.open(PreviewTrackDialog, { data: result, maxWidth: DIALOG_MAX_WIDTH, injector: this.injector });
  }

  /** Le « + » d'un résultat Deezer ouvre un panneau bas : ajouter au pool, ou envoyer au vote des contributeurs. Fermé sans choix, rien ne part. */
  protected async chooseResultAction(result: DeezerResult): Promise<void> {
    const ref = this.modal.openSheet<ResultAction, DeezerResult, ResultActionsSheet>(ResultActionsSheet, { data: result, injector: this.injector });
    const action = await firstValueFrom(ref.closed);
    if (action === 'pool') await this.search.add(result.deezerTrackId);
    else if (action === 'vote') await this.search.sendToVote(result.deezerTrackId);
  }

  protected listen(track: PoolTrack): void {
    const data: PreviewTrackData = { artist: track.artist, title: track.title, loadPreviewUrl: () => this.catalogue.findPreviewUrl(track) };
    this.modal.open(PreviewTrackDialog, { data, maxWidth: DIALOG_MAX_WIDTH, injector: this.injector });
  }

  /**
   * Écoute dans la ligne, sans fenêtre : l'adresse est redemandée à chaque écoute (elle expire, piège 14), un second clic met en pause, une autre
   * ligne coupe la première. Sans adresse (plus d'extrait chez Deezer), le bouton de la ligne le dit.
   */
  protected async listenInRow(track: PoolTrack): Promise<void> {
    const key = String(track.id);
    this.failedId.set(null);
    await this.player.listen(key, () => this.catalogue.findPreviewUrl(track));
    if (this.player.key() === key && this.player.url() === null) {
      this.player.stop();
      this.failedId.set(track.id);
    }
  }

  protected edit(track: PoolTrack): void {
    this.modal.open(EditTrackDialog, { data: track, maxWidth: DIALOG_MAX_WIDTH, injector: this.injector });
  }

  protected replace(track: PoolTrack): void {
    this.modal.open(ReplaceTrackDialog, { data: track, maxWidth: DIALOG_MAX_WIDTH, injector: this.injector });
  }

  protected deleteTracks(tracks: readonly PoolTrack[]): void {
    this.modal.open(DeleteTrackDialog, { data: tracks, maxWidth: DIALOG_MAX_WIDTH, injector: this.injector });
  }

  /** Impose les morceaux cochés au défi de demain (en plus de ceux déjà imposés) ; réussi, la sélection se vide. */
  protected async forceSelection(): Promise<void> {
    // Garde-fou : le bouton est désactivé quand la règle de l'API refuserait.
    if (this.forceBlock() !== null || this.pool.selectedIds().length === 0) return;
    if (await this.forced.add(this.pool.selectedIds())) this.pool.clearSelection();
  }

  /** Impose ce seul morceau au défi de demain (menu « ⋯ » de sa ligne), en plus de ceux déjà imposés ; la sélection n'est pas touchée. */
  protected async forceTrack(track: PoolTrack): Promise<void> {
    // Garde-fou : l'entrée du menu est grisée quand la règle de l'API refuserait.
    if (this.forced.forced() === null || this.forceBlocks()[track.id] !== null) return;
    await this.forced.add([track.id]);
  }

  protected deleteSelection(): void {
    // Garde-fou : le bouton est désactivé si la sélection contient un morceau utilisé.
    if (this.pool.selectionHasUsedTrack()) return;
    const tracks = this.pool.selectedTracks();
    if (tracks.length > 0) this.deleteTracks(tracks);
  }
}
