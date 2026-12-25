import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { ButtonComponent } from '../../../../ui/button/button.component';
import { CompactPipe } from '../../../../ui/format/compact.pipe';
import { CountryNamePipe } from '../../../../ui/format/country-name.pipe';
import { formatCompact } from '../../../../ui/format/format-compact';
import { FullNumberPipe } from '../../../../ui/format/full-number.pipe';
import { Candidate, DataSource, hasDeezerPill, isExpandable, isInVote, recordingTags, recordingUrl, sourcesWithData, voteTotal } from '../../../domain/candidates';
import { ClipPresentation, VideoDetail, VideoFlow, clipPresentation } from '../../../domain/videos';
import { CandidateYoutubePanelComponent } from '../candidate-youtube-panel/candidate-youtube-panel.component';

/**
 * La bande d'indicateurs d'une ligne du sas : **deux pastilles**, Deezer (logo, rang, fans : seulement ceux que Deezer donne) puis YouTube (logo, puis les vues ou l'état du clip), au téléphone sur une seconde rangée, sur PC dans la
 * colonne de la ligne. « Nos joueurs » (vote, taux « Trouvé ») ne sont plus sur la ligne : ils sont dans le détail. Dépliée, la ligne n'a plus ni l'une ni l'autre.
 *
 * Le toucher de la bande déplie un panneau de détails sous la ligne (barre et totaux du vote, proposant, réponses derrière le taux, rang Deezer, fans
 * et playlists suivies), avec le nom de chaque source, en trois colonnes sur PC. Le composant n'a pas de boîte à lui (`display: contents`) : la bande et le panneau sont des
 * cellules de la ligne de la liste. Dépliée, la ligne n'a plus ses pastilles (les cartes du détail les remplacent) ; elles reviennent repliées.
 */
@Component({
  selector: 'app-candidate-indicators',
  imports: [ButtonComponent, CountryNamePipe, TranslatePipe, CompactPipe, FullNumberPipe, NgTemplateOutlet, CandidateYoutubePanelComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'contents' },
  template: `
    <button type="button" class="max-lg:hidden lg:col-start-5 min-h-11 flex items-center gap-1 lg:gap-2 text-left" [attr.aria-expanded]="expandable() ? open() : null" [disabled]="!expandable()" (click)="toggled.emit()" data-testid="candidate-indicators">

      <span class="hidden lg:flex lg:w-72 xl:w-[26rem] lg:shrink-0 items-center justify-start gap-2">
        @if (!open()) {
          <ng-container [ngTemplateOutlet]="deezerPill" [ngTemplateOutletContext]="{ suffix: '' }" />
          <ng-container [ngTemplateOutlet]="youtubePill" [ngTemplateOutletContext]="{ suffix: '' }" />
        }
      </span>
      <span class="hidden lg:inline-flex shrink-0 w-4 xl:w-6 items-center justify-center text-base text-(--text-muted)" aria-hidden="true">@if (expandable()) { {{ open() ? '▴' : '▾' }} }</span>
    </button>
    <!-- Téléphone : les pastilles Deezer et YouTube sur une seconde rangée. -->
    @if ((youtube() || hasDeezerPill()) && !open()) {
      <button type="button" class="col-start-2 col-span-4 row-start-2 justify-self-end max-w-full lg:hidden min-h-11 flex flex-wrap items-center justify-end gap-1.5 text-left" [attr.aria-expanded]="expandable() ? open() : null" [disabled]="!expandable()" (click)="toggled.emit()" data-testid="candidate-pills-row">
        <ng-container [ngTemplateOutlet]="deezerPill" [ngTemplateOutletContext]="{ suffix: '-row' }" />
        <ng-container [ngTemplateOutlet]="youtubePill" [ngTemplateOutletContext]="{ suffix: '-row' }" />
      </button>
    }
    @if (open() && expandable()) {
      <div class="col-span-full lg:col-start-4 lg:col-end-[-1] flex flex-col gap-2 lg:grid lg:grid-cols-3 lg:gap-3 px-1 pb-2 pt-1" data-testid="candidate-details">
        @if (has('contributors')) {
          <div class="flex flex-col gap-1 p-3 rounded-xl" style="background:var(--bg-surface);border:1px solid var(--border-subtle)" data-testid="candidate-detail-contributors">
            <span class="text-xs text-(--color-sky)">{{ 'admin.candidates.dataSource.contributors' | translate }}</span>
            @if (inVote()) {
              <span class="flex flex-col gap-1" data-testid="candidate-votes" [attr.data-ready]="candidate().voteResultReady ? 'true' : 'false'">
                @if (total() > 0) {
                  <span class="flex h-1.5 rounded-full overflow-hidden max-w-sm bg-(--bg-inactive)" aria-hidden="true" [style.opacity]="candidate().voteResultReady ? 1 : 0.45">
                    <span [style.flex-grow]="candidate().votes.yes" style="background:var(--color-success)"></span>
                    <span [style.flex-grow]="candidate().votes.no" style="background:var(--color-fail)"></span>
                    <span [style.flex-grow]="candidate().votes.unknown" style="background:var(--text-slate)"></span>
                  </span>
                }
                <span class="text-xs tabular-nums" [style.color]="candidate().voteResultReady ? 'var(--text-hi)' : 'var(--text-muted)'" data-testid="candidate-vote-totals">{{
                  'admin.candidates.voteTotals' | translate: { yes: candidate().votes.yes, no: candidate().votes.no, unknown: candidate().votes.unknown } }}</span>
                @if (!candidate().voteResultReady) {
                  <span class="text-xs text-(--text-muted)" data-testid="candidate-vote-few">{{ 'admin.candidates.voteTooFew' | translate: { count: total() } }}</span>
                }
              </span>
            }
            @if (candidate().proposalCount > 0) {
              <span class="text-xs text-(--text-muted)" data-testid="candidate-proposals">{{
                (candidate().proposedBy ? 'admin.candidates.indicator.proposedByFirst' : 'admin.candidates.indicator.proposedByCount') | translate: { count: candidate().proposalCount, pseudo: candidate().proposedBy } }}</span>
            }
          </div>
        }
        @if (has('players')) {
          <div class="flex flex-col gap-1 p-3 rounded-xl" style="background:var(--bg-surface);border:1px solid var(--border-subtle)" data-testid="candidate-detail-players">
            <span class="text-xs text-(--color-sky)">{{ 'admin.candidates.dataSource.players' | translate }}</span>
            <span class="text-xs text-(--text-muted)" data-testid="candidate-found-detail">{{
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
            <span class="text-xs tabular-nums text-(--text-muted)">
              @if (candidate().rank !== null) {
                <span data-testid="candidate-rank">{{ 'admin.candidates.indicator.rank' | translate }} <span style="color:var(--text-hi)">{{ candidate().rank! | appCompact }}</span></span>
              }
              @if (candidate().artistFans !== null) {
                @if (candidate().rank !== null) { · }
                <span data-testid="candidate-fans-detail">{{ 'admin.candidates.indicator.fans' | translate }} <span style="color:var(--text-hi)">{{ candidate().artistFans! | appCompact }}</span></span>
              }
            </span>
            @if (candidate().playlistCount !== null) {
              <span class="text-xs text-(--text-muted)" data-testid="candidate-playlists">{{ 'admin.candidates.indicator.playlists' | translate: { count: candidate().playlistCount } }}</span>
            }
          </div>
        }
        @if (has('musicbrainz') && candidate().musicBrainz; as recording) {
          <div class="flex flex-col items-start gap-1 p-3 rounded-xl" style="background:var(--bg-surface);border:1px solid var(--border-subtle)" data-testid="candidate-musicbrainz-detail">
            <span class="flex items-center h-5">
              <img src="logos/musicbrainz-icon.svg" alt="" aria-hidden="true" class="block h-5 w-auto lg:hidden" />
              <img src="logos/musicbrainz-logo.svg" alt="" aria-hidden="true" class="hidden lg:block h-5 w-auto" />
              <span class="sr-only">{{ 'admin.candidates.dataSource.musicbrainz' | translate }}</span>
            </span>
            <span class="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-(--text-muted)">
              @for (tag of tags(); track tag) {
                <span class="px-2 py-0.5 rounded-full" style="color:var(--color-warn);border:1px solid var(--color-warn)" [attr.data-testid]="'candidate-recording-' + tag">{{ 'admin.candidates.recording.' + tag | translate }}</span>
              }
              @if (recording.year !== null) {
                <span data-testid="candidate-recording-year">{{ 'admin.candidates.recording.firstRelease' | translate }} <span class="tabular-nums text-(--text-hi)">{{ recording.year }}</span></span>
              }
              @if (recording.country !== null) {
                @if (recording.year !== null) { <span aria-hidden="true">·</span> }
                <span class="text-(--text-hi)" data-testid="candidate-recording-country">{{ recording.country | appCountry }}</span>
              }
            </span>
            <a appButton variant="neutral" size="sm" class="min-h-11! gap-1.5" [href]="recordingLink(recording)" target="_blank" rel="noopener noreferrer" [attr.title]="'admin.candidates.recording.openLong' | translate" [attr.aria-label]="'admin.candidates.recording.openLong' | translate" data-testid="candidate-recording-open"><svg class="w-4 h-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" /></svg>{{ 'admin.candidates.recording.open' | translate }}</a>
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
    <ng-template #deezerPill let-suffix="suffix">
      @if (hasDeezerPill()) {
        <span class="inline-flex items-center gap-2 h-8 px-2.5 max-w-full rounded-lg" style="background:rgb(var(--rgb-violet) / 0.14)" [title]="deezerTitle()" [attr.data-testid]="'candidate-data-deezer' + suffix">
          <span class="block w-5 h-5 overflow-hidden shrink-0 lg:hidden"><img src="logos/deezer.svg" alt="" aria-hidden="true" class="block h-5 w-auto max-w-none" /></span>
          <img src="logos/deezer.svg" alt="" aria-hidden="true" class="hidden lg:block h-5 w-auto shrink-0" [attr.data-testid]="'source-logo-deezer' + suffix" />
          <span class="sr-only">{{ deezerTitle() }}</span>
          <span class="text-sm tabular-nums whitespace-nowrap flex items-center gap-1.5 text-(--text-hi)" aria-hidden="true">
            @if (candidate().rank !== null) {
              <span [attr.data-testid]="'candidate-rank' + suffix">#{{ candidate().rank! | appCompact }}</span>
            }
            @if (candidate().rank !== null && candidate().artistFans !== null) {
              <span style="color:var(--text-muted)" aria-hidden="true">·</span>
            }
            @if (candidate().artistFans !== null) {
              <span class="inline-flex items-center gap-1" [attr.data-testid]="'candidate-fans' + suffix">
                <svg class="w-3.5 h-3.5 shrink-0 text-(--text-muted)" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="8" r="4" /><path d="M4 21c0-4 4-6 8-6s8 2 8 6" /></svg>{{ candidate().artistFans! | appCompact }}
              </span>
            }
          </span>
        </span>
      }
    </ng-template>
    <ng-template #youtubePill let-suffix="suffix">
      @if (youtube(); as state) {
        <span class="inline-flex items-center gap-2 h-8 px-2.5 max-w-full rounded-lg" style="background:rgb(var(--rgb-youtube) / 0.14)" [title]="youtubeTitleKey() | translate" [attr.data-testid]="testIdOf(state) + suffix" [attr.data-state]="state">
          <img src="logos/youtube-icon.png" alt="" aria-hidden="true" class="block h-5 w-auto shrink-0 lg:hidden" />
          <img src="logos/youtube-logo.png" alt="" aria-hidden="true" class="hidden lg:block h-5 w-auto shrink-0" [attr.data-testid]="'source-logo-youtube' + suffix" />
          <span class="sr-only">{{ 'admin.candidates.dataSource.youtube' | translate }}</span>
          @switch (state) {
            @case ('loading') {
              <span class="block h-2 w-16 rounded-full animate-pulse motion-reduce:animate-none bg-(--bg-inactive)" [attr.data-testid]="'candidate-youtube-loading-bar' + suffix"></span>
            }
            @case ('missing') {
              <span class="text-sm whitespace-nowrap text-(--text-muted)">{{ 'admin.candidates.indicator.youtubeMissing' | translate }}</span>
            }
            @case ('gone') {
              <span class="text-sm whitespace-nowrap text-(--text-muted)">{{ 'admin.candidates.indicator.youtubeGone' | translate }}</span>
            }
            @case ('unavailable') {
              <span class="text-sm whitespace-nowrap text-(--text-muted)">{{ 'admin.candidates.indicator.youtubeUnavailable' | translate }}</span>
            }
            @default {
              @if (views() !== null) {
                <span class="text-sm tabular-nums whitespace-nowrap shrink-0 text-(--text-hi)" [attr.data-testid]="'candidate-youtube-views' + suffix">{{ views() | appFullNumber }}</span>
              }
            }
          }
        </span>
      }
    </ng-template>
  `,
})
export class CandidateIndicatorsComponent {
  private readonly translate = inject(TranslateService);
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

  /** Les sources à montrer, dans l'ordre de la carte (Contributeurs, Joueurs, Deezer, MusicBrainz). */
  protected readonly sources = computed(() => sourcesWithData(this.candidate(), this.open(), this.videosConfigured()));
  protected readonly tags = computed(() => recordingTags(this.candidate()));
  protected readonly recordingLink = recordingUrl;
  protected readonly total = computed(() => voteTotal(this.candidate().votes));
  /** Un détail à déplier existe (sinon la bande n'est qu'une lecture : pas de chevron, rien à toucher). */
  protected readonly expandable = computed(() => isExpandable(this.candidate(), this.videosConfigured()));
  /** Rang ou fans Deezer connus : la gélule Deezer de la ligne (rien sinon). */
  protected readonly hasDeezerPill = computed(() => hasDeezerPill(this.candidate()));
  /** Le nom accessible et l'infobulle de la gélule Deezer : « Deezer, Rang 845 k, Fans 4,1 M », sans ce que Deezer ne donne pas. */
  protected readonly deezerTitle = computed(() => {
    const c = this.candidate();
    const lang = this.translate.getCurrentLang() ?? 'fr';
    const parts = [this.translate.instant('admin.candidates.dataSource.deezer')];
    if (c.rank !== null) parts.push(`${this.translate.instant('admin.candidates.indicator.rank')} ${formatCompact(c.rank, lang)}`);
    if (c.artistFans !== null) parts.push(`${this.translate.instant('admin.candidates.indicator.fans')} ${formatCompact(c.artistFans, lang)}`);
    return parts.join(', ');
  });
  protected readonly inVote = computed(() => isInVote(this.candidate()));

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
