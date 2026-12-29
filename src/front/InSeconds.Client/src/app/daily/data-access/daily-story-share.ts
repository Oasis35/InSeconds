import { Injectable, inject } from '@angular/core';
import { ClipboardService } from '../../core/clipboard/clipboard.service';
import { FileShareOutcome, ShareService } from '../../core/share/share.service';
import { environment } from '../../../environments/environment';

/** Le lien à coller dans la story (autocollant « Lien » d'Instagram), marqué `utm_source=story`. */
export const STORY_LINK = `${environment.appUrl}/daily?utm_source=story`;

export interface StoryShareResult {
  readonly outcome: FileShareOutcome;
  readonly linkCopied: boolean;
}

/** Envoie une image de story : une image ne porte pas de lien cliquable, il est donc copié en même temps. */
@Injectable()
export class DailyStoryShare {
  private readonly clipboard = inject(ClipboardService);
  private readonly sharing = inject(ShareService);

  /** À appeler dans le clic, sans `await` avant : la copie et le menu de partage partent tous les deux de ce geste. */
  async share(file: File): Promise<StoryShareResult> {
    // La copie d'abord : une fois le menu ouvert, la page n'a plus le focus et le navigateur la refuserait.
    const copying = this.clipboard.copy(STORY_LINK);
    const sharing = this.sharing.shareFile(file);
    const [linkCopied, outcome] = await Promise.all([copying, sharing]);
    return { outcome, linkCopied };
  }
}
