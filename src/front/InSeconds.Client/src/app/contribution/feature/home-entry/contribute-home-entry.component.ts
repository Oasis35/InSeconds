import { ChangeDetectionStrategy, Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { HOME_ENTRY_PLACEMENT } from '../../../core/shell/home-mode-entries/home-mode-entries';
import { SessionStore } from '../../../core/session/session.store';
import { BlockTileComponent } from '../../../ui/block-tile/block-tile.component';
import { ContributionWelcomeService } from '../../data-access/contribution-welcome.service';
import { ContributionApi } from '../../data-access/contribution.api';
import { provideContributionApi } from '../../data-access/contribution.providers';
import { WelcomeFlow } from '../welcome/welcome.flow';

/**
 * « Propose un morceau » sur l'accueil, juste sous le résultat du jour (entrée `HOME_MODE_ENTRIES`). Seulement une fois le défi fait (emplacement
 * `rest`, pour ne pas concurrencer « Commencer »), pour un compte qui a le droit `catalogue.contribute`, quand les propositions sont ouvertes,
 * tant que la popup de bienvenue n'a pas été vue et que la croix n'a pas été touchée. Une lecture en échec ne montre rien.
 */
@Component({
  selector: 'app-contribute-home-entry',
  imports: [BlockTileComponent, TranslatePipe],
  providers: [provideContributionApi()],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    @if (shown()) {
      <section class="mt-(--space-block) flex items-center gap-3.5" data-testid="contribute-invite">
        <app-block-tile [top]="'contribution.invite.tile' | translate" value="♪" />
        <div class="min-w-0 flex-1">
          <h2 class="font-(--font-display) text-lg min-[360px]:text-xl font-extrabold leading-tight text-(--text-hi)">{{ 'contribution.invite.title' | translate }}</h2>
          <p class="text-xs text-(--text-muted)">{{ 'contribution.invite.subtitle' | translate }}</p>
        </div>
        <button type="button" class="flex size-12 shrink-0 items-center justify-center rounded-full touch-manipulation" style="color:var(--text-on-orange);background:var(--fill-primary)"
                [attr.aria-label]="'contribution.invite.propose' | translate" data-testid="contribute-invite-open" (click)="open()">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>
        </button>
        <button type="button" class="-ml-2 -mr-3 flex size-11 shrink-0 items-center justify-center rounded-full text-(--text-muted) touch-manipulation"
                [attr.aria-label]="'contribution.invite.hide' | translate" data-testid="contribute-invite-hide" (click)="hide()">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>
        </button>
      </section>
    }
  `,
})
export class ContributeHomeEntryComponent {
  private readonly placement = inject(HOME_ENTRY_PLACEMENT);
  private readonly session = inject(SessionStore);
  private readonly welcome = inject(ContributionWelcomeService);
  private readonly api = inject(ContributionApi);
  private readonly flow = inject(WelcomeFlow);

  private readonly wanted = computed(() =>
    this.placement === 'rest' && this.session.has('catalogue.contribute') && !this.welcome.welcomeSeen() && !this.welcome.inviteHidden());
  private readonly proposalsOpen = signal(false);
  protected readonly shown = computed(() => this.wanted() && this.proposalsOpen());

  constructor() {
    effect(() => {
      if (this.wanted()) untracked(() => void this.load());
    });
  }

  protected open(): void {
    this.flow.open();
  }

  protected hide(): void {
    this.welcome.hideInvite();
  }

  private async load(): Promise<void> {
    try {
      this.proposalsOpen.set(await this.api.proposalsOpen());
    } catch {
      // L'invitation est un plus : sans réponse, l'accueil reste tel quel.
    }
  }
}
