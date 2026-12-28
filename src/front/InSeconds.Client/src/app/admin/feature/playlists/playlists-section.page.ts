import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { AdminPlaylistsStore } from '../../data-access/playlists.store';

/**
 * `/admin/playlists/**` : la liste et la page d'une playlist partagent ce store, pour que revenir à la liste retrouve ses filtres. Il est fourni ici, et non par la
 * route, dont le store vivrait jusqu'au rechargement : celui-ci part dès qu'on quitte Playlists.
 */
@Component({
  selector: 'app-admin-playlists-section',
  imports: [RouterOutlet],
  providers: [AdminPlaylistsStore],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'contents' },
  template: `<router-outlet />`,
})
export class PlaylistsSectionPage {}
