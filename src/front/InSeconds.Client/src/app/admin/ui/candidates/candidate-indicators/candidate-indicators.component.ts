import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { ButtonComponent } from '../../../../ui/button/button.component';
import { CompactPipe } from '../../../../ui/format/compact.pipe';
import { CountryNamePipe } from '../../../../ui/format/country-name.pipe';
import { Candidate, DataSource, hasIndicatorDetail, isInVote, recordingTags, recordingUrl, sourcesWithData, voteTotal } from '../../../domain/candidates';
import { ClipPresentation, VideoDetail, VideoFlow, clipPresentation } from '../../../domain/videos';
import { CandidateYoutubePanelComponent } from '../candidate-youtube-panel/candidate-youtube-panel.component';

/**
 * Le détail déplié d'une ligne du sas (les chiffres de la ligne sont dans `CandidateFiguresComponent`) : barre du vote et noms des votants par réponse, proposant,
 * réponses derrière le taux « Trouvé » des morceaux de l'artiste, rang Deezer, fans et playlists suivies, fiche MusicBrainz et clip YouTube,
 * avec le nom de chaque source, en trois colonnes sur PC.
 */
@Component({
  selector: 'app-candidate-indicators',
  imports: [ButtonComponent, CountryNamePipe, TranslatePipe, CompactPipe, CandidateYoutubePanelComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    @if (expandable()) {
      <div class="flex flex-col gap-2 lg:grid lg:grid-cols-3 lg:gap-3 px-1 pb-2 pt-1" data-testid="candidate-details">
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
                <span class="grid grid-cols-[auto_minmax(7rem,1fr)] items-start gap-x-3 gap-y-1 pt-1 text-xs" data-testid="candidate-vote-totals">
                  @for (answer of answers(); track answer.key) {
                    <span class="contents" [attr.data-testid]="'candidate-vote-' + answer.key">
                      <span class="flex items-start gap-2 tabular-nums text-(--text-muted)">
                        <span class="w-2 h-2 rounded-full shrink-0 mt-1" [style.background]="answer.color" aria-hidden="true"></span>
                        {{ 'admin.candidates.voteAnswer.' + answer.key | translate: { count: answer.count } }}
                      </span>
                      <span class="min-w-0 break-words" [style.color]="candidate().voteResultReady ? 'var(--text-hi)' : 'var(--text-muted)'" data-testid="candidate-vote-names">{{ answer.names }}</span>
                    </span>
                  }
                </span>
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
  `,
})
export class CandidateIndicatorsComponent {
  readonly candidate = input.required<Candidate>();
  /** Le détail de la vidéo YouTube du candidat ; `null` : pas lu (ou aucune vidéo). */
  readonly video = input<VideoDetail | null>(null);
  /** YouTube est branché (clé et interrupteur) : sinon aucun bloc YouTube. */
  readonly videosConfigured = input(false);
  /** Les détails des vidéos ne sont pas encore là (lecture en cours ou relecture prévue) : le bloc le dit. */
  readonly videosLoading = input(false);
  /** YouTube n'a pas répondu à la dernière lecture : une vidéo sans détail n'est pas pour autant disparue. */
  readonly videosUnavailable = input(false);
  /** L'étape en cours de « Changer la vidéo » de ce candidat (aperçu, erreur, appel en attente) ; `null` : rien. */
  readonly videoFlow = input<VideoFlow | null>(null);
  /** Les actions du bloc YouTube du panneau, relayées telles quelles. */
  readonly watchVideo = output<void>();
  readonly videoPreviewRequested = output<string>();
  readonly videoSaveRequested = output<string>();
  readonly videoRemoveRequested = output<void>();
  readonly videoFlowReset = output<void>();

  /** Les sources à montrer, dans l'ordre (Contributeurs, Joueurs, Deezer, MusicBrainz, YouTube). */
  protected readonly sources = computed(() => sourcesWithData(this.candidate(), this.videosConfigured()));
  protected readonly tags = computed(() => recordingTags(this.candidate()));
  protected readonly recordingLink = recordingUrl;
  protected readonly total = computed(() => voteTotal(this.candidate().votes));
  /** Les réponses qui ont au moins une voix, avec les pseudos de ceux qui l'ont donnée. */
  protected readonly answers = computed(() => {
    const { votes, voters } = this.candidate();
    return ([
      ['yes', 'var(--color-success)'],
      ['no', 'var(--color-fail)'],
      ['unknown', 'var(--text-slate)'],
    ] as const)
      .map(([key, color]) => ({ key, color, count: votes[key], names: voters[key].join(', ') }))
      .filter((answer) => answer.count > 0);
  });
  /** Un détail existe (une ligne dépliée pour voter seulement n'en a pas). */
  protected readonly expandable = computed(() => hasIndicatorDetail(this.candidate(), this.videosConfigured()));
  protected readonly inVote = computed(() => isInVote(this.candidate()));

  /** Ce que dit YouTube de ce candidat (`clipPresentation`, partagé avec le bloc du panneau et les chiffres de la ligne) ; `null` : rien de YouTube. */
  protected readonly presentation = computed<ClipPresentation | null>(() => clipPresentation(this.candidate(), {
    configured: this.videosConfigured(), video: this.video(), pending: this.videosLoading(), unavailable: this.videosUnavailable(),
  }));
  protected has(source: DataSource): boolean {
    return this.sources().includes(source);
  }
}
