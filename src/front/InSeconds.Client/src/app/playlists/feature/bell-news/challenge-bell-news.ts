import { Injectable, computed, inject } from '@angular/core';
import { BellNews } from '../../../core/shell/header-bell/bell-parts';
import { GroupNews } from '../../data-access/group-news';
import { BellNewsComponent } from './bell-news.component';

/** Ce que le domaine donne à la cloche de l'accueil (`BELL_NEWS`) : les défis de groupe. */
@Injectable({ providedIn: 'root' })
export class ChallengeBellNews implements BellNews {
  private readonly news = inject(GroupNews);
  readonly unread = computed(() => this.news.unread().length);
  readonly count = computed(() => this.news.bellItems().length);
  readonly showsEmpty = true;
  readonly list = BellNewsComponent;
}
