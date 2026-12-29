import { Injectable, computed, inject } from '@angular/core';
import { BellNews } from '../../../core/shell/header-bell/bell-parts';
import { GroupWeekNews } from '../../data-access/group-week-news';
import { GroupWeekNewsComponent } from './group-week-news.component';

/** Ce que le domaine du défi donne à la cloche de l'accueil (`BELL_NEWS`) : la semaine passée des groupes. */
@Injectable({ providedIn: 'root' })
export class GroupWeekBellNews implements BellNews {
  private readonly news = inject(GroupWeekNews);
  readonly unread = computed(() => (this.news.unread() ? 1 : 0));
  readonly count = computed(() => ((this.news.week()?.groups.length ?? 0) > 0 ? 1 : 0));
  readonly showsEmpty = false;
  readonly list = GroupWeekNewsComponent;

  refresh(): void {
    this.news.refresh();
  }
}
