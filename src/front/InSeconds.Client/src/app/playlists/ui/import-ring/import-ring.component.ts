import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

const RADIUS = 46;
const LENGTH = 2 * Math.PI * RADIUS;

/** L'anneau cyan d'une préparation : il se remplit avec `ratio` (0 à 1), ou tourne quand il n'y a rien à mesurer (`null`). Décoratif : le texte à côté dit où on en est. */
@Component({
  selector: 'app-import-ring',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block', 'aria-hidden': 'true' },
  template: `
    <svg viewBox="0 0 100 100" class="block size-full -rotate-90" [class.motion-safe:animate-spin]="ratio() === null" fill="none" stroke-width="7" stroke-linecap="round">
      <circle cx="50" cy="50" r="46" stroke="var(--border-neutral)" />
      <circle cx="50" cy="50" r="46" stroke="var(--color-accent-2)" [attr.stroke-dasharray]="dash()" data-testid="import-ring-value" />
    </svg>
  `,
})
export class ImportRingComponent {
  readonly ratio = input<number | null>(null);
  protected readonly dash = computed(() => `${(this.ratio() ?? 0.25) * LENGTH} ${LENGTH}`);
}
