import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';

/**
 * La bande du bas de la fin d'une Survie (V4), pour qu'un défi d'un autre mode ne soit jamais oublié. **Défi à jouer** : une vraie carte cyan (le
 * temps), « Le défi du jour t'attend · plus que 6 h », qui y mène. **Défi joué** : une ligne discrète, « Défi du jour terminé · prochain dans »
 * et son compte à rebours. Les textes et le lien sont ceux du mode qui porte le défi (`ChallengeStatusSource`), donnés par la page.
 */
@Component({
  selector: 'app-run-challenge-band',
  imports: [RouterLink, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    @if (pending()) {
      <a [routerLink]="link()" data-testid="daily-left" class="flex items-center justify-between gap-3 px-4 py-4 touch-manipulation"
        style="border:1px solid var(--core-cyan);box-shadow:var(--glow-accent-2);background:var(--bg-surface);border-radius:var(--radius-card)">
        <span class="min-w-0">
          <span class="block text-base font-extrabold" style="color:var(--text-hi)">{{ titleKey() | translate }}</span>
          <span class="block text-sm" style="color:var(--color-accent-2)" data-testid="daily-left-time">
            {{ (left().unit === 'hours' ? hoursKey() : minutesKey()) | translate: { n: left().value } }}
          </span>
        </span>
        <span aria-hidden="true" class="text-2xl leading-none" style="color:var(--color-accent-2)">›</span>
      </a>
    } @else if (pending() === false) {
      <p class="flex items-center justify-between gap-3 px-4 py-3 text-sm" data-testid="daily-done-band"
        style="border:1px solid var(--border-medium);background:var(--bg-surface);border-radius:var(--radius-card);color:var(--text-light)">
        <span class="min-w-0">{{ doneKey() | translate }}</span>
        <span class="tabular-nums" style="font-family:var(--font-clock);font-weight:600;font-size:1.05rem;color:var(--color-accent-2)">{{ clock() }}</span>
      </p>
    }
  `,
})
export class RunChallengeBandComponent {
  /** Où mène le défi, et les clés de traduction de son mode (titre, phrase « terminé », « plus que n h » et « plus que n min »). */
  readonly link = input.required<string>();
  readonly titleKey = input.required<string>();
  readonly doneKey = input.required<string>();
  readonly hoursKey = input.required<string>();
  readonly minutesKey = input.required<string>();

  /** Le défi reste à jouer ; `null` : on ne sait pas, rien n'est affiché. */
  readonly pending = input<boolean | null>(null);

  /** Le temps qui reste avant le prochain défi, en phrase (`timeLeft`) et en `hh:mm:ss` (`formatCountdown`), donnés par la page. */
  readonly left = input.required<{ readonly unit: 'hours' | 'minutes'; readonly value: number }>();
  readonly clock = input.required<string>();
}
