import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, Injector, computed, inject, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { LanguageService } from '../../../core/i18n/language.service';
import { formatOrdinal } from '../../../ui/format/ordinal';
import { PointsPipe } from '../../../ui/format/points.pipe';
import { ModalService } from '../../../ui/modal/modal.service';
import { GroupAlert, GroupSeen, alertKey, hasNews, isToPlay } from '../../domain/group-alert';
import { GroupChallengeSheetComponent, GroupChallengeSheetData } from '../group-challenge-sheet/group-challenge-sheet.component';

/**
 * L'onglet « Défis de groupe » de « Tes playlists » : ce qui attend d'être joué (▶), ce qui est en cours et ce qui s'est terminé depuis moins de 7 jours. Un défi qu'on a envoyé
 * ouvre sa feuille de suivi (qui a joué, « Annuler le défi ») ; un défi reçu ouvre son lien. Un point violet dit où il y a du neuf depuis la dernière visite.
 */
@Component({
  selector: 'app-group-challenges',
  imports: [NgTemplateOutlet, RouterLink, TranslatePipe, PointsPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="flex flex-col gap-1" data-testid="group-challenges">
      @for (section of sections(); track section.key) {
        <h3 class="mt-2 text-xs font-semibold tracking-wide" style="color:var(--text-muted)" data-testid="group-section">{{ 'playlists.follow.section.' + section.key | translate }}</h3>
        <ul class="divide-y" style="border-color:var(--border-medium)">
          @for (alert of section.alerts; track key(alert)) {
            <li class="flex items-center gap-3" data-testid="group-row" [style.opacity]="alert.isActive ? 1 : 0.65">
              @if (alert.isMine) {
                <button type="button" class="flex min-h-[64px] min-w-0 flex-1 items-center gap-3 text-left" data-testid="group-row-open" (click)="open(alert)">
                  <ng-container *ngTemplateOutlet="rowBody; context: { $implicit: alert }" />
                  <span class="text-xl text-(--text-muted)" aria-hidden="true">›</span>
                </button>
              } @else {
                <a [routerLink]="['/p', alert.code]" class="flex min-h-[64px] min-w-0 flex-1 items-center gap-3" data-testid="group-row-open">
                  <ng-container *ngTemplateOutlet="rowBody; context: { $implicit: alert }" />
                  @if (toPlay(alert)) {
                    <span class="flex size-11 shrink-0 items-center justify-center rounded-full" style="color:var(--color-accent-3);border:1.5px solid var(--color-accent-3)" aria-hidden="true">
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><path d="M8 5.5v13a1 1 0 0 0 1.5.86l10.5-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5z"/></svg>
                    </span>
                  } @else if (alert.myScore !== null) {
                    <b class="shrink-0 font-(--font-score) text-base tabular-nums" style="color:var(--color-accent-3)">{{ alert.myScore | appPoints }}</b>
                  }
                </a>
              }
            </li>
          }
        </ul>
      }
    </div>

    <ng-template #rowBody let-alert>
      <span class="flex shrink-0 items-center justify-center rounded-(--radius-button) text-lg font-bold" aria-hidden="true"
            style="width:44px;height:44px;color:var(--color-violet);background:rgb(var(--rgb-violet) / 0.14);border:1px solid var(--color-violet);font-family:var(--font-display)">{{ initialOf(alert) }}</span>
      <span class="min-w-0 flex-1">
        <span class="flex items-center gap-1.5 text-[15px] font-semibold leading-tight text-(--text-hi)">
          @if (news(alert)) {
            <span class="size-2 shrink-0 rounded-full" style="background:var(--color-violet)" data-testid="group-row-new" [attr.aria-label]="'playlists.follow.new' | translate"></span>
          }
          <span class="line-clamp-2 break-words">{{ alert.title }}</span>
        </span>
        <span class="block text-xs text-(--text-muted)" data-testid="group-row-meta">
          @if (alert.myRank === null) {
            {{ 'playlists.groupAlert.progress' | translate: { group: alert.groupName, played: alert.playedCount, total: alert.memberCount } }}
          } @else {
            {{ 'playlists.groupAlert.doneMeta' | translate: { group: alert.groupName, rank: rankOf(alert), total: alert.memberCount } }}
          }
        </span>
      </span>
    </ng-template>
  `,
})
export class GroupChallengesComponent {
  readonly alerts = input.required<readonly GroupAlert[]>();
  /** Ce que le joueur avait vu avant d'ouvrir l'onglet : le point violet se lit sur cet état, pas sur celui que l'ouverture vient de marquer vu. */
  readonly seen = input<GroupSeen>({});
  /** Un défi envoyé vient d'être annulé : la page relit ses défis. */
  readonly changed = output<void>();

  private readonly modal = inject(ModalService);
  private readonly injector = inject(Injector);
  private readonly language = inject(LanguageService);

  protected readonly sections = computed(() => {
    const all = this.alerts();
    return [
      { key: 'toPlay', alerts: all.filter(a => isToPlay(a)) },
      { key: 'running', alerts: all.filter(a => !isToPlay(a) && a.isActive) },
      { key: 'ended', alerts: all.filter(a => !a.isActive) },
    ].filter(section => section.alerts.length > 0);
  });

  protected key(alert: GroupAlert): string {
    return alertKey(alert);
  }

  protected toPlay(alert: GroupAlert): boolean {
    return isToPlay(alert);
  }

  protected news(alert: GroupAlert): boolean {
    return hasNews(alert, this.seen());
  }

  protected initialOf(alert: GroupAlert): string {
    return alert.groupName.trim().charAt(0).toUpperCase();
  }

  protected rankOf(alert: GroupAlert): string {
    return formatOrdinal(alert.myRank ?? 1, this.language.current());
  }

  protected open(alert: GroupAlert): void {
    const ref = this.modal.openSheet<'ended', GroupChallengeSheetData, GroupChallengeSheetComponent>(GroupChallengeSheetComponent, {
      data: { code: alert.code, groupId: alert.groupId, groupName: alert.groupName, title: alert.title },
      injector: this.injector,
    });
    ref.closed.subscribe(result => {
      if (result === 'ended') this.changed.emit();
    });
  }
}
