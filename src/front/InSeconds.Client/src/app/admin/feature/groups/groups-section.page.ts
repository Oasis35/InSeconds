import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { AdminGroupsStore } from '../../data-access/groups.store';

/**
 * `/admin/groupes/**` : la liste et la page d'un groupe partagent ce store, pour que revenir à la liste retrouve son filtre. Il est fourni ici, et non par la
 * route, dont le store vivrait jusqu'au rechargement : celui-ci part dès qu'on quitte Groupes.
 */
@Component({
  selector: 'app-admin-groups-section',
  imports: [RouterOutlet],
  providers: [AdminGroupsStore],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'contents' },
  template: `<router-outlet />`,
})
export class GroupsSectionPage {}
