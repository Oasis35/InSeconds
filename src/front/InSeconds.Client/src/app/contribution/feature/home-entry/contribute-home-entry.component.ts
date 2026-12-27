import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { HOME_ENTRY_PLACEMENT } from '../../../core/shell/home-mode-entries/home-mode-entries';
import { SessionStore } from '../../../core/session/session.store';
import { ContributionWelcomeService } from '../../data-access/contribution-welcome.service';
import { ContributeInviteComponent } from './contribute-invite.component';

/**
 * L'entrée des contributeurs sur l'accueil (`HOME_MODE_ENTRIES`), juste sous le résultat du jour. Seulement une fois le défi fait (emplacement
 * `rest`, pour ne pas concurrencer « Commencer »), pour un compte qui a le droit `catalogue.contribute`, tant que la popup de bienvenue n'a pas
 * été vue et que la croix n'a pas été touchée. Le bloc lui-même est différé : les autres joueurs ne le téléchargent pas.
 */
@Component({
  selector: 'app-contribute-home-entry',
  imports: [ContributeInviteComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    @if (wanted()) {
      @defer (on immediate) {
        <app-contribute-invite />
      }
    }
  `,
})
export class ContributeHomeEntryComponent {
  private readonly placement = inject(HOME_ENTRY_PLACEMENT);
  private readonly session = inject(SessionStore);
  private readonly welcome = inject(ContributionWelcomeService);

  protected readonly wanted = computed(() =>
    this.placement === 'rest' && this.session.has('catalogue.contribute') && !this.welcome.welcomeSeen() && !this.welcome.inviteHidden());
}
