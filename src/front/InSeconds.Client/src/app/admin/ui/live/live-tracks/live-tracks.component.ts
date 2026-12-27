import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { LiveTrackCount } from '../../../domain/admin-live';

/** Une liste de morceaux du live à regarder de près (les plus ratés, à passer moins souvent), chacun avec de quoi en juger : « 9 ratées sur 10 ». */
@Component({
  selector: 'app-live-tracks',
  imports: [TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex min-w-0 flex-col gap-1 rounded-(--radius-card) bg-(--bg-surface) p-4' },
  template: `
    <h2 class="text-sm font-semibold text-(--text-muted)">{{ titleKey() | translate }}</h2>
    @if (tracks().length === 0) {
      <p class="py-2 text-sm text-(--text-muted)" data-testid="live-tracks-empty">{{ 'admin.live.noTrack' | translate }}</p>
    } @else {
      <ol class="flex flex-col">
        @for (track of tracks(); track $index) {
          <li class="flex items-center justify-between gap-3 py-2.5 text-sm not-first:border-t" style="border-color:var(--border-medium)" data-testid="live-track">
            <span class="min-w-0">
              <span class="block truncate text-(--text-hi)">{{ track.title }}</span>
              <span class="block truncate text-xs text-(--text-muted)">{{ track.artist }}</span>
            </span>
            <span class="shrink-0 tabular-nums text-(--text-light)">{{ countKey() | translate: { count: number().format(track.count), total: number().format(track.total) } }}</span>
          </li>
        }
      </ol>
    }
  `,
})
export class LiveTracksComponent {
  /** Clé i18n du titre de la liste. */
  readonly titleKey = input.required<string>();
  /** Clé i18n de ce qui est compté (écoutes ratées, votes), avec `count` et `total`. */
  readonly countKey = input.required<string>();
  readonly tracks = input.required<readonly LiveTrackCount[]>();
  readonly lang = input('fr');

  protected readonly number = computed(() => new Intl.NumberFormat(this.lang()));
}
