import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { CompactPipe } from '../../../../ui/format/compact.pipe';
import { formatCompact } from '../../../../ui/format/format-compact';
import { Candidate, hasDeezerPill } from '../../../domain/candidates';
import { ClipPresentation, VideoDetail, clipPresentation } from '../../../domain/videos';

/**
 * Les chiffres d'une ligne du sas, en petit sous l'artiste : Deezer (icône, rang, fans : seulement ce que Deezer donne) puis YouTube (icône, vues
 * abrégées ou l'état du clip). Sur PC, chacun a sa colonne (`lg:contents` : les deux cases se posent dans la grille de la ligne, colonnes 2 et 3).
 */
@Component({
  selector: 'app-candidate-figures',
  imports: [TranslatePipe, CompactPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex flex-wrap items-center gap-x-3 text-xs lg:contents' },
  template: `
    <span class="empty:max-lg:hidden lg:col-start-2 lg:row-start-1 lg:row-span-2 lg:text-sm">
      @if (hasDeezerPill()) {
        <span class="inline-flex items-center gap-1.5 whitespace-nowrap text-(--text-hi)" [title]="deezerTitle()" data-testid="candidate-data-deezer">
          <span class="block w-3.5 h-3.5 overflow-hidden shrink-0"><img src="logos/deezer.svg" alt="" aria-hidden="true" class="block h-3.5 w-auto max-w-none" data-testid="source-logo-deezer" /></span>
          <span class="sr-only">{{ deezerTitle() }}</span>
          <span class="inline-flex items-center gap-1.5 tabular-nums" aria-hidden="true">
            @if (candidate().rank !== null) {
              <span data-testid="candidate-rank">#{{ candidate().rank! | appCompact }}</span>
            }
            @if (candidate().rank !== null && candidate().artistFans !== null) {
              <span class="text-(--text-muted)">·</span>
            }
            @if (candidate().artistFans !== null) {
              <span class="inline-flex items-center gap-1" data-testid="candidate-fans">
                <svg class="w-3 h-3 shrink-0 text-(--text-muted)" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><circle cx="12" cy="8" r="4" /><path d="M4 21c0-4 4-6 8-6s8 2 8 6" /></svg>{{ candidate().artistFans! | appCompact }}
              </span>
            }
          </span>
        </span>
      }
    </span>
    <span class="empty:max-lg:hidden lg:col-start-3 lg:row-start-1 lg:row-span-2 lg:text-sm">
      @if (youtube(); as state) {
        <span class="inline-flex items-center gap-1.5 whitespace-nowrap text-(--text-hi)" [title]="youtubeTitleKey() | translate" [attr.data-testid]="testIdOf(state)" [attr.data-state]="state">
          <img src="logos/youtube-icon.png" alt="" aria-hidden="true" class="block h-3 w-auto shrink-0" data-testid="source-logo-youtube" />
          <span class="sr-only">{{ 'admin.candidates.dataSource.youtube' | translate }}</span>
          @switch (state) {
            @case ('loading') {
              <span class="block h-2 w-12 rounded-full animate-pulse motion-reduce:animate-none bg-(--bg-inactive)" data-testid="candidate-youtube-loading-bar"></span>
            }
            @case ('missing') { <span class="text-(--text-muted)">{{ 'admin.candidates.indicator.youtubeMissing' | translate }}</span> }
            @case ('gone') { <span class="text-(--text-muted)">{{ 'admin.candidates.indicator.youtubeGone' | translate }}</span> }
            @case ('unavailable') { <span class="text-(--text-muted)">{{ 'admin.candidates.indicator.youtubeUnavailable' | translate }}</span> }
            @default {
              @if (views() !== null) {
                <span class="tabular-nums" data-testid="candidate-youtube-views">{{ views()! | appCompact }}</span>
              }
            }
          }
        </span>
      }
    </span>
  `,
})
export class CandidateFiguresComponent {
  private readonly translate = inject(TranslateService);
  readonly candidate = input.required<Candidate>();
  /** Le détail de la vidéo YouTube du candidat ; `null` : pas lu (ou aucune vidéo). */
  readonly video = input<VideoDetail | null>(null);
  /** YouTube est branché (clé et interrupteur) : sinon rien de YouTube. */
  readonly videosConfigured = input(false);
  /** Les détails des vidéos ne sont pas encore là (lecture en cours ou relecture prévue) : une barre grise. */
  readonly videosLoading = input(false);
  /** YouTube n'a pas répondu à la dernière lecture : une vidéo sans détail n'est pas pour autant disparue. */
  readonly videosUnavailable = input(false);

  /** Rang ou fans Deezer connus. */
  protected readonly hasDeezerPill = computed(() => hasDeezerPill(this.candidate()));
  /** Le nom accessible et l'infobulle des chiffres Deezer : « Deezer, Rang 845 k, Fans 4,1 M », sans ce que Deezer ne donne pas. */
  protected readonly deezerTitle = computed(() => {
    const c = this.candidate();
    const lang = this.translate.getCurrentLang() ?? 'fr';
    const parts = [this.translate.instant('admin.candidates.dataSource.deezer')];
    if (c.rank !== null) parts.push(`${this.translate.instant('admin.candidates.indicator.rank')} ${formatCompact(c.rank, lang)}`);
    if (c.artistFans !== null) parts.push(`${this.translate.instant('admin.candidates.indicator.fans')} ${formatCompact(c.artistFans, lang)}`);
    return parts.join(', ');
  });
  /** L'état de ce que dit YouTube (`clipPresentation`, partagé avec le bloc du panneau) ; `null` : rien à montrer (YouTube fermé, ou aucune vidéo retenue). */
  protected readonly youtube = computed<ClipPresentation | null>(() => {
    const state = clipPresentation(this.candidate(), {
      configured: this.videosConfigured(), video: this.video(), pending: this.videosLoading(), unavailable: this.videosUnavailable(),
    });
    return state === 'none' ? null : state;
  });
  /** Les vues du clip ; `null` : pas de détail, ou YouTube ne les donne pas. */
  protected readonly views = computed(() => this.video()?.views ?? null);
  /** La clé de l'infobulle, une phrase entière par état (jamais un assemblage de morceaux : l'anglais n'a pas la même ponctuation). */
  protected readonly youtubeTitleKey = computed(() => `admin.candidates.indicator.youtubeTitle.${this.youtube() ?? 'found'}`);

  protected testIdOf(state: ClipPresentation): string {
    return state === 'found' ? 'candidate-data-youtube' : `candidate-youtube-${state}`;
  }
}
