import { firstValueFrom } from 'rxjs';
import { ChangeDetectionStrategy, Component, Injector, OnInit, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { ModalService } from '../../../ui/modal/modal.service';
import { BrandComponent } from '../../../ui/brand/brand.component';
import { ButtonComponent } from '../../../ui/button/button.component';
import { DecorBackgroundComponent } from '../../../ui/decor-background/decor-background.component';
import { PlaylistsApi } from '../../data-access/playlists.api';
import { HAND_MADE_MAX, HAND_MADE_MIN, HAND_MADE_TITLE_MAX, PoolTrack, SearchHit, poolDiff, replaceTrack } from '../../domain/challenge';
import { TrackSearchComponent } from '../track-search/track-search.component';
import { ReplaceTrackData, ReplaceTrackSheetComponent } from './replace-track-sheet.component';

/** La phrase d'un refus d'enregistrement (« error » : un échec à réessayer). */
function saveErrorKey(kind: string): string {
  if (kind === 'error') return 'playlists.edit.saveFailed';
  return kind === 'too_many_requests' ? 'errors.common.too_many_requests' : `errors.playlists.${kind}`;
}

type LoadState = 'loading' | 'ready' | 'failed';

/**
 * « Modifier ta playlist » (`/playlists/<code>/edit`) : la liste d'une playlist faite à la main, qu'on retouche (retirer, ajouter, renommer) puis qu'on
 * enregistre d'un coup. Un titre sans extrait est en ambre avec « Remplacer » : un panneau cherche une autre version sans quitter la liste, et « Choisir »
 * écrase le titre (aucun historique). Les défis déjà envoyés ne changent pas : seuls les prochains tirages lisent la nouvelle liste.
 */
@Component({
  selector: 'app-edit-playlist-page',
  imports: [TranslatePipe, DecorBackgroundComponent, BrandComponent, ButtonComponent, TrackSearchComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './edit-playlist.page.html',
})
export class EditPlaylistPage implements OnInit {
  private readonly api = inject(PlaylistsApi);
  private readonly router = inject(Router);
  private readonly modal = inject(ModalService);
  private readonly injector = inject(Injector);
  private readonly translator = inject(TranslateService);
  private readonly code = inject(ActivatedRoute).snapshot.paramMap.get('code') ?? '';

  protected readonly min = HAND_MADE_MIN;
  protected readonly max = HAND_MADE_MAX;
  protected readonly titleMax = HAND_MADE_TITLE_MAX;

  protected readonly loadState = signal<LoadState>('loading');
  protected readonly original = signal<readonly PoolTrack[]>([]);
  protected readonly originalTitle = signal('');
  protected readonly tracks = signal<readonly PoolTrack[]>([]);
  protected readonly title = signal('');
  protected readonly busy = signal(false);
  /** La clé de traduction du dernier refus d'enregistrement, `null` sans refus ; la liste est gardée pour réessayer. */
  protected readonly error = signal<string | null>(null);

  protected readonly count = computed(() => this.tracks().length);
  protected readonly full = computed(() => this.count() >= HAND_MADE_MAX);
  protected readonly diff = computed(() => poolDiff(this.original(), this.tracks()));
  protected readonly dirty = computed(() => this.diff().added > 0 || this.diff().removed > 0 || this.title().trim() !== this.originalTitle());
  protected readonly canSave = computed(() => this.dirty() && this.count() >= HAND_MADE_MIN && !this.busy());
  protected readonly silentCount = computed(() => this.tracks().filter(t => t.silent).length);
  protected readonly inList = computed(() => new Set(this.tracks().map(t => t.deezerTrackId)));

  async ngOnInit(): Promise<void> {
    const pool = await this.api.handMadePool(this.code);
    if (pool === null) {
      this.loadState.set('failed');
      return;
    }
    this.original.set(pool.tracks);
    this.tracks.set(pool.tracks);
    this.originalTitle.set(pool.title);
    this.title.set(pool.title);
    this.loadState.set('ready');
  }

  protected remove(track: PoolTrack): void {
    this.tracks.update(list => list.filter(t => t.deezerTrackId !== track.deezerTrackId));
  }

  protected add(hit: SearchHit): void {
    if (this.full() || this.inList().has(hit.deezerTrackId)) return;
    this.tracks.update(list => [...list, { deezerTrackId: hit.deezerTrackId, artist: hit.artist, title: hit.title, silent: false }]);
  }

  /** « Remplacer » : le panneau cherche une autre version ; le choix prend la place du titre sans extrait. */
  protected async replace(track: PoolTrack): Promise<void> {
    const ref = this.modal.openSheet<SearchHit, ReplaceTrackData, ReplaceTrackSheetComponent>(ReplaceTrackSheetComponent, {
      data: { artist: track.artist, title: track.title, inList: this.inList() },
      injector: this.injector,
    });
    const hit = await firstValueFrom(ref.closed);
    if (hit) this.tracks.update(list => replaceTrack(list, track.deezerTrackId, hit));
  }

  protected async save(): Promise<void> {
    if (!this.canSave()) return;
    this.busy.set(true);
    this.error.set(null);
    const outcome = await this.api.editHandMadePool(this.code, this.title(), this.tracks().map(t => t.deezerTrackId));
    this.busy.set(false);
    if (outcome.kind === 'ok') {
      await this.router.navigateByUrl('/playlists/new');
      return;
    }
    this.error.set(saveErrorKey(outcome.kind));
  }

  /** Retour : sans changement, tout de suite ; sinon on confirme avant de perdre ce qui est modifié. */
  protected async back(): Promise<void> {
    if (this.dirty() && !(await this.modal.confirm({
      title: this.translate('playlists.edit.leave.title'), body: this.translate('playlists.edit.leave.body'),
      confirmLabel: this.translate('playlists.edit.leave.confirm'), cancelLabel: this.translate('playlists.edit.leave.cancel'), tone: 'danger',
    }))) return;
    await this.router.navigateByUrl('/playlists/new');
  }

  private translate(key: string): string {
    return this.translator.instant(key);
  }

}
