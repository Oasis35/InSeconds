import { ChangeDetectionStrategy, Component, OnInit, inject } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { AudioPreviewPlayer } from '../../../core/audio-preview/audio-preview.player';
import { errorMessageKey } from '../../../core/errors/error-messages';
import { AccountLinkComponent } from '../../../core/shell/account-link/account-link.component';
import { InstagramLinkComponent } from '../../../core/shell/instagram-link/instagram-link.component';
import { BrandComponent } from '../../../ui/brand/brand.component';
import { ButtonComponent } from '../../../ui/button/button.component';
import { DecorBackgroundComponent } from '../../../ui/decor-background/decor-background.component';
import { ErrorMessageComponent } from '../../../ui/error-message/error-message.component';
import { VoterStore } from '../../data-access/voter.store';
import { VoteChoice, VoteTrack, voteSubtitle } from '../../domain/vote';
import { ContribTabsComponent } from '../contrib-tabs/contrib-tabs.component';

/**
 * « À voter » (`/contribuer/voter`) : une carte « Tu le reconnais ? » avec ▶, trois réponses (« Oui, je le reconnais », « Non », « Je ne connais
 * pas ») ; un tap enregistre et passe au suivant, « Annuler » rouvre le morceau quelques secondes, « Changer mon vote » rouvre un morceau déjà
 * voté. Aucune pochette (piège 47) ; on ne voit jamais les voix des autres (piège 54).
 */
@Component({
  selector: 'app-voter-page',
  imports: [TranslatePipe, BrandComponent, ButtonComponent, DecorBackgroundComponent, ErrorMessageComponent, AccountLinkComponent, InstagramLinkComponent, ContribTabsComponent],
  providers: [VoterStore, AudioPreviewPlayer],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './voter.page.html',
  styles: `
    .voter-card { display: flex; flex-direction: column; gap: 1rem; padding: 1.25rem; border-radius: var(--radius-card); border: 1px solid var(--border-subtle); }
    .voter-play {
      display: flex; align-items: center; justify-content: center; width: 3.25rem; height: 3.25rem; flex-shrink: 0; border-radius: 9999px;
      border: 1px solid var(--color-accent-2); color: var(--color-accent-2); background: transparent; touch-action: manipulation;
    }
    .voter-play:focus-visible { outline: 2px solid var(--color-accent-3); outline-offset: 2px; }
    .voter-progress { height: 4px; border-radius: 9999px; background: var(--border-subtle); overflow: hidden; }
    .voter-progress > span { display: block; height: 100%; background: var(--color-accent-2); }
  `,
})
export class VoterPage implements OnInit {
  protected readonly store = inject(VoterStore);
  protected readonly player = inject(AudioPreviewPlayer);
  protected readonly errorMessageKey = errorMessageKey;
  protected readonly subtitle = voteSubtitle;

  ngOnInit(): void {
    void this.store.load();
  }

  protected listen(track: VoteTrack): void {
    void this.player.listen(String(track.candidateId), () => this.store.previewUrlOf(track));
  }

  protected answer(track: VoteTrack, choice: VoteChoice): void {
    this.player.stop();
    void this.store.vote(track, choice);
  }

  protected choiceKey(choice: VoteChoice | null): string {
    return `contribution.vote.choice.${choice ?? 'unknown'}`;
  }
}
