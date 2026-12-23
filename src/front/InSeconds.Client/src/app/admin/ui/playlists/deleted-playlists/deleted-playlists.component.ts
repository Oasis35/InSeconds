import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { ButtonComponent } from '../../../../ui/button/button.component';
import { AdminDeletedPlaylist } from '../../../domain/admin-playlist';

const DAY_MS = 86_400_000;

/**
 * Les playlists que leur dernier créateur a supprimées et que l'on garde pour l'admin : le titre, l'origine, la taille connue, la date de suppression et celle de l'effacement
 * automatique. Aucun pseudo (la ligne n'a plus de joueur), aucun lien de défi. « Supprimer définitivement » demande la confirmation à l'écran, qui efface.
 */
@Component({
  selector: 'app-admin-deleted-playlists',
  imports: [TranslatePipe, ButtonComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block', 'data-testid': 'admin-deleted-playlists' },
  template: `
    <ul class="flex flex-col">
      @for (playlist of playlists(); track playlist.playlistId) {
        <li class="flex flex-col gap-2 p-4" style="border-top:1px solid var(--border-subtle)" data-testid="deleted-row">
          <div class="flex flex-wrap items-baseline gap-x-2">
            <span class="min-w-0 break-words font-semibold text-(--text-hi)" data-testid="deleted-title">{{ playlist.title ?? ('admin.playlists.deleted.untitled' | translate) }}</span>
            <span class="text-xs text-(--text-muted)">{{ 'admin.playlists.kind.' + playlist.kind | translate }}</span>
          </div>
          <p class="text-xs text-(--text-muted)">{{ 'admin.playlists.deleted.byCreator' | translate }}@if (playlist.announced !== null) { · {{ 'admin.playlists.deleted.titles' | translate: { count: playlist.announced } }} }</p>
          <p class="text-xs text-(--text-muted)" data-testid="deleted-dates">
            {{ (daysSince(playlist) === 0 ? 'admin.playlists.deleted.today' : daysSince(playlist) === 1 ? 'admin.playlists.deleted.ago.one' : 'admin.playlists.deleted.ago.other') | translate: { count: daysSince(playlist) } }}
            · {{ (daysLeft(playlist) <= 1 ? 'admin.playlists.deleted.erase.one' : 'admin.playlists.deleted.erase.other') | translate: { count: daysLeft(playlist) } }}
          </p>
          <div>
            <button appButton type="button" variant="danger" data-testid="deleted-erase" [disabled]="erasing() !== null"
              [attr.aria-label]="'admin.playlists.deleted.eraseLabel' | translate: { title: playlist.title ?? '' }" (click)="eraseAsked.emit(playlist)">
              {{ 'admin.playlists.deleted.erase.action' | translate }}
            </button>
          </div>
        </li>
      }
    </ul>
  `,
})
export class DeletedPlaylistsComponent {
  readonly playlists = input.required<readonly AdminDeletedPlaylist[]>();
  /** L'identifiant de la playlist en cours d'effacement (les boutons attendent), `null` sinon. */
  readonly erasing = input<number | null>(null);
  /** « Supprimer définitivement » demandé sur cette playlist : l'écran confirme puis efface. */
  readonly eraseAsked = output<AdminDeletedPlaylist>();

  protected daysSince(playlist: AdminDeletedPlaylist): number {
    return Math.max(0, Math.floor((Date.now() - new Date(playlist.deletedAt).getTime()) / DAY_MS));
  }

  protected daysLeft(playlist: AdminDeletedPlaylist): number {
    return Math.max(0, Math.ceil((new Date(playlist.purgeAt).getTime() - Date.now()) / DAY_MS));
  }
}
