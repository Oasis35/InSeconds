import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { PointsPipe } from '../../../ui/format/points.pipe';
import { LiveClockComponent } from '../live-clock/live-clock.component';

/** L'en-tête de la manche du live : le temps qui reste (tant qu'on cherche), le morceau du trajet, le total, une barre à un segment par morceau. */
@Component({
  selector: 'app-live-header',
  imports: [TranslatePipe, PointsPipe, LiveClockComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    <div class="mt-1.5 flex items-center gap-3" data-testid="live-header">
      @if (remaining() !== null) {
        <app-live-clock [seconds]="remaining()!" [total]="trackSeconds()" data-testid="live-clock" />
      }
      <div class="min-w-0 flex-1 flex flex-col gap-2.5">
        <div class="flex items-center gap-2">
          <p class="text-base font-bold text-(--text-hi)" style="font-family:var(--font-display)">{{ 'live.title' | translate }}</p>
          <p class="ml-auto shrink-0 text-[15px] font-semibold tabular-nums text-(--text-muted)" data-testid="live-progress" [attr.data-current]="position()">
            {{ position() }} / {{ length() }} <span class="text-(--text-hi)">· {{ 'live.total' | translate: { points: (total() | appPoints) } }}</span>
          </p>
        </div>
        <div class="flex gap-1" aria-hidden="true">
          @for (i of segments(); track i) {
            <div class="h-[3px] flex-1 rounded-full" [style.background]="i < position() ? 'var(--fill-primary)' : 'var(--bg-inactive)'"></div>
          }
        </div>
      </div>
    </div>
  `,
})
export class LiveHeaderComponent {
  /** Le temps qui reste ; `null` une fois répondu. */
  readonly remaining = input<number | null>(null);
  /** Le temps donné au morceau. */
  readonly trackSeconds = input(0);
  readonly position = input.required<number>();
  readonly length = input.required<number>();
  readonly total = input.required<number>();

  protected segments(): number[] {
    return Array.from({ length: this.length() }, (_, i) => i);
  }
}
