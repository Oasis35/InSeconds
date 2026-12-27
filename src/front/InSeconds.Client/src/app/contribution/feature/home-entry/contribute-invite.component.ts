import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { BlockTileComponent } from '../../../ui/block-tile/block-tile.component';
import { ContributionWelcomeService } from '../../data-access/contribution-welcome.service';
import { ContributionApi } from '../../data-access/contribution.api';
import { provideContributionApi } from '../../data-access/contribution.providers';
import { WelcomeFlow } from '../welcome/welcome.flow';

/** Le bloc « Propose un morceau » : « + » ouvre la popup de bienvenue, la croix le masque. Rien tant que les propositions ne sont pas dites ouvertes. */
@Component({
  selector: 'app-contribute-invite',
  imports: [BlockTileComponent, TranslatePipe],
  providers: [provideContributionApi()],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    @if (proposalsOpen()) {
      <section class="mt-(--space-block) flex items-center gap-3.5" data-testid="contribute-invite">
        <app-block-tile [top]="'contribution.invite.tile' | translate" value="♪" />
        <div class="min-w-0 flex-1">
          <h2 class="font-(--font-display) text-lg min-[360px]:text-xl font-extrabold leading-tight text-(--text-hi)">{{ 'contribution.invite.title' | translate }}</h2>
          <p class="text-sm leading-snug text-(--text-muted)">{{ 'contribution.invite.subtitle' | translate }}</p>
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
export class ContributeInviteComponent implements OnInit {
  private readonly welcome = inject(ContributionWelcomeService);
  private readonly api = inject(ContributionApi);
  private readonly flow = inject(WelcomeFlow);

  protected readonly proposalsOpen = signal(false);

  async ngOnInit(): Promise<void> {
    try {
      this.proposalsOpen.set(await this.api.proposalsOpen());
    } catch {
      // L'invitation est un plus : sans réponse, l'accueil reste tel quel.
    }
  }

  protected open(): void {
    this.flow.open();
  }

  protected hide(): void {
    this.welcome.hideInvite();
  }
}
