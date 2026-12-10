import { Injectable, inject, signal } from '@angular/core';
import { TranslateService } from '@ngx-translate/core';
import { ShareService } from '../../core/share/share.service';
import { environment } from '../../../environments/environment';
import { FormatDuration, ShareTrack, shareLines } from '../../gameplay/domain/share-text';
import { CreatedChallenge, challengeUrl } from '../domain/challenge';

/** Le texte envoyé à un ami : une phrase avec le titre de la playlist, puis le lien du défi. */
export function challengeShareText(challenge: Pick<CreatedChallenge, 'title' | 'code'>, t: (key: string, params?: Record<string, unknown>) => string): string {
  return [t('playlists.share.text', { title: challenge.title }), challengeUrl(environment.appUrl, challenge.code)].join('\n');
}

/**
 * L'envoi du lien d'un défi, par le menu de partage du téléphone ou sinon dans le presse-papier, et l'état du bouton (copié, échec) pour
 * quelques secondes. À appeler dans le clic.
 */
@Injectable()
export class ChallengeShare {
  private readonly sharing = inject(ShareService);
  private readonly translate = inject(TranslateService);

  private readonly _copied = signal(false);
  private readonly _failed = signal(false);
  readonly copied = this._copied.asReadonly();
  readonly failed = this._failed.asReadonly();

  /** Efface l'état « copié » : le défi montré a changé. */
  reset(): void {
    this._copied.set(false);
    this._failed.set(false);
  }

  async send(challenge: Pick<CreatedChallenge, 'title' | 'code'>): Promise<void> {
    await this.deliver(challengeShareText(challenge, (key, params) => this.translate.instant(key, params)));
  }

  /**
   * L'envoi du résultat d'une partie : le score et le nom de la playlist, une ligne par morceau (`✅`/`❌` de l'artiste puis du titre, palier écouté)
   * et le lien du défi, pour que l'ami joue les mêmes morceaux. `formatDuration` met le palier au format de la langue (`data-access` ne voit pas `ui`).
   */
  async sendResult(challenge: Pick<CreatedChallenge, 'title' | 'code'>, tracks: readonly ShareTrack[], score: number, formatDuration: FormatDuration): Promise<void> {
    const lang = this.translate.getCurrentLang() ?? 'fr';
    const header = this.translate.instant('playlists.share.result', { score: new Intl.NumberFormat(lang).format(score), title: challenge.title });
    await this.deliver([header, ...shareLines(tracks, formatDuration, lang), challengeUrl(environment.appUrl, challenge.code)].join('\n'));
  }

  private async deliver(text: string): Promise<void> {
    const outcome = await this.sharing.share(text);
    if (outcome !== 'copied' && outcome !== 'failed') return;
    const flag = outcome === 'copied' ? this._copied : this._failed;
    flag.set(true);
    setTimeout(() => flag.set(false), outcome === 'copied' ? 2000 : 3000);
  }
}
