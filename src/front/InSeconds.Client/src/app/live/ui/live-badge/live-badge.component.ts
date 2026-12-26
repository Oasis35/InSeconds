import { ChangeDetectionStrategy, Component } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';

/** « En direct », en haut à droite de tous les écrans du Live. */
@Component({
  selector: 'app-live-badge',
  imports: [TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'inline-flex items-center gap-1.5 whitespace-nowrap text-[13px] font-bold uppercase text-(--color-live)', 'data-testid': 'live-badge' },
  template: `<span class="size-2 rounded-full bg-(--color-live)" aria-hidden="true"></span>{{ 'live.badge' | translate }}`,
})
export class LiveBadgeComponent {}
