import { ChangeDetectionStrategy, Component, ElementRef, afterRenderEffect, computed, inject, input, untracked } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { climb, fillTogether } from '../../../ui/motion/motion';
import { ScoreRow } from '../../domain/group-scores';

/** La ligne du joueur monte une fois les barres remplies, en secondes. */
const BARS_FILLED = 0.7;

/**
 * Le classement d'un groupe au Défi du jour, sans cadre : une ligne par membre, toutes pareilles, pour que chacun se compare aux autres. Rang,
 * pseudo, pour la semaine les jours joués (« 6/7 j »), points (la semaine) ou score (le jour) et, dessous, une barre à la mesure du premier.
 * La ligne du joueur est en orange (le joueur), les barres des autres en violet (les autres joueurs) ; un membre sans partie ferme la liste,
 * sans rang ni barre. À l'ouverture les barres se remplissent, puis la ligne du joueur monte des places gagnées depuis sa dernière visite (`gained`).
 */
@Component({
  selector: 'app-score-list',
  imports: [TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ol class="flex flex-col m-0 p-0 list-none" data-testid="score-list">
      @for (row of view(); track $index) {
        <li class="flex items-center gap-3 min-h-16" data-testid="score-row" [attr.data-me]="row.isMe ? 'true' : null">
          <span class="w-5 shrink-0 text-sm font-bold tabular-nums" data-testid="score-rank"
                [class]="row.isMe ? 'text-(--color-accent-3)' : 'text-(--text-muted)'">{{ row.rank ?? '–' }}</span>
          <span class="flex-1 min-w-0 flex flex-col gap-1.5">
            <span class="flex items-baseline gap-2">
              <span class="min-w-0 truncate text-base font-bold" data-testid="score-pseudo" [class]="row.isMe ? 'text-(--color-accent-3)' : 'text-(--text-hi)'">
                @if (row.isMe) { {{ 'social.ranking.me' | translate }} } @else { {{ row.pseudo }} }
              </span>
              @if (row.days; as days) {
                <span class="shrink-0 text-xs tabular-nums text-(--text-muted)" data-testid="score-days" [attr.data-played]="row.played">
                  <span aria-hidden="true">{{ 'social.scores.daysShort' | translate: { count: row.played, total: days.length } }}</span>
                  <span class="sr-only">{{ (row.played === 1 ? 'social.scores.daysPlayedOne' : 'social.scores.daysPlayed') | translate: { count: row.played, total: days.length } }}</span>
                </span>
              }
              @if (row.value !== null) {
                <span class="ml-auto shrink-0 text-xl font-extrabold leading-tight tabular-nums" style="font-family:var(--font-score)" data-testid="score-value"
                      [class]="row.isMe ? 'text-(--color-accent-3)' : 'text-(--text-hi)'">{{ row.value }}</span>
              } @else {
                <span class="ml-auto shrink-0 text-xs text-(--text-muted)" data-testid="score-unplayed">{{ unplayedKey() | translate }}</span>
              }
            </span>
            @if (row.share !== null) {
              <span class="block h-2.5 rounded-full bg-[rgb(var(--rgb-text)/0.09)]" aria-hidden="true">
                <span class="block h-full rounded-full" data-testid="score-bar" data-motion="group-bar" [style.width.%]="row.share"
                      [class]="row.isMe ? 'bg-(--color-accent-3)' : 'bg-(--color-violet)'"></span>
              </span>
            }
          </span>
        </li>
      }
    </ol>
  `,
})
export class ScoreListComponent {
  readonly rows = input.required<readonly ScoreRow[]>();
  /** La langue des nombres (« 1 380 »). */
  readonly lang = input('fr');
  /** Ce qui remplace la valeur d'un membre qui n'a pas joué (sur la semaine, ou aujourd'hui). */
  readonly unplayedKey = input('social.ranking.unplayed');

  /** Ce que la liste montre (le numéro du groupe) : un autre groupe rejoue l'arrivée, une simple relecture des scores non. */
  readonly subject = input<number | null>(null);
  /** Les places gagnées par le joueur depuis sa dernière visite. */
  readonly gained = input(0);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  constructor() {
    afterRenderEffect(() => {
      this.subject();
      untracked(() => this.arrive());
    });
  }

  private arrive(): void {
    const all = (selector: string) => Array.from(this.host.nativeElement.querySelectorAll<HTMLElement>(selector));
    fillTogether(all('[data-motion="group-bar"]'));
    const rows = all('[data-testid="score-row"]');
    const mine = rows.findIndex(row => row.dataset['me'] === 'true');
    if (mine >= 0 && this.gained() > 0) climb(rows[mine], rows.slice(mine + 1, mine + 1 + this.gained()), BARS_FILLED);
  }

  protected readonly view = computed(() => {
    const numbers = new Intl.NumberFormat(this.lang());
    const best = Math.max(1, ...this.rows().map(row => row.value ?? 0));
    return this.rows().map(row => ({
      ...row,
      value: row.value === null ? null : numbers.format(row.value),
      share: row.value === null ? null : (100 * row.value) / best,
      played: row.days?.filter(Boolean).length ?? 0,
    }));
  });
}
