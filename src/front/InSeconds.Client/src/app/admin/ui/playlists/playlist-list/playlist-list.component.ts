import { ChangeDetectionStrategy, Component, effect, input, output, untracked } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { AdminPlaylistDetail, AdminRefreshRun, AdminRefreshRunDetail, PlaylistList } from '../../../domain/admin-playlist';
import { MutedExport } from '../../../domain/muted-tracks';
import { MutedTracksComponent } from '../muted-tracks/muted-tracks.component';
import { PlaylistHistoryComponent } from '../playlist-history/playlist-history.component';
import { PlaylistPoolComponent } from '../playlist-pool/playlist-pool.component';
import { trackTone } from '../track-tone';

/**
 * Le contenu de la feuille de détail d'une playlist : une seule liste, celle qu'une carte de la page a ouverte (titres muets sans solution, morceaux du dernier tirage avec leur
 * état, morceaux ajoutés à la main, journal des vérifications, demandé à la page quand il n'est pas encore lu). Des lignes, leur recherche et leur export : aucune action.
 */
@Component({
  selector: 'app-playlist-list',
  imports: [TranslatePipe, MutedTracksComponent, PlaylistHistoryComponent, PlaylistPoolComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex min-w-0 flex-col gap-4', 'data-testid': 'playlist-list' },
  template: `
    @switch (list()) {
      @case ('silent') {
        <app-muted-tracks [tracks]="detail().silent" [wide]="wide()" [resetKey]="detail().playlist.id" (exportRequested)="exportRequested.emit($event)" />
      }
      @case ('tracks') {
        <ul class="flex flex-col" data-testid="detail-tracks">
          @for (track of detail().tracks; track track.position) {
            <li class="flex items-center justify-between gap-2 py-2 text-sm" style="border-top:1px solid var(--border-subtle)">
              <span class="min-w-0"><span class="block truncate text-(--text-hi)">{{ track.title }}</span><span class="block truncate text-xs text-(--text-muted)">{{ track.artist }}</span></span>
              <span class="shrink-0 text-xs font-semibold" [style.color]="tone(track.state)">
                {{ 'admin.playlists.trackState.' + track.state | translate }}
                @if (track.substitution) { · {{ 'admin.playlists.substitution.' + track.substitution | translate }} }
              </span>
            </li>
          }
        </ul>
      }
      @case ('pool') {
        <app-playlist-pool [tracks]="detail().pool" />
      }
      @case ('history') {
        <app-playlist-history [runs]="history()" [errorKey]="historyErrorKey()" [openRunId]="openRunId()" [runDetail]="runDetail()" [runErrorKey]="runErrorKey()"
          (chosen)="runChosen.emit($event)" (retry)="historyRequested.emit()" />
      }
    }
  `,
})
export class PlaylistListComponent {
  readonly detail = input.required<AdminPlaylistDetail>();
  readonly list = input.required<PlaylistList>();
  /** PC : la liste des muets par pages ; téléphone : « Voir N de plus ». */
  readonly wide = input(false);
  /** Les lignes du journal ; `null` tant qu'elles ne sont pas lues. */
  readonly history = input<readonly AdminRefreshRun[] | null>(null);
  readonly historyErrorKey = input<string | null>(null);
  readonly openRunId = input<number | null>(null);
  readonly runDetail = input<AdminRefreshRunDetail | null>(null);
  readonly runErrorKey = input<string | null>(null);
  /** Le journal s'ouvre (ou « Réessayer ») : la page le lit. */
  readonly historyRequested = output();
  readonly runChosen = output<number | null>();
  /** Les exports CSV des muets : la page écrit le fichier. */
  readonly exportRequested = output<MutedExport>();

  protected readonly tone = trackTone;

  constructor() {
    // Le journal se lit quand il s'ouvre, par un clic comme par un lien.
    effect(() => {
      if (this.list() === 'history' && untracked(this.history) === null) untracked(() => this.historyRequested.emit());
    });
  }
}
