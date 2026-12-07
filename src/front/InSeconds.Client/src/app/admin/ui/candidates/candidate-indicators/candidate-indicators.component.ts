import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { CompactPipe } from '../../../../ui/format/compact.pipe';
import { Candidate, DataSource, isExpandable, isInVote, sourcesWithData, voteTotal } from '../../../domain/candidates';

/**
 * La bande d'indicateurs d'une ligne du sas : **deux pastilles collées à leur contenu**, sans libellé (le nom de la source est en infobulle) :
 * « nos joueurs » (fond bleu glace : personnes + voix des contributeurs, micro + taux « Trouvé » de l'artiste au pool) et Deezer (fond violet léger,
 * logo officiel blanc non modifié, puis rang et fans). Une source sans donnée n'a pas d'indicateur : ni tiret ni « 0 ». Sur PC chaque pastille a
 * son emplacement de largeur fixe, donc les colonnes restent alignées d'une ligne à l'autre ; sur téléphone elles passent à la ligne.
 *
 * Le toucher de la bande déplie un panneau de détails sous la ligne (barre et totaux du vote, proposant, réponses derrière le taux, année et
 * playlists suivies), avec le nom de chaque source. Le composant n'a pas de boîte à lui (`display: contents`) : la bande et le panneau sont des
 * cellules de la ligne de la liste. Une source de plus (YouTube, Claude…) sera une pastille ou un bloc de plus.
 */
@Component({
  selector: 'app-candidate-indicators',
  imports: [TranslatePipe, CompactPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'contents' },
  template: `
    <button type="button" class="basis-full lg:basis-auto lg:col-start-5 lg:row-start-1 min-h-11 flex items-center gap-2 text-left" [attr.aria-expanded]="expandable() ? open() : null" [disabled]="!expandable()" (click)="toggled.emit()" data-testid="candidate-indicators">
      <span class="lg:w-36 flex items-center">
        @if (hasOurs()) {
          <span class="inline-flex items-center gap-3 h-8 px-2.5 rounded-lg whitespace-nowrap" style="background:rgb(var(--rgb-sky) / 0.14);color:var(--color-sky)">
            @if (has('contributors') && inVote()) {
              <span class="inline-flex items-center gap-1.5 text-sm tabular-nums" [title]="'admin.candidates.dataSource.contributors' | translate" data-testid="candidate-data-contributors">
                <svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="9" cy="8" r="3.2" /><path d="M3 20c0-3.4 2.7-6 6-6s6 2.6 6 6" /><circle cx="17" cy="9" r="2.4" /><path d="M17 14c2.5 0 4.2 1.9 4.2 4.5" /></svg>
                <span data-testid="candidate-vote-summary" [style.color]="candidate().voteResultReady ? 'var(--text-hi)' : 'var(--text-muted)'">{{
                  (candidate().voteResultReady ? 'admin.candidates.indicator.voteYes' : 'admin.candidates.indicator.voteFew') | translate: { yes: candidate().votes.yes, total: total(), count: total() } }}</span>
              </span>
            }
            @if (has('players')) {
              <span class="inline-flex items-center gap-1.5 text-sm tabular-nums" [title]="'admin.candidates.indicator.foundTitle' | translate" data-testid="candidate-data-players">
                <svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5 11a7 7 0 0 0 14 0M12 18v3M9 21h6" /></svg>
                <span data-testid="candidate-found">{{ 'admin.candidates.indicator.percent' | translate: { value: candidate().artistFoundPercent } }}</span>
              </span>
            }
          </span>
        }
      </span>
      <span class="lg:w-64 flex items-center">
        @if (has('deezer')) {
          <span class="inline-flex items-center gap-2.5 h-8 px-2.5 rounded-lg whitespace-nowrap" style="background:rgb(var(--rgb-violet) / 0.14)" data-testid="candidate-data-deezer">
            <span class="block w-7 overflow-hidden lg:w-auto shrink-0">
              <img src="logos/deezer.svg" alt="Deezer" class="block h-[28px] w-auto max-w-none lg:h-[20px]" data-testid="source-logo-deezer" />
            </span>
            @if (candidate().rank !== null) {
              <span class="inline-flex items-baseline gap-1.5" data-testid="candidate-rank">
                <span class="text-xs" style="color:var(--text-muted)">{{ 'admin.candidates.indicator.rank' | translate }}</span>
                <span class="text-sm tabular-nums" style="color:var(--text-hi)">{{ candidate().rank! | appCompact }}</span>
              </span>
            }
            @if (candidate().artistFans !== null) {
              <span class="inline-flex items-baseline gap-1.5" data-testid="candidate-fans">
                <span class="text-xs" style="color:var(--text-muted)">{{ 'admin.candidates.indicator.fans' | translate }}</span>
                <span class="text-sm tabular-nums" style="color:var(--text-hi)">{{ candidate().artistFans! | appCompact }}</span>
              </span>
            }
          </span>
        }
      </span>
      <span class="shrink-0 w-6 inline-flex items-center justify-center text-sm" style="color:var(--text-muted)" aria-hidden="true">@if (expandable()) { {{ open() ? '▴' : '▾' }} }</span>
    </button>
    @if (open() && expandable()) {
      <div class="basis-full lg:col-start-4 lg:col-span-3 flex flex-col gap-1.5 px-2 pb-2 pt-1" data-testid="candidate-details">
        @if (has('contributors')) {
          <div class="flex flex-col gap-1" data-testid="candidate-detail-contributors">
            <span class="text-xs" style="color:var(--color-sky)">{{ 'admin.candidates.dataSource.contributors' | translate }}</span>
            @if (inVote()) {
              <span class="flex flex-col gap-1" data-testid="candidate-votes" [attr.data-ready]="candidate().voteResultReady ? 'true' : 'false'">
                @if (total() > 0) {
                  <span class="flex h-1.5 rounded-full overflow-hidden max-w-sm" style="background:var(--bg-inactive)" aria-hidden="true" [style.opacity]="candidate().voteResultReady ? 1 : 0.45">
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
          </div>
        }
        @if (has('players')) {
          <div class="flex flex-col gap-1" data-testid="candidate-detail-players">
            <span class="text-xs" style="color:var(--color-sky)">{{ 'admin.candidates.dataSource.players' | translate }}</span>
            <span class="text-xs" style="color:var(--text-muted)" data-testid="candidate-found-detail">{{
              'admin.candidates.indicator.foundDetail' | translate: { answers: candidate().artistAnswerCount, tracks: candidate().artistPoolTrackCount } }}</span>
          </div>
        }
        @if (has('deezer')) {
          <span class="text-xs" style="color:var(--text-muted)" data-testid="candidate-deezer-detail">
            @if (candidate().playlistCount !== null) {
              <span data-testid="candidate-playlists">{{ 'admin.candidates.indicator.playlists' | translate: { count: candidate().playlistCount } }}</span>
            }
          </span>
        }
      </div>
    }
  `,
})
export class CandidateIndicatorsComponent {
  readonly candidate = input.required<Candidate>();
  /** La bande est dépliée : le panneau de détails apparaît sous la ligne. */
  readonly open = input(false);
  /** Le toucher de la bande : replier ou déplier (jamais nommée `toggle`, un événement du DOM). */
  readonly toggled = output<void>();

  /** Les sources à montrer, dans l'ordre de la carte (Contributeurs, Joueurs, Deezer). */
  protected readonly sources = computed(() => sourcesWithData(this.candidate(), this.open()));
  protected readonly total = computed(() => voteTotal(this.candidate().votes));
  /** Un détail à déplier existe (sinon la bande n'est qu'une lecture : pas de chevron, rien à toucher). */
  protected readonly expandable = computed(() => isExpandable(this.candidate()));
  protected readonly inVote = computed(() => isInVote(this.candidate()));
  /** La pastille « nos joueurs » a quelque chose à dire : un vote en cours ou le taux de l'artiste (un proposant seul reste dans le panneau). */
  protected readonly hasOurs = computed(() => this.inVote() || this.has('players'));

  protected has(source: DataSource): boolean {
    return this.sources().includes(source);
  }
}
