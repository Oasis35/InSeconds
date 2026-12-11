import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, effect, inject, viewChild } from '@angular/core';
import { CdkDialogContainer, DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { TranslatePipe } from '@ngx-translate/core';
import { VideoDetail } from '../../../domain/videos';
import { formatClipDuration, youtubeEmbedUrl, youtubeWatchUrl } from '../../../domain/youtube-links';
import { ButtonComponent } from '../../../../ui/button/button.component';
import { FullNumberPipe } from '../../../../ui/format/full-number.pipe';

export interface CandidateVideoDialogData {
  readonly video: VideoDetail;
}

let nextTitleId = 0;

/**
 * La fenêtre du lecteur YouTube intégré (« Voir la vidéo » du panneau). Règles de YouTube, qui sont aussi les nôtres : l'iframe n'existe que
 * tant que la fenêtre est ouverte (fermer par la croix, Échap ou un clic à côté détruit le composant, donc le lecteur : aucune lecture en
 * arrière-plan) ; le titre et la croix sont au-dessus du lecteur, rien n'est posé devant lui ; le lecteur fait au moins 200 x 200 px, en 16:9 ;
 * aucune lecture automatique, aucune miniature ni image de la vidéo. Le Referer n'est jamais retiré (`strict-origin-when-cross-origin`).
 */
@Component({
  selector: 'app-candidate-video-dialog',
  imports: [TranslatePipe, FullNumberPipe, ButtonComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    <div class="flex items-center justify-between gap-3 px-4 pb-3 pt-2 sm:px-0 sm:pt-0">
      <h2 [id]="titleId" class="text-base font-bold min-w-0 break-words" style="color:var(--text-hi)" data-testid="video-dialog-title">{{ data.video.title }}</h2>
      <button appButton type="button" variant="neutral" size="sm" (click)="close()" [attr.aria-label]="'common.close' | translate" data-testid="video-dialog-close"
        class="shrink-0 w-11! h-11! min-h-11! px-0! inline-flex items-center justify-center">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12" /></svg>
      </button>
    </div>

    @if (embedUrl; as url) {
      <iframe #player class="block w-full border-0" style="aspect-ratio:16/9;min-height:200px;min-width:200px;background:var(--bg-surface)" data-testid="video-dialog-player"
        [title]="data.video.title" referrerpolicy="strict-origin-when-cross-origin" allow="encrypted-media; picture-in-picture; fullscreen" allowfullscreen></iframe>
    }

    <div class="flex flex-col gap-2 px-4 pt-3 pb-4 sm:px-0 sm:pb-0 text-sm" style="color:var(--text-muted)">
      <div class="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span data-testid="video-dialog-meta">{{ data.video.channel }}@if (duration(); as d) { · {{ d }}}@if (data.video.views !== null) { · <span data-testid="video-dialog-views">{{ data.video.views | appFullNumber }}</span> {{ 'admin.candidates.youtube.views' | translate }}}</span>
        <a class="inline-flex items-center min-h-11 underline" style="color:var(--text-hi)" [href]="watchUrl" target="_blank" rel="noopener noreferrer" data-testid="video-dialog-open">{{ 'admin.candidates.youtube.openOnYoutube' | translate }}<svg class="w-3.5 h-3.5 ml-1.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" /></svg></a>
      </div>
      <p class="text-xs" data-testid="video-dialog-note">{{ 'admin.candidates.youtube.deezerPaused' | translate }}</p>
    </div>
  `,
})
export class CandidateVideoDialogComponent {
  protected readonly data = inject<CandidateVideoDialogData>(DIALOG_DATA);
  private readonly dialogRef = inject(DialogRef);
  protected readonly titleId = `app-video-dialog-title-${nextTitleId++}`;
  protected readonly watchUrl = youtubeWatchUrl(this.data.video.videoId);

  /**
   * L'adresse de l'iframe, seulement quand `youtubeEmbedUrl` l'a construite (origine youtube-nocookie.com fixe, identifiant de 11 caractères exactement : rien d'autre
   * ne passe). Un identifiant hostile rend `null` : aucune iframe. Elle n'est jamais liée dans le gabarit (Angular refuse une adresse d'iframe liée qu'il n'a pas
   * marquée sûre, et on ne contourne pas sa protection) : elle est posée une fois sur l'élément, après son rendu.
   */
  protected readonly embedUrl: string | null = youtubeEmbedUrl(this.data.video.videoId);
  private readonly player = viewChild<ElementRef<HTMLIFrameElement>>('player');

  protected duration(): string {
    return formatClipDuration(this.data.video.durationSeconds);
  }

  constructor() {
    effect(() => {
      const frame = this.player()?.nativeElement;
      if (frame !== undefined && this.embedUrl !== null && !frame.hasAttribute('src')) frame.setAttribute('src', this.embedUrl);
    });
    // Relie la fenêtre à son titre (aria-labelledby), comme le cadre commun des modales.
    const container = this.dialogRef.containerInstance;
    if (container instanceof CdkDialogContainer) {
      container._addAriaLabelledBy(this.titleId);
      inject(DestroyRef).onDestroy(() => container._removeAriaLabelledBy(this.titleId));
    }
  }

  protected close(): void {
    this.dialogRef.close();
  }
}
