import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';

/** Un chiffre d'une carte, avec ce qu'il compte dessous. */
export interface CardFigure {
  readonly id: string;
  /** `null` : inconnu, un tiret prend sa place. */
  readonly value: number | null;
  /** Clé i18n de ce qui est compté, au pluriel ; la même suivie de `One` au singulier (zéro compris, en français). */
  readonly labelKey: string;
  /** Une couleur qui a un sens (`var(--…)`), sinon celle du texte. */
  readonly color?: string;
}

/**
 * Une carte d'une page de l'admin (un joueur, une playlist) : un titre, trois chiffres au plus, et « Détail » qui ouvre la feuille de détail. Ce qui est projeté se
 * lit sous les chiffres (ou à leur place, sans aucun). La carte dont la feuille est ouverte porte un liseré. Le composant n'appelle rien : il émet, la page ouvre.
 */
@Component({
  selector: 'app-figures-card',
  imports: [TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex min-w-0 flex-col gap-2 rounded-(--radius-card) border bg-(--bg-surface) px-4 pb-4 pt-1', '[style.border-color]': "open() || active() ? 'var(--text-hi)' : 'var(--border-medium)'" },
  template: `
    <div class="flex min-h-11 items-center justify-between gap-3">
      <h2 class="min-w-0 text-sm font-semibold text-(--text-hi)">{{ titleKey() | translate }}</h2>
      @if (detail()) {
        <button type="button" class="-mr-2 inline-flex min-h-11 shrink-0 cursor-pointer items-center px-2 text-sm text-(--color-accent-2) hover:underline"
          [attr.aria-label]="('admin.detail.open' | translate) + ' : ' + (titleKey() | translate)" [attr.aria-pressed]="open()" (click)="opened.emit()" data-testid="open-detail">{{ 'admin.detail.open' | translate }} ›</button>
      }
    </div>
    @if (errorKey(); as key) {
      <p class="text-sm text-(--text-error)" role="alert" data-testid="figures-error">{{ key | translate }}</p>
    } @else if (shown().length > 0) {
      <dl class="m-0 grid grid-cols-3 gap-3">
        @for (figure of shown(); track figure.id) {
          <div class="flex min-w-0 flex-col-reverse justify-end" [attr.data-testid]="'figure-' + figure.id">
            <dt class="text-xs text-(--text-light)">{{ figure.labelKey | translate }}</dt>
            <dd class="m-0 text-2xl font-bold leading-tight tabular-nums" [style.color]="figure.color ?? 'var(--text-hi)'">{{ figure.text }}</dd>
          </div>
        }
      </dl>
    }
    <ng-content />
  `,
})
export class FiguresCardComponent {
  /** Clé i18n du titre. */
  readonly titleKey = input.required<string>();
  readonly figures = input<readonly CardFigure[]>([]);
  readonly lang = input('fr');
  /** Il y a plus à voir : le bouton « Détail » est montré. */
  readonly detail = input(true);
  /** La feuille de cette carte est ouverte. */
  readonly open = input(false);
  /** Une autre liste de cette carte est ouverte (par un lien projeté) : le liseré, sans que « Détail » soit pressé. */
  readonly active = input(false);
  /** Clé i18n de l'échec de lecture : il prend la place des chiffres. */
  readonly errorKey = input<string | null>(null);
  readonly opened = output();

  protected readonly shown = computed(() => {
    const number = new Intl.NumberFormat(this.lang());
    const plural = new Intl.PluralRules(this.lang());
    return this.figures().map(f => ({ ...f, labelKey: f.value !== null && plural.select(f.value) === 'one' ? `${f.labelKey}One` : f.labelKey, text: f.value === null ? '-' : number.format(f.value) }));
  });
}
