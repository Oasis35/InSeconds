import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';

/** Qui est à bord en ce moment : le nombre et les pseudos des vrais joueurs. Rien du morceau en cours : l'admin joue aussi (piège 31). */
@Component({
  selector: 'app-live-aboard',
  imports: [TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="flex min-w-0 flex-col gap-3 rounded-(--radius-card) bg-(--bg-surface) p-4" data-testid="live-aboard">
      <div class="flex items-center justify-between gap-3">
        <h2 class="text-sm font-semibold text-(--text-muted)">{{ 'admin.live.now' | translate }}</h2>
        @if (!open()) {
          <span class="text-xs text-(--text-muted)" data-testid="live-closed">{{ 'admin.live.closed' | translate }}</span>
        }
      </div>
      <div class="flex min-w-0 flex-col gap-1">
        <p class="flex items-baseline gap-2">
          <span class="text-2xl font-bold leading-tight tabular-nums text-(--text-hi)" data-testid="live-aboard-count">{{ aboard().length }}</span>
          <span class="text-xs text-(--text-light)">{{ 'admin.live.aboard' | translate }}</span>
        </p>
        @if (names(); as text) {
          <p class="text-sm text-(--text-light) wrap-anywhere" data-testid="live-aboard-names">{{ text }}</p>
        }
      </div>
    </div>
  `,
})
export class LiveAboardComponent {
  readonly open = input.required<boolean>();
  readonly aboard = input.required<readonly string[]>();

  protected readonly names = computed(() => this.aboard().join(', '));
}
