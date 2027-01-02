import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, Injector, OnInit, afterNextRender, inject } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { AudioPreviewPlayer } from '../../../core/audio-preview/audio-preview.player';
import { errorMessageKey } from '../../../core/errors/error-messages';
import { ButtonComponent } from '../../../ui/button/button.component';
import { DecorBackgroundComponent } from '../../../ui/decor-background/decor-background.component';
import { vibrate } from '../../../ui/motion/haptics';
import { dealIn, tossAside } from '../../../ui/motion/motion';
import { ErrorMessageComponent } from '../../../ui/error-message/error-message.component';
import { VoterStore } from '../../data-access/voter.store';
import { VoteChoice, VoteTrack, voteSubtitle } from '../../domain/vote';
import { ContribPlayButtonComponent } from '../contrib-tabs/contrib-play-button.component';
import { ContribHeaderComponent } from '../contrib-tabs/contrib-header.component';

/** Le côté de chaque réponse, dans l'ordre des boutons. */
const SIDES: Readonly<Record<VoteChoice, 'left' | 'down' | 'right'>> = { yes: 'left', no: 'down', unknown: 'right' };

/**
 * « À voter » (`/contribuer/voter`) : un morceau à la fois (« 1 sur 3 », grand ▶, « Tu le reconnais ? »), trois réponses de même poids
 * (« Oui », « Non, mais je le connais », « Jamais entendu ») ; un tap enregistre et passe au suivant, « Annuler » rouvre le morceau quelques secondes, toucher sa
 * réponse dans « Tes votes » rouvre un morceau déjà voté. Aucune pochette (piège 47) ; on ne voit jamais les voix des autres (piège 54).
 */
@Component({
  selector: 'app-voter-page',
  imports: [TranslatePipe, ButtonComponent, DecorBackgroundComponent, ErrorMessageComponent, ContribHeaderComponent, ContribPlayButtonComponent],
  providers: [VoterStore, AudioPreviewPlayer],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './voter.page.html',
  styles: `
    .voter-card { display: flex; flex-direction: column; align-items: center; gap: 0.875rem; text-align: center; }
    .voter-change {
      min-height: 2.75rem; max-width: 7.5rem; flex-shrink: 0; border: 0; background: transparent; cursor: pointer; text-align: right; touch-action: manipulation;
      font-size: 0.875rem; color: var(--color-accent-3);
    }
    .voter-change:disabled { opacity: 0.45; cursor: not-allowed; }
  `,
})
export class VoterPage implements OnInit {
  protected readonly store = inject(VoterStore);
  protected readonly player = inject(AudioPreviewPlayer);
  protected readonly errorMessageKey = errorMessageKey;
  protected readonly subtitle = voteSubtitle;
  protected readonly choices: readonly VoteChoice[] = ['yes', 'no', 'unknown'];
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);
  private readonly destroyRef = inject(DestroyRef);

  ngOnInit(): void {
    void this.store.load();
  }

  protected listen(track: VoteTrack): void {
    void this.player.listen(String(track.candidateId), () => this.store.previewUrlOf(track));
  }

  protected answer(track: VoteTrack, choice: VoteChoice): void {
    this.player.stop();
    void this.cast(track, choice);
  }

  /** La carte ne part (du côté du bouton touché) qu'une fois la voix reçue par le serveur : un refus la laisse en place, avec son message. */
  private async cast(track: VoteTrack, choice: VoteChoice): Promise<void> {
    // Le joueur a pu quitter l'écran pendant l'envoi : rien à animer.
    if (!(await this.store.vote(track, choice)) || this.destroyRef.destroyed) return;
    vibrate('light');
    // L'affichage n'a pas encore suivi le store : c'est bien le morceau voté qu'on voit partir.
    const shown = () => this.host.nativeElement.querySelector<HTMLElement>('[data-motion="voter-track"]');
    const leaving = shown();
    if (leaving) tossAside(leaving, SIDES[choice]);
    afterNextRender(() => {
      const next = shown();
      if (next) dealIn(next);
    }, { injector: this.injector });
  }

  /** « Annuler » change de morceau : l'extrait en cours (celui de la carte suivante) se coupe. */
  protected undo(): void {
    this.player.stop();
    this.store.undo();
  }

  /** Rouvre un morceau déjà voté, et remonte à lui : la liste des votes peut être longue. */
  protected change(track: VoteTrack): void {
    this.player.stop();
    this.store.edit(track.candidateId);
    window.scrollTo({ top: 0 });
    // La ligne touchée quitte la liste : le focus va au ▶ du morceau rouvert.
    afterNextRender(() => this.host.nativeElement.querySelector<HTMLElement>('[data-testid="voter-play"]')?.focus(), { injector: this.injector });
  }

  protected choiceKey(choice: VoteChoice | null): string {
    return `contribution.vote.choice.${choice ?? 'unknown'}`;
  }
}
