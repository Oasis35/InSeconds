import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, inject, signal } from '@angular/core';
import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { ErrorReportingService } from '../../../core/errors/error-reporting.service';
import { ButtonComponent } from '../../../ui/button/button.component';
import { formatSeconds } from '../../../ui/format/format-seconds';
import { ModalFrameComponent } from '../../../ui/modal/modal-frame.component';
import { DailyStoryShare } from '../../data-access/daily-story-share';
import { StoryData } from '../../domain/story';
import { STORY_VARIANTS, StoryVariant, renderStoryImage } from '../../ui/story-image/story-image';
import { storyTexts } from '../../ui/story-image/story-texts';

export interface StorySheetData {
  story: StoryData;
  lang: string;
}

interface Preview {
  readonly variant: StoryVariant;
  readonly file: File;
  readonly url: string;
}

/** Ce qui reste à dire au joueur après le toucher, quand le panneau ne se ferme pas. */
type Notice = 'downloaded' | 'downloadedNoLink' | 'linkFailed' | 'failed' | null;

/**
 * Le panneau « Ton image » : les trois images de story en vignettes, puis le partage. Les trois sont fabriquées à l'ouverture, pour que le toucher
 * sur « Partager » ouvre le menu du téléphone sans rien attendre (le navigateur le refuse après un `await`).
 */
@Component({
  selector: 'app-story-sheet',
  imports: [TranslatePipe, ModalFrameComponent, ButtonComponent],
  providers: [DailyStoryShare],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-modal-frame [title]="'daily.story.sheetTitle' | translate">
      <div class="flex flex-col gap-4">
        @if (previews(); as all) {
          <div class="grid grid-cols-3 gap-2.5">
            @for (preview of all; track preview.variant) {
              <button type="button" class="flex flex-col items-center gap-2 cursor-pointer" [attr.aria-pressed]="selected() === preview.variant"
                (click)="selected.set(preview.variant)" [attr.data-testid]="'story-' + preview.variant">
                <img class="w-full aspect-9/16 rounded-lg" alt="" [src]="preview.url"
                  [style.border]="'2px solid ' + (selected() === preview.variant ? 'var(--color-accent-3)' : 'var(--border-neutral)')" />
                <span class="text-[13px] text-center leading-tight" [style.color]="selected() === preview.variant ? 'var(--color-accent-3)' : 'var(--text-muted)'">
                  {{ 'daily.story.variants.' + preview.variant | translate }}
                </span>
              </button>
            }
          </div>
        } @else if (notice() !== 'failed') {
          <p class="text-sm text-center py-8 text-(--text-muted)">{{ 'daily.story.preparing' | translate }}</p>
        }
        <p class="text-[13px] text-center text-(--text-muted)" role="status" data-testid="story-status">
          {{ 'daily.story.' + (notice() ?? 'linkHint') | translate }}
        </p>
        <button appButton variant="primary" size="lg" [block]="true" type="button" data-testid="story-send" [disabled]="!previews() || sending()" (click)="share()">
          {{ 'daily.story.button' | translate }}
        </button>
      </div>
    </app-modal-frame>
  `,
})
export class StorySheetComponent implements OnInit {
  private readonly data = inject<StorySheetData>(DIALOG_DATA);
  private readonly ref = inject(DialogRef);
  private readonly sharing = inject(DailyStoryShare);
  private readonly translate = inject(TranslateService);
  private readonly errorReporting = inject(ErrorReportingService);

  protected readonly previews = signal<readonly Preview[] | null>(null);
  /** « Le défi » d'abord : c'est celle qui donne envie de jouer. */
  protected readonly selected = signal<StoryVariant>('challenge');
  protected readonly notice = signal<Notice>(null);
  /** Un envoi à la fois : un second toucher ferait échouer le menu du téléphone, et l'image serait enregistrée à tort. */
  protected readonly sending = signal(false);
  private destroyed = false;

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      this.destroyed = true;
      this.previews()?.forEach(p => URL.revokeObjectURL(p.url));
    });
  }

  ngOnInit(): void {
    void this.render();
  }

  private async render(): Promise<void> {
    const texts = storyTexts(this.data.story, this.data.lang, (key, params) => this.translate.instant(key, params), formatSeconds);
    try {
      const files = await Promise.all(STORY_VARIANTS.map(async variant => ({
        variant,
        file: new File([await renderStoryImage(variant, this.data.story, texts)], `inseconds-${this.data.story.gameDay}-${variant}.png`, { type: 'image/png' }),
      })));
      // Fermé pendant le dessin : aucune adresse à créer, personne pour la libérer.
      if (!this.destroyed) this.previews.set(files.map(f => ({ ...f, url: URL.createObjectURL(f.file) })));
    } catch (error) {
      const name = error instanceof Error ? error.name : 'UnknownError';
      this.errorReporting.report({ source: 'js', message: `Story image failed (${name})` });
      this.notice.set('failed');
    }
  }

  protected async share(): Promise<void> {
    const preview = this.previews()?.find(p => p.variant === this.selected());
    if (!preview || this.sending()) return;
    this.sending.set(true);
    try {
      const { outcome, linkCopied } = await this.sharing.share(preview.file);
      if (outcome === 'cancelled') return;
      if (outcome === 'failed') this.notice.set('failed');
      else if (outcome === 'downloaded') this.notice.set(linkCopied ? 'downloaded' : 'downloadedNoLink');
      else if (!linkCopied) this.notice.set('linkFailed');
      else this.ref.close();
    } finally {
      this.sending.set(false);
    }
  }
}
