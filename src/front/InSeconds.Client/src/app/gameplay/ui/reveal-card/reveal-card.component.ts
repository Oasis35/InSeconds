import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { RoundResult, foundSomething } from '../../domain/round-result';
import { GuessTimeChartComponent } from '../guess-time-chart/guess-time-chart.component';
import { MembraneComponent } from '../membrane/membrane.component';

/**
 * La révélation, sans cadre (posée sur le fond) : la pochette (qui danse avec les basses de l'extrait rejoué, comme le bouton du lecteur),
 * entourée de la couleur du verdict, à côté de l'artiste puis du titre, sur deux lignes, chacun précédé d'un petit ✓ vert ou ✕ rouge (le
 * nom du morceau reste en texte neutre ; « trouvé » ou « raté » en plus pour les lecteurs d'écran) ; puis les points du mode dans
 * `[roundScore]` et le graphique « en combien de temps les autres ont trouvé », en barres larges. Le bouton « suite » du mode
 * (`[roundNext]`) est dessous. Rien qui identifie le morceau n'arrive avant la réponse : la carte n'existe qu'à la révélation.
 */
@Component({
  selector: 'app-reveal-card',
  imports: [TranslatePipe, GuessTimeChartComponent, MembraneComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="flex flex-col items-stretch gap-6 text-left" data-testid="reveal">
      <div class="flex flex-col gap-4 px-4" data-testid="reveal-tile">
        <div class="flex items-center gap-3.5 min-w-0">
          @if (result().coverUrl; as cover) {
            <app-membrane class="shrink-0 m-[3px]" [level]="bass()">
              <img [src]="cover" [alt]="'gameplay.reveal.coverAlt' | translate" class="block w-16 h-16 min-[375px]:w-21 min-[375px]:h-21 object-cover rounded-full"
                [style.box-shadow]="'0 0 0 3px ' + ring()" />
            </app-membrane>
          }
          <p class="m-0 min-w-0 flex-1 leading-tight line-clamp-4 [overflow-wrap:anywhere]" [attr.title]="result().correctArtist + ' - ' + result().correctTitle" data-testid="reveal-answer">
            <span class="block pl-6 -indent-6 text-2xl font-extrabold text-(--text-hi)" style="font-family:var(--font-display)">
              <span class="inline-block w-4 mr-2 indent-0 text-center text-sm align-middle" aria-hidden="true" [style.color]="result().artistCorrect ? 'var(--color-success)' : 'var(--color-fail)'">{{ result().artistCorrect ? '✓' : '✕' }}</span>{{ result().correctArtist }}<span class="sr-only"> ({{ (result().artistCorrect ? 'gameplay.reveal.found' : 'gameplay.reveal.missed') | translate }})</span>
            </span>
            <span class="block pl-6 -indent-6 text-[17px] mt-1.5 text-(--text-light)">
              <span class="inline-block w-4 mr-2 indent-0 text-center text-sm align-middle" aria-hidden="true" [style.color]="result().titleCorrect ? 'var(--color-success)' : 'var(--color-fail)'">{{ result().titleCorrect ? '✓' : '✕' }}</span>{{ result().correctTitle }}<span class="sr-only"> ({{ (result().titleCorrect ? 'gameplay.reveal.found' : 'gameplay.reveal.missed') | translate }})</span>
            </span>
          </p>
        </div>

        <ng-content select="[roundScore]" />

        @if (showStats()) {
          <div class="w-full">
            <app-guess-time-chart [distribution]="result().distribution" [notFoundCount]="result().notFoundCount"
              [highlightDuration]="found() ? result().listenedSeconds : null" [highlightNotFound]="!found()" [wide]="true" />
          </div>
        }
      </div>

      <ng-content select="[roundNext]" />
    </div>
  `,
})
export class RevealCardComponent {
  readonly result = input.required<RoundResult>();
  /** L'énergie des basses de l'extrait rejoué, de 0 à 1. */
  readonly bass = input(0);
  /** L'histogramme des autres joueurs : un mode qui n'en a pas le retire. */
  readonly showStats = input(true);
  protected readonly found = computed(() => foundSomething(this.result()));
  /** Le tour de la pochette : vert si tout est trouvé, rouge si rien, neutre sinon. */
  protected readonly ring = computed(() => {
    const { artistCorrect, titleCorrect } = this.result();
    if (artistCorrect && titleCorrect) return 'var(--color-success)';
    return this.found() ? 'var(--border-neutral)' : 'var(--color-fail)';
  });
}
