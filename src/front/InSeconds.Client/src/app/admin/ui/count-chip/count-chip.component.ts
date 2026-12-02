import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/**
 * La pastille-compteur d'un écran de l'admin : « Testeurs · 24 ». Un compteur est un filtre : un bouton `aria-pressed` dont l'état actif se
 * voit (fond et filet), 44 px sur téléphone. Se pose sur un vrai `<button type="button" appCountChip [active]="…" (click)="…">`.
 */
@Component({
  selector: 'button[appCountChip]',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: '<ng-content />',
  host: {
    class: 'text-xs px-2.5 py-1 min-h-11 lg:min-h-8 rounded-(--radius-button) transition-colors cursor-pointer hover:text-(--text-hi)',
    '[attr.aria-pressed]': 'active()',
    '[style.background]': "active() ? 'var(--bg-inactive)' : null",
    '[style.color]': "active() ? 'var(--text-hi)' : 'var(--text-light)'",
    '[style.border]': "active() ? '1px solid var(--border-strong)' : '1px solid var(--border-neutral)'",
  },
})
export class CountChipComponent {
  /** Le filtre que pose cette pastille est en cours. */
  readonly active = input(false);
}
