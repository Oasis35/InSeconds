import { ChangeDetectionStrategy, Component, computed, inject, output, signal } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { AudioPreviewPlayer } from '../../../core/audio-preview/audio-preview.player';
import { ButtonComponent } from '../../../ui/button/button.component';
import { PreviewPlayButtonComponent } from '../../ui/preview-play-button/preview-play-button.component';
import { PlaylistsApi } from '../../data-access/playlists.api';
import { CreatedChallenge, HAND_MADE_MAX, HAND_MADE_MIN, HAND_MADE_TITLE_MAX, SearchHit } from '../../domain/challenge';

/** La phrase de chaque panne de recherche. */
const SEARCH_ERRORS = {
  too_many_requests: 'errors.common.too_many_requests',
  deezer_unavailable: 'errors.playlists.deezer_unavailable',
  error: 'playlists.compose.searchFailed',
} as const;

type SearchState = 'idle' | 'loading' | 'done' | 'failed';

/**
 * « Compose ta playlist » : on cherche des morceaux chez Deezer (▶ pour écouter l'extrait de 30 s, jamais gardé), on les ajoute à sa sélection (5 au moins, 50 au
 * plus), on nomme la playlist si on veut, puis « Créer le défi ». Le serveur vérifie chaque morceau et tire les 5 du défi. Aucune pochette n'est montrée.
 */
@Component({
  selector: 'app-compose-playlist',
  imports: [TranslatePipe, ButtonComponent, PreviewPlayButtonComponent],
  providers: [AudioPreviewPlayer],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './compose-playlist.component.html',
})
export class ComposePlaylistComponent {
  protected readonly player = inject(AudioPreviewPlayer);
  private readonly api = inject(PlaylistsApi);

  /** Le défi créé. */
  readonly created = output<CreatedChallenge>();
  /** Retour au collage d'un lien. */
  readonly cancelled = output<void>();

  protected readonly min = HAND_MADE_MIN;
  protected readonly max = HAND_MADE_MAX;
  protected readonly titleMax = HAND_MADE_TITLE_MAX;

  protected readonly query = signal('');
  protected readonly title = signal('');
  protected readonly state = signal<SearchState>('idle');
  protected readonly hits = signal<readonly SearchHit[]>([]);
  protected readonly selection = signal<readonly SearchHit[]>([]);
  protected readonly busy = signal(false);
  /** La clé de traduction de la dernière panne (recherche ou création), `null` sans panne. */
  protected readonly error = signal<string | null>(null);

  protected readonly count = computed(() => this.selection().length);
  protected readonly ready = computed(() => this.count() >= HAND_MADE_MIN);
  protected readonly full = computed(() => this.count() >= HAND_MADE_MAX);
  /** La part de la barre : 100 % dès le minimum atteint. */
  protected readonly progress = computed(() => Math.min(100, Math.round((this.count() / HAND_MADE_MIN) * 100)));
  private readonly selectedIds = computed(() => new Set(this.selection().map(h => h.deezerTrackId)));

  private searching = false;

  protected isSelected(hit: SearchHit): boolean {
    return this.selectedIds().has(hit.deezerTrackId);
  }

  protected key(hit: SearchHit): string {
    return `hit-${hit.deezerTrackId}`;
  }

  protected async search(): Promise<void> {
    const text = this.query().trim();
    if (this.searching || text.length < 2) return;
    this.searching = true;
    this.player.stop();
    this.state.set('loading');
    this.error.set(null);
    const outcome = await this.api.searchTracks(text);
    this.searching = false;
    if (outcome.kind === 'ok') {
      this.hits.set(outcome.hits);
      this.state.set('done');
    } else {
      this.hits.set([]);
      this.state.set('failed');
      this.error.set(SEARCH_ERRORS[outcome.kind]);
    }
  }

  protected listen(hit: SearchHit): void {
    // L'adresse de l'extrait est signée et périssable : on joue celle que la recherche vient de rendre.
    void this.player.listen(this.key(hit), () => Promise.resolve(hit.previewUrl));
  }

  protected add(hit: SearchHit): void {
    if (this.isSelected(hit) || this.full()) return;
    this.selection.update(list => [...list, hit]);
  }

  protected remove(hit: SearchHit): void {
    this.selection.update(list => list.filter(h => h.deezerTrackId !== hit.deezerTrackId));
  }

  protected async create(): Promise<void> {
    if (this.busy() || !this.ready()) return;
    this.player.stop();
    this.busy.set(true);
    this.error.set(null);
    const outcome = await this.api.createHandMade(this.title(), this.selection().map(h => h.deezerTrackId));
    this.busy.set(false);
    if (outcome.kind === 'ok') {
      this.created.emit(outcome.challenge);
      return;
    }
    this.error.set(outcome.kind === 'error' ? 'playlists.compose.createFailed' : outcome.kind === 'too_many_requests' ? 'errors.common.too_many_requests' : `errors.playlists.${outcome.kind}`);
  }
}
