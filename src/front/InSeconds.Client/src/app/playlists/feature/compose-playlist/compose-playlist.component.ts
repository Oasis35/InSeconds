import { ChangeDetectionStrategy, Component, computed, inject, output, signal } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { ButtonComponent } from '../../../ui/button/button.component';
import { TrackSearchComponent } from '../track-search/track-search.component';
import { PlaylistsApi } from '../../data-access/playlists.api';
import { CreatedChallenge, HAND_MADE_MAX, HAND_MADE_MIN, HAND_MADE_TITLE_MAX, SearchHit } from '../../domain/challenge';

/** La phrase d'un refus de création (« error » : un échec à réessayer). */
function createErrorKey(kind: string): string {
  if (kind === 'error') return 'playlists.compose.createFailed';
  return kind === 'too_many_requests' ? 'errors.common.too_many_requests' : `errors.playlists.${kind}`;
}

/**
 * « Compose ta playlist » : on cherche des morceaux chez Deezer (▶ pour écouter l'extrait de 30 s, jamais gardé), on les ajoute à sa sélection (5 au moins, 50 au
 * plus), on nomme la playlist si on veut, puis « Créer le défi ». Le serveur vérifie chaque morceau et tire les 5 du défi. Aucune pochette n'est montrée.
 */
@Component({
  selector: 'app-compose-playlist',
  imports: [TranslatePipe, ButtonComponent, TrackSearchComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './compose-playlist.component.html',
})
export class ComposePlaylistComponent {
  private readonly api = inject(PlaylistsApi);

  /** Le défi créé. */
  readonly created = output<CreatedChallenge>();
  /** Retour au collage d'un lien. */
  readonly cancelled = output<void>();

  protected readonly min = HAND_MADE_MIN;
  protected readonly max = HAND_MADE_MAX;
  protected readonly titleMax = HAND_MADE_TITLE_MAX;

  protected readonly title = signal('');
  protected readonly selection = signal<readonly SearchHit[]>([]);
  protected readonly busy = signal(false);
  /** La clé de traduction du dernier refus de création, `null` sans panne. */
  protected readonly error = signal<string | null>(null);

  protected readonly count = computed(() => this.selection().length);
  protected readonly ready = computed(() => this.count() >= HAND_MADE_MIN);
  protected readonly full = computed(() => this.count() >= HAND_MADE_MAX);
  protected readonly selectedIds = computed(() => new Set(this.selection().map(h => h.deezerTrackId)));

  protected add(hit: SearchHit): void {
    if (this.selectedIds().has(hit.deezerTrackId) || this.full()) return;
    this.selection.update(list => [...list, hit]);
  }

  protected remove(hit: SearchHit): void {
    this.selection.update(list => list.filter(h => h.deezerTrackId !== hit.deezerTrackId));
  }

  protected async create(): Promise<void> {
    if (this.busy() || !this.ready()) return;
    this.busy.set(true);
    this.error.set(null);
    const outcome = await this.api.createHandMade(this.title(), this.selection().map(h => h.deezerTrackId));
    this.busy.set(false);
    if (outcome.kind === 'ok') {
      this.created.emit(outcome.challenge);
      return;
    }
    this.error.set(createErrorKey(outcome.kind));
  }
}
