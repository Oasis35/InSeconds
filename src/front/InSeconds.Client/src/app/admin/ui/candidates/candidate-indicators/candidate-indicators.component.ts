import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { CompactPipe } from '../../../../ui/format/compact.pipe';
import { Candidate, DataSource, isInVote, sourcesWithData, voteTotal } from '../../../domain/candidates';

/** La colonne de chaque source sur PC (une classe complète : Tailwind ne devine pas un nom de classe construit). */
const COLUMN_OF: Readonly<Record<DataSource, string>> = {
  contributors: 'items-baseline @min-[40rem]:col-start-1',
  players: 'items-baseline @min-[40rem]:col-start-2',
  deezer:
    'items-start @min-[40rem]:col-start-3 not-first:mt-2 not-first:-mx-2 not-first:px-2 not-first:py-2 not-first:rounded-lg not-first:bg-[rgb(var(--rgb-violet)/0.14)] ' +
    '@min-[40rem]:not-first:m-0 @min-[40rem]:not-first:p-0 @min-[40rem]:not-first:rounded-none @min-[40rem]:not-first:bg-transparent',
};

/**
 * La bande d'indicateurs d'une carte du sas : **une ligne par source** (Contributeurs, Joueurs, puis les sources externes : Deezer), le nom de la
 * source à gauche, ses indicateurs à droite. Une source sans donnée n'a pas de ligne : ni tiret ni « 0 ». Ce qui vient de nos propres joueurs (le
 * taux « Trouvé » de l'artiste au pool) et des contributeurs est en violet, la couleur des autres joueurs ; Deezer reste neutre et se reconnaît à son
 * logo officiel (blanc, non modifié) ; sur un téléphone, sa ligne est un bloc à fond violet léger (14 %) qui la sépare des lignes de nos joueurs. Une source de plus (YouTube, Claude…) sera une ligne de plus.
 *
 * Repliée, une ligne ne montre que ses indicateurs principaux (vote, taux, rang et fans) ; au toucher de la bande, chaque ligne ajoute ses détails
 * (barre et totaux du vote, proposant, réponses derrière le taux, année et playlists suivies). La bande est un seul bouton de 44 px. Sur un téléphone
 * les lignes s'empilent ; dans une colonne de 40 rem ou plus (PC), elles se placent côte à côte, en colonnes alignées d'une carte à l'autre : une
 * source sans donnée laisse sa colonne vide.
 */
@Component({
  selector: 'app-candidate-indicators',
  imports: [TranslatePipe, CompactPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block @container' },
  template: `
    <button type="button" class="w-full min-h-11 py-1 px-2 flex items-start justify-between gap-2 text-left" style="border-top:1px solid var(--text-sep)"
      [attr.aria-expanded]="open()" (click)="toggled.emit()" data-testid="candidate-indicators">
      <span class="flex-1 min-w-0 flex flex-col py-1.5 @min-[40rem]:grid @min-[40rem]:grid-cols-[190px_165px_minmax(235px,1fr)] @min-[40rem]:gap-x-3">
        @for (source of sources(); track source) {
          <span class="grid grid-cols-[5.5rem_1fr] gap-x-1.5 py-0.5 @min-[40rem]:py-0" [class]="column(source)" [attr.data-testid]="'candidate-data-' + source">
            @if (source === 'deezer') {
              <img src="logos/deezer.svg" alt="Deezer" class="block h-[22px] w-auto max-w-full" data-testid="source-logo-deezer" />
            } @else {
              <span class="text-xs" style="color:var(--color-violet)">{{ 'admin.candidates.dataSource.' + source | translate }}</span>
            }
            <span class="min-w-0 flex flex-col gap-0.5">
              <span class="flex flex-wrap gap-x-2.5 gap-y-0.5 min-h-5" [class]="source === 'deezer' ? 'flex-nowrap items-center min-h-[22px]' : ''">
                @switch (source) {
                  @case ('contributors') {
                    @if (inVote()) {
                      <span class="inline-flex items-baseline gap-1.5 whitespace-nowrap" data-testid="candidate-vote-summary">
                        <span class="text-xs" style="color:var(--text-muted)">{{ 'admin.candidates.indicator.vote' | translate }}</span>
                        @if (candidate().voteResultReady) {
                          <span class="text-sm tabular-nums" style="color:var(--text-hi)">{{ 'admin.candidates.indicator.voteYes' | translate: { yes: candidate().votes.yes, total: total() } }}</span>
                        } @else {
                          <span class="text-sm tabular-nums" style="color:var(--text-muted)">{{ 'admin.candidates.indicator.voteFew' | translate: { count: total() } }}</span>
                        }
                      </span>
                    }
                  }
                  @case ('players') {
                    <span class="inline-flex items-baseline gap-1.5 whitespace-nowrap" [title]="'admin.candidates.indicator.foundTitle' | translate" data-testid="candidate-found">
                      <span class="text-xs" style="color:var(--text-muted)">{{ 'admin.candidates.indicator.found' | translate }}</span>
                      <span class="text-sm tabular-nums" style="color:var(--color-violet)">{{ 'admin.candidates.indicator.percent' | translate: { value: candidate().artistFoundPercent } }}</span>
                    </span>
                  }
                  @case ('deezer') {
                    @if (candidate().rank !== null) {
                      <span class="inline-flex items-baseline gap-1.5 whitespace-nowrap" data-testid="candidate-rank">
                        <span class="text-xs" style="color:var(--text-muted)">{{ 'admin.candidates.indicator.rank' | translate }}</span>
                        <span class="text-sm tabular-nums" style="color:var(--text-hi)">{{ candidate().rank! | appCompact }}</span>
                      </span>
                    }
                    @if (candidate().artistFans !== null) {
                      <span class="inline-flex items-baseline gap-1.5 whitespace-nowrap" data-testid="candidate-fans">
                        <span class="text-xs" style="color:var(--text-muted)">{{ 'admin.candidates.indicator.fans' | translate }}</span>
                        <span class="text-sm tabular-nums" style="color:var(--text-hi)">{{ candidate().artistFans! | appCompact }}</span>
                      </span>
                    }
                  }
                }
              </span>
              @if (open()) {
                @switch (source) {
                  @case ('contributors') {
                    <span class="flex flex-col gap-1">
                      @if (inVote()) {
                        <span class="flex flex-col gap-1" data-testid="candidate-votes" [attr.data-ready]="candidate().voteResultReady ? 'true' : 'false'">
                          @if (total() > 0) {
                            <span class="flex h-1.5 rounded-full overflow-hidden" style="background:var(--bg-inactive)" aria-hidden="true" [style.opacity]="candidate().voteResultReady ? 1 : 0.45">
                              <span [style.flex-grow]="candidate().votes.yes" style="background:var(--color-success)"></span>
                              <span [style.flex-grow]="candidate().votes.no" style="background:var(--color-fail)"></span>
                              <span [style.flex-grow]="candidate().votes.unknown" style="background:var(--text-slate)"></span>
                            </span>
                          }
                          <span class="text-xs tabular-nums" [style.color]="candidate().voteResultReady ? 'var(--text-hi)' : 'var(--text-muted)'" data-testid="candidate-vote-totals">{{
                            'admin.candidates.voteTotals' | translate: { yes: candidate().votes.yes, no: candidate().votes.no, unknown: candidate().votes.unknown } }}</span>
                          @if (!candidate().voteResultReady) {
                            <span class="text-xs" style="color:var(--text-muted)" data-testid="candidate-vote-few">{{ 'admin.candidates.voteTooFew' | translate: { count: total() } }}</span>
                          }
                        </span>
                      }
                      @if (candidate().proposalCount > 0) {
                        <span class="text-xs" style="color:var(--text-muted)" data-testid="candidate-proposals">{{
                          (candidate().proposedBy ? 'admin.candidates.indicator.proposedByFirst' : 'admin.candidates.indicator.proposedByCount') | translate: { count: candidate().proposalCount, pseudo: candidate().proposedBy } }}</span>
                      }
                    </span>
                  }
                  @case ('players') {
                    <span class="text-xs" style="color:var(--text-muted)" data-testid="candidate-found-detail">{{
                      'admin.candidates.indicator.foundDetail' | translate: { answers: candidate().artistAnswerCount, tracks: candidate().artistPoolTrackCount } }}</span>
                  }
                  @case ('deezer') {
                    <span class="text-xs" style="color:var(--text-muted)" data-testid="candidate-deezer-detail">
                      @if (candidate().releaseYear !== null) {
                        <span data-testid="candidate-year">{{ 'admin.candidates.indicator.year' | translate: { year: candidate().releaseYear } }}</span>
                      }
                      @if (candidate().releaseYear !== null && candidate().playlistCount !== null) { · }
                      @if (candidate().playlistCount !== null) {
                        <span data-testid="candidate-playlists">{{ 'admin.candidates.indicator.playlists' | translate: { count: candidate().playlistCount } }}</span>
                      }
                    </span>
                  }
                }
              }
            </span>
          </span>
        } @empty {
          <span class="text-xs py-0.5" style="color:var(--text-muted)">{{ 'admin.candidates.indicator.details' | translate }}</span>
        }
      </span>
      <span class="shrink-0 w-6 h-11 inline-flex items-center justify-center text-sm" style="color:var(--text-muted)" aria-hidden="true">{{ open() ? '▴' : '▾' }}</span>
    </button>
  `,
})
export class CandidateIndicatorsComponent {
  readonly candidate = input.required<Candidate>();
  /** La bande est dépliée : chaque ligne ajoute ses détails. */
  readonly open = input(false);
  /** Le toucher de la bande : replier ou déplier (jamais nommée `toggle`, un événement du DOM). */
  readonly toggled = output<void>();

  /** Les lignes à montrer, dans l'ordre de la carte (Contributeurs, Joueurs, Deezer). */
  protected readonly sources = computed(() => sourcesWithData(this.candidate(), this.open()));
  protected readonly total = computed(() => voteTotal(this.candidate().votes));
  protected readonly inVote = computed(() => isInVote(this.candidate()));

  /** Sur PC, la colonne de la source (fixe : une source absente laisse un vide, les colonnes restent alignées d'une carte à l'autre). */
  protected column(source: DataSource): string {
    return COLUMN_OF[source];
  }
}
