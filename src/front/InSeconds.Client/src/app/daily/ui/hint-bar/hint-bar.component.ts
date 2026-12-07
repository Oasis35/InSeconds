import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { DailyHint, HintError, HintFact, decadeLabel } from '../../domain/hint';

/**
 * Ce que dit l'indice pris, sous la carte du lecteur et au-dessus de la saisie : une pastille avec le texte de l'indice (décennie, initiales de
 * l'artiste, du titre), et, sous elle, la raison d'une demande qui n'a rien donné. Rien d'affiché tant qu'aucun indice n'est pris. Le bouton qui le
 * demande est celui du coin de la carte (`HintButtonComponent`). Contour neutre : l'indice n'a pas de sens propre. Aucun calcul de règle ici.
 */
@Component({
  selector: 'app-hint-bar',
  imports: [TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  // Vide, la rangée ne prend pas la marge que le formulaire met entre ses éléments.
  host: { class: 'block', '[class.mb-0]': '!hint() && !error()' },
  template: `
    <div class="space-y-1.5" aria-live="polite" data-testid="hint-bar">
      @if (hint(); as taken) {
        <div class="inline-flex items-start gap-2 px-3.5 py-2 min-h-[38px] max-w-full" role="status" data-testid="hint-taken"
          style="background:var(--bg-surface);border:1px solid var(--border-strong);border-radius:var(--radius-card);color:var(--text-hi)">
          <svg class="shrink-0 mt-0.5" width="18" height="18" viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M9 16a5 5 0 1 1 6 0a3.5 3.5 0 0 0 -1 3a2 2 0 0 1 -4 0a3.5 3.5 0 0 0 -1 -3" /><path d="M9.7 17h4.6" />
          </svg>
          <p class="min-w-0 text-[15px] leading-snug">
            @for (fact of taken.facts; track fact.kind; let last = $last) {
              <span data-testid="hint-fact" [attr.data-kind]="fact.kind">{{ factKey(fact) | translate: factParams(fact) }}</span>@if (!last) { <span aria-hidden="true"> · </span> }
            }
          </p>
        </div>
      }

      @if (error(); as failure) {
        <p role="alert" class="text-sm" style="color:var(--text-error)" data-testid="hint-error" [attr.data-error]="failure">
          {{ (failure === 'locked' ? 'errors.daily.hint_locked' : 'errors.common.unexpected') | translate }}
        </p>
      }
    </div>
  `,
})
export class HintBarComponent {
  /** L'indice déjà pris sur ce morceau. */
  readonly hint = input<DailyHint | null>(null);
  /** Ce qui a fait échouer la dernière demande, dit sous la pastille. */
  readonly error = input<HintError | null>(null);

  protected factKey(fact: HintFact): string {
    return `daily.hint.fact.${fact.kind}`;
  }

  protected factParams(fact: HintFact): Record<string, string | number> {
    if (fact.kind === 'decade') {
      const { year, short } = decadeLabel(fact.value);
      return { year, short };
    }
    return { value: fact.value };
  }
}
