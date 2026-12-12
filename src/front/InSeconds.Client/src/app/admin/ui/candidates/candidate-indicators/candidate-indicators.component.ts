import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { CompactPipe } from '../../../../ui/format/compact.pipe';
import { FullNumberPipe } from '../../../../ui/format/full-number.pipe';
import { Candidate, DataSource, isExpandable, isInVote, sourcesWithData, voteTotal } from '../../../domain/candidates';
import { ClipPresentation, VideoDetail, VideoFlow, clipPresentation } from '../../../domain/videos';
import { CandidateYoutubePanelComponent } from '../candidate-youtube-panel/candidate-youtube-panel.component';

/**
 * La bande d'indicateurs d'une ligne du sas : **deux pastilles collées à leur contenu**, sans libellé (le nom de la source est en infobulle) :
 * « nos joueurs » (fond bleu glace : personnes + voix des contributeurs, micro + taux « Trouvé » de l'artiste au pool) et Deezer (fond violet léger,
 * cœur du logo officiel, rogné sans être modifié, puis le rang et les fans, sans les mots (« Rang » et « Fans » en infobulle et dans le détail) ; la pastille ne disparaît jamais quand Deezer a l'une des deux données). Une source sans donnée n'a pas d'indicateur : ni tiret ni « 0 ». Sur PC chaque pastille a
 * son emplacement de largeur fixe (« nos joueurs » assez large pour le vote et le taux ensemble), donc les colonnes restent alignées d'une ligne à l'autre ; sur téléphone seule la pastille « nos joueurs » reste sur la
 * ligne (les fans de Deezer sont sous le titre, le rang dans le détail).
 *
 * Le toucher de la bande déplie un panneau de détails sous la ligne (barre et totaux du vote, proposant, réponses derrière le taux, rang Deezer, fans
 * et playlists suivies), avec le nom de chaque source, en trois colonnes sur PC. Le composant n'a pas de boîte à lui (`display: contents`) : la bande et le panneau sont des
 * cellules de la ligne de la liste. Dépliée, la ligne n'a plus les pastilles Deezer et YouTube (leurs tuiles du détail les remplacent) ; elles reviennent repliée. Une source de plus (Claude…) sera une pastille ou un bloc de plus.
 */
@Component({
  selector: 'app-candidate-indicators',
  imports: [TranslatePipe, CompactPipe, FullNumberPipe, NgTemplateOutlet, CandidateYoutubePanelComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'contents' },
  template: `
    <button type="button" class="col-start-4 row-start-1 lg:col-start-5 min-h-11 flex items-center gap-1 lg:gap-2 text-left" [class.max-lg:hidden]="!hasOurs()" [attr.aria-expanded]="expandable() ? open() : null" [disabled]="!expandable()" (click)="toggled.emit()" data-testid="candidate-indicators">

      <span class="lg:w-40 lg:shrink-0 flex items-center justify-end lg:justify-start">
        @if (hasOurs()) {
          <span class="inline-flex items-center gap-1.5 lg:gap-2.5 h-8 px-1.5 lg:px-2 rounded-lg whitespace-nowrap" style="background:rgb(var(--rgb-sky) / 0.14);color:var(--color-sky)">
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
      <span class="hidden lg:flex lg:w-40 lg:shrink-0 items-center">
        @if (!open() && (candidate().artistFans !== null || candidate().rank !== null)) {
          <span class="inline-flex items-center gap-2 h-8 px-2 rounded-lg whitespace-nowrap" style="background:rgb(var(--rgb-violet) / 0.14)" data-testid="candidate-data-deezer">
            <span class="block w-5 h-5 overflow-hidden shrink-0">
              <img src="logos/deezer.svg" alt="Deezer" class="block h-5 w-auto max-w-none" data-testid="source-logo-deezer" />
            </span>
            @if (candidate().rank !== null) {
              <span class="text-sm tabular-nums" style="color:var(--text-hi)" [title]="'admin.candidates.indicator.rank' | translate" data-testid="candidate-rank-chip">{{ candidate().rank! | appCompact }}</span>
            }
            @if (candidate().artistFans !== null) {
              <span class="text-sm tabular-nums" style="color:var(--text-hi)" [title]="'admin.candidates.indicator.fans' | translate" data-testid="candidate-fans">{{ candidate().artistFans! | appCompact }}</span>
            }
          </span>
        }
      </span>
      <span class="hidden 2xl:flex 2xl:w-52 2xl:shrink-0 items-center justify-start">
        @if (!open()) {
          <ng-container [ngTemplateOutlet]="youtubePill" [ngTemplateOutletContext]="{ suffix: '' }" />
        }
      </span>
      <span class="hidden lg:inline-flex shrink-0 w-4 xl:w-6 items-center justify-center text-base" style="color:var(--text-muted)" aria-hidden="true">@if (expandable()) { {{ open() ? '▴' : '▾' }} }</span>
    </button>
    <!-- Seconde rangée : sur PC, `lg:pl-[10.5rem]` = largeur de l'emplacement « nos joueurs » (`lg:w-40`, 10 rem) + l'espace entre emplacements (`lg:gap-2`, 0,5 rem) : à changer avec eux. -->
    @if (youtube() && !open()) {
      <button type="button" class="col-start-2 col-span-4 row-start-2 lg:col-start-5 lg:col-span-1 justify-self-end lg:justify-self-start lg:pl-[10.5rem] max-w-full 2xl:hidden min-h-11 flex items-center justify-end lg:justify-start text-left" [attr.aria-expanded]="expandable() ? open() : null" [disabled]="!expandable()" (click)="toggled.emit()" data-testid="candidate-youtube-row">
        <ng-container [ngTemplateOutlet]="youtubePill" [ngTemplateOutletContext]="{ suffix: '-row' }" />
      </button>
    }
    @if (open() && expandable()) {
      <div class="col-span-full lg:col-start-4 lg:col-end-[-1] flex flex-col gap-2 lg:grid lg:grid-cols-3 lg:gap-3 px-1 pb-2 pt-1" data-testid="candidate-details">
        @if (has('contributors')) {
          <div class="flex flex-col gap-1 p-3 rounded-xl" style="background:var(--bg-surface);border:1px solid var(--border-subtle)" data-testid="candidate-detail-contributors">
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
          <div class="flex flex-col gap-1 p-3 rounded-xl" style="background:var(--bg-surface);border:1px solid var(--border-subtle)" data-testid="candidate-detail-players">
            <span class="text-xs" style="color:var(--color-sky)">{{ 'admin.candidates.dataSource.players' | translate }}</span>
            <span class="text-xs" style="color:var(--text-muted)" data-testid="candidate-found-detail">{{
              'admin.candidates.indicator.foundDetail' | translate: { answers: candidate().artistAnswerCount, tracks: candidate().artistPoolTrackCount } }}</span>
          </div>
        }
        @if (has('deezer')) {
          <div class="flex flex-col gap-1 p-3 rounded-xl" style="background:var(--bg-surface);border:1px solid rgb(var(--rgb-violet) / 0.45)" data-testid="candidate-deezer-detail">
            <span class="flex items-center h-5" data-testid="candidate-deezer-logo">
              <span class="block w-5 h-5 overflow-hidden shrink-0 lg:hidden"><img src="logos/deezer.svg" alt="" aria-hidden="true" class="block h-5 w-auto max-w-none" /></span>
              <img src="logos/deezer.svg" alt="" aria-hidden="true" class="hidden lg:block h-5 w-auto" />
              <span class="sr-only">{{ 'admin.candidates.dataSource.deezer' | translate }}</span>
            </span>
            <span class="text-xs tabular-nums" style="color:var(--text-muted)">
              @if (candidate().rank !== null) {
                <span data-testid="candidate-rank">{{ 'admin.candidates.indicator.rank' | translate }} <span style="color:var(--text-hi)">{{ candidate().rank! | appCompact }}</span></span>
              }
              @if (candidate().artistFans !== null) {
                @if (candidate().rank !== null) { · }
                <span data-testid="candidate-fans-detail">{{ 'admin.candidates.indicator.fans' | translate }} <span style="color:var(--text-hi)">{{ candidate().artistFans! | appCompact }}</span></span>
              }
            </span>
            @if (candidate().playlistCount !== null) {
              <span class="text-xs" style="color:var(--text-muted)" data-testid="candidate-playlists">{{ 'admin.candidates.indicator.playlists' | translate: { count: candidate().playlistCount } }}</span>
            }
          </div>
        }
        @if (has('youtube') && presentation(); as shown) {
          <div class="lg:col-span-3 flex flex-col gap-1 p-3 rounded-xl" style="background:var(--bg-surface);border:1px solid rgb(var(--rgb-youtube) / 0.4)" data-testid="candidate-youtube-card">
            <app-candidate-youtube-panel [presentation]="shown" [videoId]="candidate().youtubeVideoId" [artist]="candidate().artist" [title]="candidate().title"
              [video]="video()" [flow]="videoFlow()"
              (watchVideo)="watchVideo.emit()" (previewRequested)="videoPreviewRequested.emit($event)" (saveRequested)="videoSaveRequested.emit($event)"
              (removeRequested)="videoRemoveRequested.emit()" (flowReset)="videoFlowReset.emit()" />
          </div>
        }
      </div>
    }
    <ng-template #youtubePill let-suffix="suffix">
      @if (youtube(); as state) {
        <span class="inline-flex items-center gap-2 h-8 px-2.5 max-w-full rounded-lg" style="background:rgb(var(--rgb-youtube) / 0.14)" [title]="youtubeTitleKey() | translate" [attr.data-testid]="testIdOf(state) + suffix" [attr.data-state]="state">
          <img src="logos/youtube-icon.png" alt="" aria-hidden="true" class="block h-5 w-auto shrink-0 lg:hidden" />
          <img src="logos/youtube-logo.png" alt="" aria-hidden="true" class="hidden lg:block h-5 w-auto shrink-0" [attr.data-testid]="'source-logo-youtube' + suffix" />
          <span class="sr-only">{{ 'admin.candidates.dataSource.youtube' | translate }}</span>
          @switch (state) {
            @case ('loading') {
              <span class="block h-2 w-16 rounded-full animate-pulse motion-reduce:animate-none" style="background:var(--bg-inactive)" [attr.data-testid]="'candidate-youtube-loading-bar' + suffix"></span>
            }
            @case ('missing') {
              <span class="text-sm whitespace-nowrap" style="color:var(--text-muted)">{{ 'admin.candidates.indicator.youtubeMissing' | translate }}</span>
            }
            @case ('gone') {
              <span class="text-sm whitespace-nowrap" style="color:var(--text-muted)">{{ 'admin.candidates.indicator.youtubeGone' | translate }}</span>
            }
            @case ('unavailable') {
              <span class="text-sm whitespace-nowrap" style="color:var(--text-muted)">{{ 'admin.candidates.indicator.youtubeUnavailable' | translate }}</span>
            }
            @default {
              @if (views() !== null) {
                <span class="text-sm tabular-nums whitespace-nowrap shrink-0" style="color:var(--text-hi)" [attr.data-testid]="'candidate-youtube-views' + suffix">{{ views() | appFullNumber }}</span>
              }
            }
          }
        </span>
      }
    </ng-template>
  `,
})
export class CandidateIndicatorsComponent {
  readonly candidate = input.required<Candidate>();
  /** La bande est dépliée : le panneau de détails apparaît sous la ligne. */
  readonly open = input(false);
  /** Le détail de la vidéo YouTube du candidat ; `null` : pas lu (ou aucune vidéo). */
  readonly video = input<VideoDetail | null>(null);
  /** YouTube est branché (clé et interrupteur) : sinon aucune pastille, aucune seconde rangée, la ligne reste celle d'avant. */
  readonly videosConfigured = input(false);
  /** Les détails des vidéos ne sont pas encore là (lecture en cours ou relecture prévue) : la pastille est une barre grise, la carte reste utilisable. */
  readonly videosLoading = input(false);
  /** YouTube n'a pas répondu à la dernière lecture : une vidéo sans détail n'est pas pour autant disparue. */
  readonly videosUnavailable = input(false);
  /** L'étape en cours de « Changer la vidéo » de ce candidat (aperçu, erreur, appel en attente) ; `null` : rien. */
  readonly videoFlow = input<VideoFlow | null>(null);
  /** Le toucher de la bande : replier ou déplier (jamais nommée `toggle`, un événement du DOM). */
  readonly toggled = output<void>();
  /** Les actions du bloc YouTube du panneau, relayées telles quelles. */
  readonly watchVideo = output<void>();
  readonly videoPreviewRequested = output<string>();
  readonly videoSaveRequested = output<string>();
  readonly videoRemoveRequested = output<void>();
  readonly videoFlowReset = output<void>();

  /** Les sources à montrer, dans l'ordre de la carte (Contributeurs, Joueurs, Deezer). */
  protected readonly sources = computed(() => sourcesWithData(this.candidate(), this.open(), this.videosConfigured()));
  protected readonly total = computed(() => voteTotal(this.candidate().votes));
  /** Un détail à déplier existe (sinon la bande n'est qu'une lecture : pas de chevron, rien à toucher). */
  protected readonly expandable = computed(() => isExpandable(this.candidate(), this.videosConfigured()));
  protected readonly inVote = computed(() => isInVote(this.candidate()));
  /** La pastille « nos joueurs » a quelque chose à dire : un vote en cours ou le taux de l'artiste (un proposant seul reste dans le panneau). */
  protected readonly hasOurs = computed(() => this.inVote() || this.has('players'));

  /** Ce que dit YouTube de ce candidat (`clipPresentation`, partagé avec le bloc du panneau et la bande) ; `null` : rien de YouTube. */
  protected readonly presentation = computed<ClipPresentation | null>(() => clipPresentation(this.candidate(), {
    configured: this.videosConfigured(), video: this.video(), pending: this.videosLoading(), unavailable: this.videosUnavailable(),
  }));
  /** L'état de la pastille YouTube ; `null` : pas de pastille (YouTube fermé, ou aucune vidéo retenue : le bloc du panneau seul). */
  protected readonly youtube = computed<ClipPresentation | null>(() => {
    const state = this.presentation();
    return state === 'none' ? null : state;
  });
  /** Les vues du clip ; `null` : pas de détail, ou YouTube ne les donne pas. */
  protected readonly views = computed(() => this.video()?.views ?? null);
  /** La clé de l'infobulle de la pastille, une phrase entière par état (jamais un assemblage de morceaux : l'anglais n'a pas la même ponctuation). */
  protected readonly youtubeTitleKey = computed(() => `admin.candidates.indicator.youtubeTitle.${this.youtube() ?? 'found'}`);

  protected testIdOf(state: ClipPresentation): string {
    return state === 'found' ? 'candidate-data-youtube' : `candidate-youtube-${state}`;
  }

  protected has(source: DataSource): boolean {
    return this.sources().includes(source);
  }
}
