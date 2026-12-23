import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { BlockTileComponent } from '../../../ui/block-tile/block-tile.component';
import { Yesterday, formatGameDate, gameDayTile } from '../../domain/archive';

/** La hauteur d'une barre trouvée par tout le monde ; une barre à 0 % garde un filet, pour rester une barre. */
const FULL_HEIGHT = 80;
const MIN_HEIGHT = 3;

/**
 * « Hier », au bas de l'accueil : les morceaux du défi de la veille, une barre violette (les joueurs) par morceau à la mesure de ceux qui y ont trouvé l'artiste ou
 * le titre, et le plus dur nommé dans la phrase. « Voir » mène aux réponses du jour. Rien du défi en cours.
 */
@Component({
  selector: 'app-yesterday-card',
  imports: [RouterLink, TranslatePipe, BlockTileComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    <section class="flex flex-col gap-3.5" data-testid="home-yesterday">
      <div class="flex items-center gap-3.5">
        <app-block-tile tone="others" [top]="tile().weekday" [value]="tile().day" [label]="dateLabel()" />
        <div class="min-w-0 flex-1">
          <div class="flex items-center justify-between gap-3">
            <h2 class="min-w-0 font-(--font-display) text-xl font-extrabold leading-tight text-(--text-hi)">{{ 'daily.yesterday.title' | translate }}</h2>
            <a [routerLink]="['/history/daily', day().date]" class="-my-2 flex min-h-11 min-w-11 shrink-0 items-center justify-end gap-1.5 text-[15px] font-bold touch-manipulation text-(--text-light)"
               [attr.aria-label]="'daily.yesterday.see' | translate" data-testid="home-yesterday-see">{{ 'common.see' | translate }} <span aria-hidden="true">›</span></a>
          </div>
          @if (day().hardest; as hardest) {
            <p class="text-sm leading-snug text-(--text-muted)" data-testid="home-yesterday-hardest">{{ 'daily.yesterday.hardest' | translate: { artist: hardest.artist, percent: hardest.foundPercent } }}</p>
          }
        </div>
      </div>
      <ol class="flex items-end gap-2">
        @for (bar of bars(); track bar.position) {
          <li class="min-w-0 flex-1 text-center" data-testid="home-yesterday-track">
            <span class="sr-only">{{ 'daily.yesterday.track' | translate: { artist: bar.artist, title: bar.title, percent: bar.foundPercent } }}</span>
            <span aria-hidden="true">
              <b class="block text-base font-extrabold leading-tight tabular-nums text-(--text-hi)" style="font-family:var(--font-score)">{{ bar.foundPercent }}&nbsp;%</b>
              <span class="mt-1 block rounded-t-md" [style.height.px]="bar.height" style="background:linear-gradient(rgb(var(--rgb-violet) / 0.95), rgb(var(--rgb-violet) / 0.35))"></span>
              <span class="mt-1.5 block truncate text-xs font-semibold text-(--text-light)">{{ bar.artist }}</span>
            </span>
          </li>
        }
      </ol>
    </section>
  `,
})
export class YesterdayCardComponent {
  readonly day = input.required<Yesterday>();
  readonly lang = input<'fr' | 'en'>('fr');

  protected readonly tile = computed(() => gameDayTile(this.day().date, this.lang()));
  protected readonly dateLabel = computed(() => formatGameDate(this.day().date, this.lang(), 'weekday'));
  protected readonly bars = computed(() =>
    this.day().tracks.map(track => ({ ...track, height: Math.max(MIN_HEIGHT, Math.round((track.foundPercent * FULL_HEIGHT) / 100)) })));
}
