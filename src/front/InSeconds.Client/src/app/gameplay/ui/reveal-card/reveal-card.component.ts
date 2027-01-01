import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, afterNextRender, computed, inject, input } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { vibrate } from '../../../ui/motion/haptics';
import { revealAnswer } from '../../../ui/motion/motion';
import { RoundResult, foundSomething } from '../../domain/round-result';
import { GuessTimeChartComponent } from '../guess-time-chart/guess-time-chart.component';
import { MembraneComponent } from '../membrane/membrane.component';

/**
 * La révélation, sans cadre (posée sur le fond) : la pochette (qui danse avec les basses de l'extrait rejoué, comme le bouton du lecteur),
 * entourée de la couleur du verdict, à côté de l'artiste puis du titre, sur deux lignes, chacun précédé d'un petit ✓ vert ou ✕ rouge (le
 * nom du morceau reste en texte neutre ; « trouvé » ou « raté » en plus pour les lecteurs d'écran) ; puis les points du mode dans
 * `[roundScore]` et le graphique « en combien de temps les autres ont trouvé », en barres larges. Le bouton « suite » du mode
 * (`[roundNext]`) est dessous. Rien qui identifie le morceau n'arrive avant la réponse : la carte n'existe qu'à la révélation.
 * Le disque du lecteur se retourne et devient la pochette, qui réagit au résultat (`revealAnswer`) ; tout est en place et utilisable dès l'affichage.
 */
@Component({
  selector: 'app-reveal-card',
  imports: [NgTemplateOutlet, TranslatePipe, GuessTimeChartComponent, MembraneComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="flex flex-col items-stretch gap-6 text-left" data-testid="reveal">
      <div class="flex flex-col gap-4 px-4" data-testid="reveal-tile" data-motion="reveal">
        <div class="flex items-center gap-3.5 min-w-0">
          @if (result().coverUrl; as cover) {
            <app-membrane class="z-10 shrink-0 m-[3px]" [level]="bass()" data-motion="cover">
              @if (verdict() === 'all') {
                <span data-motion="ring" aria-hidden="true" class="absolute inset-0 rounded-full opacity-0 pointer-events-none" style="border:2px solid var(--color-success)"></span>
                <span data-motion="ring" aria-hidden="true" class="absolute inset-0 rounded-full opacity-0 pointer-events-none" style="border:2px solid var(--color-success)"></span>
              }
              <img [src]="cover" [alt]="'gameplay.reveal.coverAlt' | translate" class="block w-16 h-16 min-[375px]:w-21 min-[375px]:h-21 object-cover rounded-full"
                [style.box-shadow]="'0 0 0 3px ' + ring()" />
              <!-- Le disque du lecteur, dont la pochette est le verso : visible le temps du vol seulement. -->
              <span data-motion="disc" aria-hidden="true" class="absolute -inset-[3px] rounded-full opacity-0 pointer-events-none" style="background:var(--fill-primary);border:1.5px solid var(--core-orange)"></span>
            </app-membrane>
          }
          <p class="m-0 min-w-0 flex-1 leading-tight line-clamp-4 [overflow-wrap:anywhere]" [attr.title]="result().correctArtist + ' - ' + result().correctTitle" data-testid="reveal-answer">
            <span data-motion="answer-line" class="block pl-6 -indent-6 text-2xl font-extrabold text-(--text-hi)" style="font-family:var(--font-display)">
              <ng-container *ngTemplateOutlet="mark; context: { found: result().artistCorrect }" />{{ result().correctArtist }}<span class="sr-only"> ({{ (result().artistCorrect ? 'gameplay.reveal.found' : 'gameplay.reveal.missed') | translate }})</span>
            </span>
            <span data-motion="answer-line" class="block pl-6 -indent-6 text-[17px] mt-1.5 text-(--text-light)">
              <ng-container *ngTemplateOutlet="mark; context: { found: result().titleCorrect }" />{{ result().correctTitle }}<span class="sr-only"> ({{ (result().titleCorrect ? 'gameplay.reveal.found' : 'gameplay.reveal.missed') | translate }})</span>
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

    <!-- Le ✓ vert ou le ✕ rouge, en tracés (ils se dessinent à l'arrivée) ; le mot pour les lecteurs d'écran suit le nom. -->
    <ng-template #mark let-found="found">
      <svg class="inline-block w-4 h-4 mr-2 align-middle" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"
        aria-hidden="true" [attr.data-mark]="found ? 'found' : 'missed'" [style.color]="found ? 'var(--color-success)' : 'var(--color-fail)'">
        @if (found) {
          <path data-motion="mark" pathLength="1" d="M2.5 8.5l3.5 3.5 7.5-8" />
        } @else {
          <path data-motion="mark" pathLength="1" d="M3.5 3.5l9 9" />
          <path data-motion="mark" pathLength="1" d="M12.5 3.5l-9 9" />
        }
      </svg>
    </ng-template>
  `,
})
export class RevealCardComponent {
  readonly result = input.required<RoundResult>();
  /** L'énergie des basses de l'extrait rejoué, de 0 à 1. */
  readonly bass = input(0);
  /** L'histogramme des autres joueurs : un mode qui n'en a pas le retire. */
  readonly showStats = input(true);
  /** La place du bouton du lecteur à l'écran juste avant la révélation : la pochette en part. `null` : elle se pose sur place. */
  readonly from = input<DOMRect | null>(null);
  protected readonly found = computed(() => foundSomething(this.result()));
  protected readonly verdict = computed(() => {
    const { artistCorrect, titleCorrect } = this.result();
    if (artistCorrect && titleCorrect) return 'all';
    return this.found() ? 'half' : 'none';
  });
  /** Le tour de la pochette : vert si tout est trouvé, rouge si rien, neutre sinon. */
  protected readonly ring = computed(() =>
    ({ all: 'var(--color-success)', half: 'var(--border-neutral)', none: 'var(--color-fail)' })[this.verdict()]);

  constructor() {
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => {
      const all = <T extends Element>(name: string) => Array.from(host.querySelectorAll<T>(`[data-motion="${name}"]`));
      const stop = revealAnswer({
        cover: all<HTMLElement>('cover')[0] ?? null, disc: all<HTMLElement>('disc')[0] ?? null, from: this.from(),
        lines: all('answer-line'), marks: all('mark'), bars: all('chart-bar'), rings: all('ring'), found: this.verdict(),
      });
      destroyRef.onDestroy(stop);
      vibrate(({ all: 'success', half: 'light', none: 'miss' } as const)[this.verdict()]);
    });
  }
}
