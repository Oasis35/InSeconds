import { Injectable, inject, signal } from '@angular/core';
import { StoragePort } from '../../core/storage/storage.port';

export const WELCOME_SEEN_KEY = 'inseconds.contribute.welcomeSeen';
export const INVITE_HIDDEN_KEY = 'inseconds.contribute.inviteHidden';

/**
 * Ce que ce navigateur a déjà vu de l'invitation à proposer des morceaux : la popup montrée une fois, le bloc de l'accueil masqué par sa croix.
 * À la racine : la popup ouverte depuis l'en-tête retire aussitôt le bloc de l'accueil. Rien n'est envoyé au serveur.
 */
@Injectable({ providedIn: 'root' })
export class ContributionWelcomeService {
  private readonly storage = inject(StoragePort);
  private readonly seen = signal(this.storage.get(WELCOME_SEEN_KEY) !== null);
  private readonly hidden = signal(this.storage.get(INVITE_HIDDEN_KEY) !== null);

  readonly welcomeSeen = this.seen.asReadonly();
  readonly inviteHidden = this.hidden.asReadonly();

  markWelcomeSeen(): void {
    this.storage.set(WELCOME_SEEN_KEY, '1');
    this.seen.set(true);
  }

  hideInvite(): void {
    this.storage.set(INVITE_HIDDEN_KEY, '1');
    this.hidden.set(true);
  }
}
