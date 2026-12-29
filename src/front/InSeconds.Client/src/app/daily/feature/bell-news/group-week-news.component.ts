import { DialogRef } from '@angular/cdk/dialog';
import { ChangeDetectionStrategy, Component, effect, inject, signal, untracked } from '@angular/core';
import { Router } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { LanguageService } from '../../../core/i18n/language.service';
import { formatOrdinal } from '../../../ui/format/ordinal';
import { GroupWeekNews } from '../../data-access/group-week-news';
import { GroupWeekLine, groupWeekKey } from '../../domain/group-week';

/** La semaine passée des groupes dans la bulle de la cloche : une ligne par groupe ; la toucher ouvre les groupes. La bulle ouverte, il est lu : rien n'est à faire dessus. */
@Component({
  selector: 'app-group-week-news',
  imports: [TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block shrink-0' },
  template: `
    @if (news.week(); as week) {
      @if (week.groups.length > 0) {
        <button type="button" class="flex min-h-15 w-full flex-col justify-center gap-0.5 px-4 py-2 text-left cursor-pointer touch-manipulation" data-testid="bell-group-week" (click)="open()">
          <span class="flex items-center gap-2 text-[15px] leading-tight text-(--text-hi)" [class.font-bold]="fresh()" [class.font-medium]="!fresh()">
            {{ 'daily.groupWeek.title' | translate }}
            @if (fresh()) {
              <span class="size-[9px] shrink-0 rounded-full bg-(--color-violet)" aria-hidden="true"></span>
              <span class="sr-only">{{ 'daily.groupWeek.new' | translate }}</span>
            }
          </span>
          @for (line of week.groups; track $index) {
            <span class="block break-words text-[13px] text-(--text-muted)">{{ 'daily.groupWeek.' + key(line) | translate: params(line) }}</span>
          }
        </button>
      }
    }
  `,
})
export class GroupWeekNewsComponent {
  protected readonly news = inject(GroupWeekNews);
  private readonly ref = inject(DialogRef);
  private readonly router = inject(Router);
  private readonly language = inject(LanguageService);

  protected readonly key = groupWeekKey;
  /** Il était neuf à cette ouverture : il le reste à l'écran jusqu'à la fermeture de la bulle. */
  protected readonly fresh = signal(false);

  constructor() {
    // Un effet : le résultat peut arriver la bulle déjà ouverte.
    effect(() => {
      if (!this.news.unread()) return;
      untracked(() => {
        this.fresh.set(true);
        this.news.markRead();
      });
    });
  }

  protected params(line: GroupWeekLine): { group: string; names: string; rank: string } {
    const names = new Intl.ListFormat(this.language.current(), { type: 'conjunction' }).format(line.winners);
    return { group: line.group, names, rank: formatOrdinal(line.rank, this.language.current()) };
  }

  protected open(): void {
    this.ref.close();
    void this.router.navigate(['/ranking']);
  }
}
