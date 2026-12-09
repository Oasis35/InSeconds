import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { SessionStore } from '../../../core/session/session.store';
import { BrandComponent } from '../../../ui/brand/brand.component';
import { ButtonComponent } from '../../../ui/button/button.component';
import { DecorBackgroundComponent } from '../../../ui/decor-background/decor-background.component';
import { ChallengeShare } from '../../data-access/challenge-share';
import { CreateOutcome, PlaylistsApi } from '../../data-access/playlists.api';
import { CreatedChallenge, PLAYLIST_INPUT_MAX, isLooping, isPlaylistInputValid } from '../../domain/challenge';
import { PlaylistCoverComponent } from '../../ui/playlist-cover/playlist-cover.component';

/** Le message de chaque issue qui n'est pas une réussite (« error » : une erreur à réessayer). */
function messageKey(outcome: Exclude<CreateOutcome, { kind: 'ok' }>): string {
  switch (outcome.kind) {
    case 'error': return 'playlists.create.failed';
    case 'too_many_requests': return 'errors.common.too_many_requests';
    default: return `errors.playlists.${outcome.kind}`;
  }
}

/**
 * La création d'un défi sur playlist (`/playlists/new`) : on colle le lien d'une playlist Deezer publique, le serveur en tire 5 morceaux et rend le
 * « défi prêt » (titre, image, morceaux vus, « Envoyer à mes amis », « Tirer 5 autres »). Le serveur décide de tout : le droit testeur, la limite de défis, ce qu'est une
 * playlist valide. Le texte collé n'est jamais gardé ni remonté.
 */
@Component({
  selector: 'app-new-challenge-page',
  imports: [TranslatePipe, RouterLink, DecorBackgroundComponent, BrandComponent, ButtonComponent, PlaylistCoverComponent],
  providers: [ChallengeShare],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './new-challenge.page.html',
})
export class NewChallengePage {
  protected readonly session = inject(SessionStore);
  protected readonly share = inject(ChallengeShare);
  private readonly api = inject(PlaylistsApi);

  protected readonly maxLength = PLAYLIST_INPUT_MAX;
  protected readonly text = signal('');
  /** « Lecture de la playlist… » : une création ou un nouveau tirage est en cours (le serveur lit Deezer). */
  protected readonly busy = signal(false);
  /** La clé de traduction du refus de la dernière demande, `null` sans refus. */
  protected readonly error = signal<string | null>(null);
  /** Le défi prêt ; `null` tant que le formulaire est affiché. */
  protected readonly challenge = signal<CreatedChallenge | null>(null);
  protected readonly looping = computed(() => {
    const current = this.challenge();
    return current !== null && isLooping(current);
  });

  protected async create(): Promise<void> {
    if (this.busy()) return;
    if (!isPlaylistInputValid(this.text())) {
      this.error.set('errors.playlists.invalid_playlist');
      return;
    }
    await this.run(() => this.api.create(this.text()));
  }

  /** « Tirer 5 autres » : un nouveau lien sur la même playlist. */
  protected async redraw(): Promise<void> {
    const current = this.challenge();
    if (this.busy() || current === null) return;
    await this.run(() => this.api.redraw(current.code));
  }

  /** « Ajoute une autre playlist pour varier » : retour au formulaire, avec un champ vide. */
  protected another(): void {
    this.challenge.set(null);
    this.text.set('');
    this.error.set(null);
  }

  protected send(current: CreatedChallenge): void {
    void this.share.send(current);
  }

  private async run(call: () => Promise<CreateOutcome>): Promise<void> {
    this.busy.set(true);
    this.error.set(null);
    const outcome = await call();
    this.busy.set(false);
    if (outcome.kind === 'ok') {
      this.share.reset();
      this.challenge.set(outcome.challenge);
    } else {
      this.error.set(messageKey(outcome));
    }
  }
}
