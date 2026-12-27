import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, untracked } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { map } from 'rxjs';
import { FileDownload } from '../../../core/download/file-download';
import { AppError } from '../../../core/errors/app-error';
import { errorMessageKey } from '../../../core/errors/error-messages';
import { LanguageService } from '../../../core/i18n/language.service';
import { WIDE_SCREEN } from '../../../core/layout/wide-screen';
import { AdminPlaylistsStore } from '../../data-access/playlists.store';
import { playlistListOf } from '../../domain/admin-playlist';
import { MutedExport, koTracks, mutedCsv, mutedFileName } from '../../domain/muted-tracks';
import { AdminDetailComponent } from '../../ui/detail/admin-detail.component';
import { AdminLoadErrorComponent } from '../../ui/load-state/admin-load-error.component';
import { PlaylistDetailComponent } from '../../ui/playlists/playlist-detail/playlist-detail.component';
import { PlaylistListComponent } from '../../ui/playlists/playlist-list/playlist-list.component';
import { injectDetailParam } from '../detail/detail-param';

/**
 * `/admin/playlists/<id>` : une playlist déposée, une carte de chiffres par sujet (morceaux, parties, vérifications), « Actualiser » et « Masquer le titre ». « Détail » ouvre
 * les lignes derrière les chiffres dans la feuille (`?detail=silent`, `tracks`, `pool` ou `history` : plein écran sur téléphone, panneau à droite sur PC, Retour la ferme). La
 * fiche se lit seule, sans la liste ; le store est celui de la liste : y revenir retrouve ses filtres.
 */
@Component({
  selector: 'app-admin-playlist-page',
  imports: [RouterLink, TranslatePipe, AdminDetailComponent, AdminLoadErrorComponent, PlaylistDetailComponent, PlaylistListComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex w-full min-w-0 justify-center' },
  template: `
    <section class="flex w-full min-w-0 max-w-2xl flex-col gap-4 lg:max-w-none" [style.padding-right]="wide() && heading() ? '27rem' : null" data-testid="admin-playlist-page">
      <a routerLink="/admin/playlists" class="-mb-3 inline-flex min-h-11 items-center self-start text-sm text-(--color-accent-2) hover:underline" data-testid="back-to-playlists">‹ {{ 'admin.nav.playlists' | translate }}</a>
      @if (opened()?.error; as error) {
        @if (error.status === 404) {
          <p class="text-sm text-(--text-muted)" role="status" data-testid="playlist-unknown">{{ 'admin.playlists.unknown' | translate }}</p>
        } @else {
          <app-admin-load-error [messageKey]="messageKey(error.code)" [traceId]="error.traceId" (retry)="store.reloadDetail()" />
        }
      }
      @if (detail(); as d) {
        <app-playlist-detail [detail]="d" [lang]="language.current()" [list]="list()" [refreshing]="opened()?.refreshing ?? false" [refreshQueued]="opened()?.refreshQueued ?? false"
          [refreshErrorKey]="keyOf(opened()?.refreshError)" [masking]="opened()?.masking ?? false" [maskErrorKey]="keyOf(opened()?.maskError)"
          (refresh)="store.refresh()" (maskRequested)="store.setTitleMasked($event)" (listChosen)="sheet.open($event)" (replacementsRequested)="showReplacements($event)"
          (reloadRequested)="reloadAfterRefresh()" (pollRequested)="store.poll()" />
      } @else if (!opened()?.error) {
        <p class="text-sm text-(--text-muted)" role="status" data-testid="detail-loading">{{ 'admin.playlists.detailLoading' | translate }}</p>
      }
    </section>

    @if (heading(); as title) {
      @if (detail(); as d) {
        <app-admin-detail [heading]="title" [mode]="wide() ? 'panel' : 'modal'" (closed)="sheet.close()">
          <app-playlist-list [detail]="d" [list]="list()!" [wide]="wide()" [history]="store.journal().runs" [historyErrorKey]="keyOf(store.journal().error)" [openRunId]="store.journal().openRunId"
            [runDetail]="store.journal().runDetail" [runErrorKey]="keyOf(store.journal().runError)"
            (historyRequested)="store.loadHistory()" (runChosen)="store.openRun($event)" (exportRequested)="exportMuted($event)" />
        </app-admin-detail>
      }
    }
  `,
})
export class PlaylistPage {
  protected readonly store = inject(AdminPlaylistsStore);
  protected readonly language = inject(LanguageService);
  protected readonly wide = inject(WIDE_SCREEN);
  protected readonly messageKey = errorMessageKey;
  private readonly download = inject(FileDownload);
  private readonly router = inject(Router);
  private readonly translate = inject(TranslateService);
  private readonly route = inject(ActivatedRoute);
  private readonly id = toSignal(this.route.paramMap.pipe(map(params => Number(params.get('id')))), { initialValue: Number(this.route.snapshot.paramMap.get('id')) });
  /** La liste ouverte dans la feuille, tenue par l'adresse. */
  protected readonly sheet = injectDetailParam('detail');
  /** La fiche ouverte et l'état de sa lecture, `null` avant la première. */
  protected readonly opened = this.store.selectedDetail;
  protected readonly detail = computed(() => this.opened()?.detail ?? null);
  protected readonly list = computed(() => {
    const detail = this.detail();
    return detail ? playlistListOf(detail, this.sheet.value()) : null;
  });
  /** Le titre de la feuille, `null` quand elle est fermée (ou que l'adresse demande une liste que cette playlist n'a pas). */
  protected readonly heading = computed(() => {
    const [detail, list] = [this.detail(), this.list()];
    this.language.current();
    if (!detail || !list) return null;
    const name = this.translate.instant(`admin.playlists.detail.menu.${list}`);
    return `${name} · ${detail.playlist.shownTitle}`;
  });

  constructor() {
    effect(() => {
      const id = this.id();
      untracked(() => void this.store.show(id));
    });
    // La page quittée, la fiche se referme : la rouvrir la relit.
    inject(DestroyRef).onDestroy(() => void this.store.show(null));
  }

  protected keyOf(error: AppError | null | undefined): string | null {
    return error ? errorMessageKey(error.code) : null;
  }

  /** « Voir ses N remplacements » : la revue des remplacements, limitée à cette playlist. */
  protected showReplacements(playlistId: number): void {
    void this.router.navigate(['/admin/remplacements'], { queryParams: { playlist: playlistId } });
  }

  /** Quelques secondes après « Actualiser » : la fiche se relit, et le journal déjà lu aussi, où la vérification vient peut-être d'ajouter une ligne. */
  protected reloadAfterRefresh(): void {
    void this.store.reloadDetail();
    if (this.store.journal().runs !== null) void this.store.loadHistory();
  }

  /** Les exports CSV : tous les muets de la playlist, ou ses KO seuls, quelle que soit la recherche. */
  protected exportMuted(kind: MutedExport): void {
    const detail = this.detail();
    const tracks = kind === 'ko' ? koTracks(detail?.silent ?? []) : detail?.silent;
    if (!detail || !tracks?.length) return;
    const label = (key: string): string => this.translate.instant(`admin.playlists.detail.muted.${key}`);
    const labels = { artist: label('csvArtist'), title: label('csvTitle'), status: label('csvStatus'), not_found: label('reason.not_found'), refused: label('reason.refused') };
    this.download.saveText(mutedFileName(detail.playlist.title, detail.playlist.id, new Date(), kind), mutedCsv(tracks, labels), 'text/csv;charset=utf-8');
  }
}
