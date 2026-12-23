import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { TranslatePipe } from '@ngx-translate/core';
import { RoundHint, HintError, HintFact, decadeLabel } from '../../domain/hint';
import { SecondsPipe } from '../../../ui/format/seconds.pipe';
import { CountryNamePipe } from '../../../ui/format/country-name.pipe';
import { ButtonComponent } from '../../../ui/button/button.component';

/**
 * La rangée d'aide du défi, entre le lecteur et la saisie : à gauche une **pastille** (jamais un champ : auto-largeur, ronde, pas de pointillés),
 * à droite le stock **du défi entier** en texte (« 2 restants »). Quatre états de la pastille : pas encore (« Indice dès 1 s », avant le premier seuil,
 * grisée, rien à toucher), disponible (un bouton « Indice · Décennie » : le nom du niveau que l'écoute choisie ouvre), pris (le texte de l'indice,
 * ampoule allumée) et plus d'indice (stock vide). Action sans sens propre : contour neutre, jamais la couleur d'un état juste ou faux. Aucun calcul de
 * règle ici : le serveur tient le niveau et le stock, la rangée ne fait que les montrer.
 */
@Component({
  selector: 'app-hint-bar',
  imports: [TranslatePipe, SecondsPipe, CountryNamePipe, ButtonComponent, NgTemplateOutlet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  // En bloc, pour que le formulaire mette sa marge entre la pastille et la saisie (un élément personnalisé est en ligne par défaut).
  host: { class: 'block' },
  template: `
    <div class="space-y-1.5" aria-live="polite">
      <div class="flex items-center justify-between gap-3" data-testid="hint-bar">
        @if (hint(); as taken) {
          <div class="inline-flex items-start gap-2 px-3.5 py-2 min-h-9 min-w-0" role="status" data-testid="hint-taken"
            style="background:var(--bg-surface);border:1px solid var(--border-strong);border-radius:var(--radius-card);color:var(--text-hi)">
            <svg class="shrink-0 mt-0.5" width="18" height="18" viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M9 16a5 5 0 1 1 6 0a3.5 3.5 0 0 0 -1 3a2 2 0 0 1 -4 0a3.5 3.5 0 0 0 -1 -3" /><path d="M9.7 17h4.6" />
            </svg>
            <p class="min-w-0 text-[15px] leading-snug">
              @for (fact of taken.facts; track fact.kind; let last = $last) {
                <span data-testid="hint-fact" [attr.data-kind]="fact.kind">{{ factKey(fact) | translate: factParams(fact, fact.kind === 'country' ? (fact.value | appCountry) : '') }}</span>@if (!last) { <span aria-hidden="true"> · </span> }
              }
            </p>
          </div>
        } @else if (remaining() <= 0) {
          <span class="inline-flex items-center gap-2 min-h-9 px-3.5 text-[15px] min-w-0" data-testid="hint-exhausted"
            style="border:1px solid var(--border-medium);border-radius:999px;color:var(--text-muted)">
            <ng-container *ngTemplateOutlet="bulb" />
            <span class="truncate">{{ 'gameplay.hint.none' | translate }}</span>
          </span>
        } @else if (levelOffered() === 0) {
          <span class="inline-flex items-center gap-2 min-h-9 px-3.5 text-[15px] min-w-0" data-testid="hint-locked"
            style="border:1px solid var(--border-medium);border-radius:999px;color:var(--text-muted)">
            <ng-container *ngTemplateOutlet="bulb" />
            <span class="truncate">{{ 'gameplay.hint.fromSeconds' | translate: { seconds: (firstSeconds() ?? 0 | appSeconds) } }}</span>
          </span>
        } @else {
          <!-- La pastille de la DA : un appButton, avec la forme ronde et le texte courant (pas les capitales espacées du bouton plein). -->
          <button appButton variant="secondary" size="sm" type="button"
            class="!min-h-11 lg:!min-h-9 !px-3.5 !gap-2 !rounded-full !text-[15px] !font-normal !normal-case !tracking-normal min-w-0 !justify-start"
            style="font-family:var(--font-body)" data-testid="hint-button" [disabled]="loading()" [attr.aria-busy]="loading()"
            [attr.aria-label]="'gameplay.hint.take' | translate: { level: ('gameplay.hint.level.' + levelOffered() | translate) }" (click)="take.emit()">
            <ng-container *ngTemplateOutlet="bulb" />
            <span class="truncate">{{ 'gameplay.hint.title' | translate }} <span style="color:var(--text-muted)" aria-hidden="true">·</span> {{ ('gameplay.hint.level.' + levelOffered()) | translate }}</span>
          </button>
        }

        <span class="shrink-0 text-[13px]" style="color:var(--text-muted)" data-testid="hint-stock" [attr.data-remaining]="remaining()"
          [hidden]="remaining() <= 0 && !hint()">
          {{ (remaining() === 1 ? 'gameplay.hint.leftOne' : 'gameplay.hint.left') | translate: { count: remaining() } }}
        </span>
      </div>

      @if (error(); as failure) {
        <p role="alert" class="text-sm text-(--text-error)" data-testid="hint-error" [attr.data-error]="failure">
          {{ (failure === 'locked' ? 'errors.daily.hint_locked' : 'errors.common.unexpected') | translate }}
        </p>
      }
    </div>

    <ng-template #bulb>
      <svg class="shrink-0" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="M9 16a5 5 0 1 1 6 0a3.5 3.5 0 0 0 -1 3a2 2 0 0 1 -4 0a3.5 3.5 0 0 0 -1 -3" /><path d="M9.7 17h4.6" />
      </svg>
    </ng-template>
  `,
})
export class HintBarComponent {
  /** Les indices accordés pour tout le défi. */
  readonly perChallenge = input.required<number>();
  /** Ceux qu'il reste (le serveur tient le compte). */
  readonly remaining = input.required<number>();
  /** Le niveau que l'écoute choisie ouvre (0 : avant le premier seuil) ; nomme la pastille. */
  readonly levelOffered = input.required<number>();
  /** Le premier seuil d'écoute, pour « Indice dès 1 s ». */
  readonly firstSeconds = input<number | null>(null);
  /** L'indice déjà pris sur ce morceau. */
  readonly hint = input<RoundHint | null>(null);
  readonly loading = input(false);
  /** Ce qui a fait échouer la dernière demande, dit sous la rangée. */
  readonly error = input<HintError | null>(null);

  readonly take = output<void>();

  protected factKey(fact: HintFact): string {
    return `gameplay.hint.fact.${fact.kind}`;
  }

  protected factParams(fact: HintFact, country: string): Record<string, string | number> {
    if (fact.kind === 'decade') {
      const { year, short } = decadeLabel(fact.value);
      return { year, short };
    }
    return { value: fact.kind === 'country' ? country : fact.value };
  }
}
