import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

/** Le temps du train : un anneau cyan qui se vide autour des secondes qui restent. */
@Component({
  selector: 'app-live-clock',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block shrink-0 rounded-full', role: 'timer', '[style.width.px]': 'size()', '[style.height.px]': 'size()', '[style.background]': 'ring()' },
  template: `
    <span class="flex h-full items-center justify-center font-semibold tabular-nums text-(--color-accent-2)" style="font-family:var(--font-clock)"
      [style.font-size.px]="fontSize()">{{ shown() }}</span>
  `,
})
export class LiveClockComponent {
  readonly seconds = input.required<number>();
  /** La durée qui remplit l'anneau. */
  readonly total = input.required<number>();
  readonly size = input(52);

  protected readonly shown = computed(() => Math.ceil(this.seconds()));
  protected readonly fontSize = computed(() => Math.round(this.size() * 0.36));
  protected readonly ring = computed(() => {
    const width = this.size() > 80 ? 6 : 4;
    const share = Math.min(100, (100 * this.seconds()) / Math.max(1, this.total()));
    return `radial-gradient(closest-side, var(--bg-page) calc(100% - ${width}px), transparent calc(100% - ${width - 0.5}px)), conic-gradient(var(--color-accent-2) ${share}%, rgb(var(--rgb-text) / 0.13) 0)`;
  });
}
