import { DecimalPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { StreakBucketKey, StreakBuckets } from '../../../domain/registered-player';

/**
 * En haut de l'onglet Joueurs : les séries en cours des comptes (1 jour, 2 à 6, 7 et plus) et la part des joueurs d'un jour, invités
 * compris, revenus le lendemain (moyenne sur 30 jours). Les trois compteurs de séries sont des filtres : un clic ne garde que ces comptes
 * dans la liste (le compteur actif est marqué), un second clic, ou « Tous les comptes », revient à la liste entière.
 */
@Component({
  selector: 'app-players-loyalty',
  imports: [DecimalPipe, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="rounded-xl p-4 flex flex-col gap-2" style="background:var(--bg-surface)" data-testid="players-loyalty">
      <div class="flex items-baseline justify-between gap-2 text-xs" style="color:var(--text-muted)">
        <span class="font-semibold">{{ 'admin.players.streaksTitle' | translate }}</span>
        <span><span class="font-semibold tabular-nums" style="color:var(--text-hi)">{{ streaks().total }}</span> {{ 'admin.players.withStreak' | translate }}</span>
      </div>
      <div class="grid grid-cols-3 gap-2 text-center" role="group" [attr.aria-label]="'admin.players.streakFilters' | translate">
        @for (bucket of buckets(); track bucket.key) {
          @let active = activeBucket() === bucket.key;
          <button type="button" class="rounded-lg py-2 min-h-11 transition-colors cursor-pointer" [attr.aria-pressed]="active"
            style="background:var(--bg-inactive)" [style.border]="active ? '1px solid var(--border-strong)' : '1px solid transparent'"
            [attr.data-testid]="'streak-' + bucket.key" (click)="bucketChange.emit(bucket.key)">
            <span class="block text-lg font-bold leading-tight tabular-nums"  style="color:var(--text-hi)">{{ bucket.count }}</span>
            <span class="block text-xs" [style.color]="active ? 'var(--text-hi)' : 'var(--text-muted)'">{{ 'admin.players.streak.' + bucket.key | translate }}</span>
          </button>
        }
      </div>
      @if (activeBucket() !== null) {
        <button type="button" class="self-start text-xs underline min-h-11 lg:min-h-0" style="color:var(--text-light)" data-testid="streak-clear"
          (click)="cleared.emit()">{{ 'admin.players.allAccounts' | translate }}</button>
      }
      @let rate = nextDayReturnRate();
      @if (rate !== null) {
        <p class="text-xs" style="color:var(--text-muted)" data-testid="next-day-return">
          {{ 'admin.players.nextDayReturn' | translate }}
          <span class="font-semibold tabular-nums" style="color:var(--text-hi)">{{ rate | number: '1.0-0' }} %</span>
          {{ 'admin.players.nextDayReturnHint' | translate }}
        </p>
      }
    </div>
  `,
})
export class PlayersLoyaltyComponent {
  readonly streaks = input.required<StreakBuckets>();
  /** En pourcentage ; rien d'affiché sans valeur. */
  readonly nextDayReturnRate = input<number | null>(null);
  /** La tranche qui filtre la liste, `null` : aucune. */
  readonly activeBucket = input<StreakBucketKey | null>(null);

  readonly bucketChange = output<StreakBucketKey>();
  readonly cleared = output();

  protected buckets(): readonly { key: StreakBucketKey; count: number }[] {
    const s = this.streaks();
    return [{ key: 'oneDay', count: s.oneDay }, { key: 'short', count: s.short }, { key: 'long', count: s.long }];
  }
}
