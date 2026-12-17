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
 * Les défis de groupe du joueur, en trois blocs : « À jouer » (reçu, ouvert, pas joué : cadre violet, ▶ plein, seul à porter l'action), « En cours » (ouvert, joué ou envoyé) et
 * « Terminés » (fini, clos, ou joué par tout le groupe). Toute ligne hors « À jouer » ouvre la même feuille de détail, pour le créateur comme pour un joueur. Un point cyan dit où
 * il y a du neuf depuis la dernière visite. `endedLimit` coupe « Terminés » aux plus récents et ajoute le lien vers l'historique ; sans limite, tout est listé.
 */
@Component({
  selector: 'app-group-challenges',
  imports: [NgTemplateOutlet, RouterLink, TranslatePipe, PointsPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="flex flex-col gap-1" data-testid="group-challenges">
      @for (section of sections(); track section.key) {
        @if (headings()) {
        <h3 class="mt-2 text-xs font-semibold" [style.color]="section.key === 'toPlay' ? 'var(--color-violet)' : 'var(--text-muted)'" [class.font-bold]="section.key === 'toPlay'" data-testid="group-section">{{ 'playlists.follow.section.' + section.key | translate }}</h3>
        }
        <ul [class.divide-y]="section.key !== 'toPlay'" style="border-color:var(--border-medium)">
          @for (alert of section.alerts; track key(alert)) {
            @if (section.key === 'toPlay') {
              <li class="mb-1.5 flex items-center gap-3 rounded-(--radius-card) px-2.5" style="border:1.5px solid var(--color-violet);background:rgb(var(--rgb-violet) / 0.14)" data-testid="group-row">
                <a [routerLink]="['/p', alert.code]" class="flex min-h-[64px] min-w-0 flex-1 items-center gap-3" data-testid="group-row-open">
                  <ng-container *ngTemplateOutlet="rowBody; context: { $implicit: alert }" />
                  <span class="flex size-11 shrink-0 items-center justify-center rounded-full" style="color:var(--text-on-orange);background:var(--fill-primary)" aria-hidden="true">
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><path d="M8 5.5v13a1 1 0 0 0 1.5.86l10.5-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5z"/></svg>
                  </span>
                </a>
              </li>
            } @else {
              <li class="flex items-center gap-3" data-testid="group-row">
                <button type="button" class="flex min-h-[64px] min-w-0 flex-1 items-center gap-3 text-left" data-testid="group-row-open" (click)="open(alert)">
                  <ng-container *ngTemplateOutlet="rowBody; context: { $implicit: alert }" />
                  @if (alert.myScore !== null) {
                    <b class="shrink-0 font-(--font-score) text-base tabular-nums" style="color:var(--color-accent-3)">{{ alert.myScore | appPoints }}</b>
                  }
                  <span class="text-xl text-(--text-muted)" aria-hidden="true">›</span>
                </button>
              </li>
            }
          }
        </ul>
        @if (section.key === 'ended' && hiddenEnded() > 0) {
          <a routerLink="/history/groups" class="mt-1 flex min-h-11 items-center justify-center rounded-(--radius-button) text-sm text-(--text-muted)" style="border:1px solid var(--border-neutral)" data-testid="group-history-link">
            {{ 'playlists.follow.allHistory' | translate }} ›
          </a>
        }
      }
    </div>

    <ng-template #rowBody let-alert>
      <span class="flex shrink-0 items-center justify-center rounded-(--radius-button) text-lg font-bold" aria-hidden="true"
            style="width:44px;height:44px;color:var(--color-violet);background:rgb(var(--rgb-violet) / 0.14);border:1px solid var(--color-violet);font-family:var(--font-display)">{{ initialOf(alert) }}</span>
      <span class="min-w-0 flex-1">
        <span class="flex items-center gap-1.5 text-[15px] font-semibold leading-tight text-(--text-hi)">
          @if (news(alert)) {
            <span class="size-2 shrink-0 rounded-full" style="background:var(--color-accent-2)" data-testid="group-row-new" [attr.aria-label]="'playlists.follow.new' | translate"></span>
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
  /** Au plus combien de défis terminés (les plus récents) ; au-delà, le lien « Tout l'historique ». `null` : tous (la page de l'historique). */
  readonly endedLimit = input<number | null>(null);
  /** Les titres des blocs (« À jouer », « En cours », « Terminés ») : la page de l'historique les remplace par ses mois. */
  readonly headings = input(true);

  private readonly modal = inject(ModalService);
  private readonly injector = inject(Injector);
  private readonly language = inject(LanguageService);

  private readonly ended = computed(() => this.alerts().filter(a => !a.isActive));
  /** Combien de défis terminés la limite laisse derrière le lien de l'historique. */
  protected readonly hiddenEnded = computed(() => Math.max(0, this.ended().length - (this.endedLimit() ?? this.ended().length)));
  protected readonly sections = computed(() => {
    const all = this.alerts();
    const limit = this.endedLimit();
    return [
      { key: 'toPlay', alerts: all.filter(a => isToPlay(a)) },
      { key: 'running', alerts: all.filter(a => !isToPlay(a) && a.isActive) },
      { key: 'ended', alerts: limit === null ? this.ended() : this.ended().slice(0, limit) },
    ].filter(section => section.alerts.length > 0);
  });

  protected key(alert: GroupAlert): string {
    return alertKey(alert);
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
