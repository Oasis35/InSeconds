import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { formatOrdinal } from '../../../ui/format/ordinal';
import { avatarOf, initialOf } from '../../domain/group';
import { ScoreRow } from '../../domain/group-scores';

/** Sous le podium, le rang s'écrit en ordinal (« 2e ») ; dans les lignes, le chiffre seul ; sans rang, un tiret. */
function placeOf(rank: number | null, onPodium: boolean, lang: 'fr' | 'en'): string {
  if (rank === null) return '–';
  return onPodium ? formatOrdinal(rank, lang) : `${rank}`;
}

/**
 * Le classement d'un groupe au Défi du jour, sans cadre. Avec au moins deux joueurs classés, les trois premiers forment un podium (le 1er au
 * milieu et en grand) ; les autres suivent en lignes : rang, pastille, pseudo, points (la semaine) ou score (le jour) et, pour la semaine,
 * un trait par jour, allumé les jours joués (le plus ancien à gauche, le jour en cours à droite). La ligne du joueur est en orange (le
 * joueur), celles des autres en violet (les autres joueurs) ; un membre sans partie ferme la liste, sans rang. L'ordre du document reste
 * celui du classement : seule la grille place le 2e à gauche du 1er.
 */
@Component({
  selector: 'app-score-list',
  imports: [TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ol class="grid grid-cols-3 items-end gap-x-2 gap-y-4 m-0 p-0 list-none" data-testid="score-list">
      @for (row of view(); track $index) {
        <li data-testid="score-row" [attr.data-me]="row.isMe ? 'true' : null" [attr.data-podium]="row.podium"
            [class]="row.podium ? 'row-start-1 min-w-0 flex flex-col items-center gap-1 text-center ' + columns[row.podium - 1] : 'col-span-3 flex items-center gap-3 min-h-14'">
          <span class="tabular-nums shrink-0" [class]="row.podium ? 'order-last text-sm' : 'w-5 text-sm font-bold'"
                [style.color]="row.isMe ? 'var(--color-accent-3)' : 'var(--text-muted)'" data-testid="score-rank">{{ row.place }}</span>
          <span class="flex items-center justify-center shrink-0 rounded-full font-extrabold" aria-hidden="true"
                [class]="row.podium === 1 ? 'w-24 h-24 text-4xl' : row.podium ? 'w-16 h-16 text-2xl' : 'w-12 h-12 text-lg'"
                style="font-family:var(--font-display)"
                [style.background]="row.isMe ? 'var(--color-accent-3)' : 'var(--avatar-' + row.avatar + ')'"
                [style.color]="row.isMe ? 'var(--bg-page)' : 'var(--text-hi)'">{{ row.initial }}</span>
          <span [class]="row.podium ? 'w-full min-w-0 flex flex-col items-center gap-1' : 'flex-1 min-w-0 flex flex-col gap-1.5'">
            <span [class]="row.podium ? 'w-full min-w-0 flex flex-col items-center' : 'flex items-baseline justify-between gap-3'">
              <span class="truncate max-w-full text-base font-bold" [style.color]="row.isMe ? 'var(--color-accent-3)' : 'var(--text-hi)'" data-testid="score-pseudo">
                @if (row.isMe) { {{ 'social.ranking.me' | translate }} } @else { {{ row.pseudo }} }
              </span>
              @if (row.value !== null) {
                <span class="shrink-0 font-extrabold leading-tight tabular-nums" [class]="row.podium === 1 ? 'text-3xl' : row.podium ? 'text-xl' : 'text-2xl'"
                      style="font-family:var(--font-score)" [style.color]="row.isMe ? 'var(--color-accent-3)' : 'var(--color-violet)'" data-testid="score-value">{{ row.value }}</span>
              } @else {
                <span class="shrink-0 text-xs text-(--text-muted)" data-testid="score-unplayed">{{ unplayedKey() | translate }}</span>
              }
            </span>
            @if (row.days; as days) {
              <span class="flex gap-[3px]" [class]="row.podium ? 'w-16' : 'w-full'" role="img" data-testid="score-days" [attr.data-played]="row.played"
                    [attr.aria-label]="(row.played === 1 ? 'social.scores.daysPlayedOne' : 'social.scores.daysPlayed') | translate: { count: row.played, total: days.length }">
                @for (played of days; track $index) {
                  <span class="flex-1 rounded-xs" [class]="row.podium ? 'h-1.5' : 'h-2.5'" aria-hidden="true" data-testid="score-day" [attr.data-on]="played ? 'true' : null"
                        [style.background]="played ? (row.isMe ? 'var(--color-accent-3)' : 'var(--color-violet)') : 'rgb(var(--rgb-text) / 0.09)'"></span>
                }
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

  /** La colonne de la grille du 1er (au milieu), du 2e (à gauche) et du 3e (à droite). */
  protected readonly columns = ['col-start-2', 'col-start-1', 'col-start-3'];

  protected readonly view = computed(() => {
    const numbers = new Intl.NumberFormat(this.lang());
    const lang = this.lang() === 'en' ? 'en' : 'fr';
    // Un podium seulement s'il y a au moins deux joueurs classés : les lignes arrivent dans l'ordre du classement.
    const podium = this.rows().filter(row => row.rank !== null).length >= 2;
    return this.rows().map((row, index) => ({
      ...row,
      podium: podium && index < 3 && row.rank !== null ? index + 1 : null,
      place: placeOf(row.rank, podium && index < 3, lang),
      initial: initialOf(row.pseudo),
      avatar: avatarOf(row.pseudo),
      value: row.value === null ? null : numbers.format(row.value),
      played: row.days?.filter(Boolean).length ?? 0,
    }));
  });
}
