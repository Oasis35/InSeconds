import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { AdminPlayersStore } from '../../data-access/players.store';

/**
 * `/admin/joueurs/**` : la liste et la page d'un joueur partagent ce store, pour que revenir à la liste retrouve ses filtres. Il est fourni ici, et non par la
 * route : un store de route vivrait jusqu'au rechargement, celui-ci part (emails compris) dès qu'on quitte Joueurs ou qu'on se déconnecte.
 */
@Component({
  selector: 'app-admin-players-section',
  imports: [RouterOutlet],
  providers: [AdminPlayersStore],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'contents' },
  template: `<router-outlet />`,
})
export class PlayersSectionPage {}
