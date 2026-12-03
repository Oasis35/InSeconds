import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { AudioPreviewPlayer } from '../../../core/audio-preview/audio-preview.player';
import { errorMessageKey } from '../../../core/errors/error-messages';
import { AccountLinkComponent } from '../../../core/shell/account-link/account-link.component';
import { InstagramLinkComponent } from '../../../core/shell/instagram-link/instagram-link.component';
import { BrandComponent } from '../../../ui/brand/brand.component';
import { ButtonComponent } from '../../../ui/button/button.component';
import { DecorBackgroundComponent } from '../../../ui/decor-background/decor-background.component';
import { ErrorMessageComponent } from '../../../ui/error-message/error-message.component';
import { ContribTabsComponent } from '../contrib-tabs/contrib-tabs.component';
import { ProposerStore } from '../../data-access/proposer.store';
import { ContribTrack, MAX_QUERY_LENGTH, isSearchable, trackSubtitle } from '../../domain/contrib-track';

/**
 * « Proposer » (`/contribuer`, réservé au droit `catalogue.contribute`) : un champ de recherche Deezer, des résultats sans pochette (piège 47), un
 * ▶ par ligne (un seul son à la fois) et « Proposer », qui devient « Reçu ». « Reçu » est la seule réponse : le contributeur n'apprend rien du
 * pool (piège 54). Une panne de Deezer se dit, avec « Réessayer ».
 */
@Component({
  selector: 'app-proposer-page',
  imports: [TranslatePipe, BrandComponent, ButtonComponent, DecorBackgroundComponent, ErrorMessageComponent, AccountLinkComponent, InstagramLinkComponent, ContribTabsComponent],
  providers: [ProposerStore, AudioPreviewPlayer],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './proposer.page.html',
  styles: `
    .proposer-play {
      display: flex; align-items: center; justify-content: center; width: 2.75rem; height: 2.75rem; flex-shrink: 0; border-radius: 9999px;
      border: 1px solid var(--color-accent-2); color: var(--color-accent-2); background: transparent; touch-action: manipulation;
    }
    .proposer-play:focus-visible { outline: 2px solid var(--color-accent-3); outline-offset: 2px; }
    .proposer-received {
      display: inline-flex; align-items: center; gap: 0.375rem; height: 2.25rem; padding: 0 0.875rem; flex-shrink: 0; border-radius: var(--radius-button);
      border: 1px solid var(--color-success); color: var(--color-success); font-size: 0.875rem; font-weight: 700; text-transform: uppercase; letter-spacing: 0.04em;
    }
  `,
})
export class ProposerPage {
  protected readonly store = inject(ProposerStore);
  protected readonly player = inject(AudioPreviewPlayer);
  protected readonly maxLength = MAX_QUERY_LENGTH;
  protected readonly errorMessageKey = errorMessageKey;
  protected readonly subtitle = trackSubtitle;

  /** Une recherche est en attente de texte : ni résultat ni erreur à montrer. */
  protected searchable(): boolean {
    return isSearchable(this.store.query());
  }

  protected listen(track: ContribTrack): void {
    void this.player.listen(String(track.deezerTrackId), () => this.store.previewUrlOf(track));
  }
}
