import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { TranslatePipe } from '@ngx-translate/core';
import { DailyHint, HintError, HintFact, decadeLabel } from '../../domain/hint';
import { SecondsPipe } from '../../../ui/format/seconds.pipe';
import { ButtonComponent } from '../../../ui/button/button.component';

/**
 * La rangée d'aide du défi, sous le lecteur : à gauche l'indice du morceau en cours, à droite les ampoules, le stock **du défi entier** (pas du
 * morceau). Quatre états : pas encore (« Indice dès 1 s », avant le premier seuil), disponible (cadenas et nom du niveau que l'écoute
 * ouvre), pris (le texte de l'indice remplace le bouton), plus d'indice (stock vide). Action sans sens propre : contour neutre, jamais la couleur
 * d'un état juste ou faux. Aucun calcul de règle ici : le serveur tient le niveau et le stock, la rangée ne fait que les montrer.
 */
@Component({
  selector: 'app-hint-bar',
  imports: [TranslatePipe, SecondsPipe, ButtonComponent, NgTemplateOutlet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ng-template #lock>
      <svg class="shrink-0" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <rect x="5" y="11" width="14" height="10" rx="2" /><path d="M8 11V7a4 4 0 0 1 8 0v4" />
      </svg>
    </ng-template>

    <div class="space-y-1.5" aria-live="polite">
      <div class="flex items-center gap-3" data-testid="hint-bar">
        @if (hint(); as taken) {
          <div class="flex-1 min-w-0 flex items-start gap-2 px-3 py-2.5 min-h-11" role="status" data-testid="hint-taken"
            style="background:var(--bg-surface);border:1px solid var(--border-strong);border-radius:var(--radius-button);color:var(--text-hi)">
            <svg class="shrink-0 mt-0.5" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M9 16a5 5 0 1 1 6 0a3.5 3.5 0 0 0 -1 3a2 2 0 0 1 -4 0a3.5 3.5 0 0 0 -1 -3" /><path d="M9.7 17h4.6" />
            </svg>
            <p class="min-w-0 text-[15px] leading-snug">
              @for (fact of taken.facts; track fact.kind; let last = $last) {
                <span data-testid="hint-fact" [attr.data-kind]="fact.kind">{{ factKey(fact) | translate: factParams(fact) }}</span>@if (!last) { <span aria-hidden="true"> · </span> }
              }
            </p>
          </div>
        } @else if (remaining() <= 0) {
          <div class="flex-1 min-w-0 flex items-center gap-2 px-3 min-h-11 text-[15px]" data-testid="hint-exhausted"
            style="background:var(--bg-surface);border:1px dashed var(--border-medium);border-radius:var(--radius-button);color:var(--text-muted)">
            <ng-container *ngTemplateOutlet="lock" />
            <span>{{ 'daily.hint.none' | translate }}</span>
          </div>
        } @else if (levelOffered() === 0) {
          <div class="flex-1 min-w-0 flex items-center gap-2 px-3 min-h-11 text-[15px]" data-testid="hint-locked"
            style="background:var(--bg-surface);border:1px dashed var(--border-medium);border-radius:var(--radius-button);color:var(--text-muted)">
            <ng-container *ngTemplateOutlet="lock" />
            <span>{{ 'daily.hint.fromSeconds' | translate: { seconds: (firstSeconds() ?? 0 | appSeconds) } }}</span>
          </div>
        } @else {
          <button appButton variant="neutral" type="button" class="flex-1 min-w-0 !justify-start gap-2" data-testid="hint-button"
            [disabled]="loading()" [attr.aria-busy]="loading()"
            [attr.aria-label]="'daily.hint.take' | translate: { level: ('daily.hint.level.' + levelOffered() | translate) }" (click)="take.emit()">
            <ng-container *ngTemplateOutlet="lock" />
            <span class="truncate">{{ ('daily.hint.level.' + levelOffered()) | translate }}</span>
          </button>
        }

        <div class="shrink-0 flex flex-col items-center gap-0.5 px-2 py-1.5" data-testid="hint-stock"
          style="background:var(--bg-surface);border-radius:var(--radius-button)"
          [attr.data-remaining]="remaining()" role="img" [attr.aria-label]="'daily.hint.stock' | translate: { remaining: remaining(), total: perChallenge() }">
          <span class="flex gap-1" style="color:var(--text-hi)">
            @for (full of bulbs(); track $index) {
              <svg width="20" height="20" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"
                [attr.fill]="full ? 'currentColor' : 'none'" [style.opacity]="full ? 1 : 0.6" data-testid="hint-bulb" [attr.data-full]="full">
                <path d="M9 16a5 5 0 1 1 6 0a3.5 3.5 0 0 0 -1 3a2 2 0 0 1 -4 0a3.5 3.5 0 0 0 -1 -3" /><path d="M9.7 17h4.6" />
              </svg>
            }
          </span>
          <span class="text-xs leading-none" style="color:var(--text-muted)" aria-hidden="true">{{ 'daily.hint.ofChallenge' | translate }}</span>
        </div>
      </div>

      @if (error(); as failure) {
        <p role="alert" class="text-sm" style="color:var(--text-error)" data-testid="hint-error" [attr.data-error]="failure">
          {{ (failure === 'locked' ? 'errors.daily.hint_locked' : 'errors.common.unexpected') | translate }}
        </p>
      }
    </div>
  `,
})
export class HintBarComponent {
  /** Les indices accordés pour tout le défi : autant d'ampoules. */
  readonly perChallenge = input.required<number>();
  /** Ceux qu'il reste (le serveur tient le compte). */
  readonly remaining = input.required<number>();
  /** Le niveau que l'écoute choisie ouvre (0 : avant le premier seuil) ; nomme le bouton. */
  readonly levelOffered = input.required<number>();
  /** Le premier seuil d'écoute, pour « Indice dès 1 s ». */
  readonly firstSeconds = input<number | null>(null);
  /** L'indice déjà pris sur ce morceau. */
  readonly hint = input<DailyHint | null>(null);
  readonly loading = input(false);
  /** Ce qui a fait échouer la dernière demande, dit sous la rangée. */
  readonly error = input<HintError | null>(null);

  readonly take = output<void>();

  protected readonly bulbs = computed(() => Array.from({ length: this.perChallenge() }, (_, index) => index < this.remaining()));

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
