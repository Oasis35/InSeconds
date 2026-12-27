import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, inject } from '@angular/core';
import { NavigationEnd, Router } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { filter } from 'rxjs';
import { ContributionWelcomeService } from '../../data-access/contribution-welcome.service';
import { ContributionApi } from '../../data-access/contribution.api';
import { provideContributionApi } from '../../data-access/contribution.providers';
import { VoteCountService } from '../../data-access/vote-count.service';
import { WelcomeFlow } from '../welcome/welcome.flow';

/**
 * « Contribuer » dans l'en-tête, à côté d'« Admin » (`HEADER_CONTRIBUTE`, chargé pour un compte qui a le droit `catalogue.contribute`) : le mot
 * dans un rectangle à contour neutre, de la hauteur du rond Instagram, comme « Admin ». Sur un très petit téléphone, une note de musique le
 * remplace pour que l'en-tête ne déborde pas ; le nom accessible reste le mot. Une pastille ambre donne le nombre de morceaux à voter, relu à
 * l'affichage et à chaque navigation (l'écran « À voter » le tient à jour à chaque voix) ; un échec de lecture n'affiche rien.
 * Au premier toucher (hors de l'espace contributeur, propositions ouvertes), la popup de bienvenue passe devant (`WelcomeFlow`).
 */
@Component({
  selector: 'app-contribute-link',
  imports: [TranslatePipe],
  providers: [provideContributionApi()],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <a href="/contribuer" (click)="follow($event)" class="header-contribute" data-testid="header-contribute" [attr.aria-label]="'contribution.header.label' | translate">
      <span class="header-contribute-word" aria-hidden="true">{{ 'contribution.header.label' | translate }}</span>
      <span class="header-contribute-note" aria-hidden="true">♪</span>
      @if (count.toVote() > 0) {
        <span class="header-contribute-badge" data-testid="header-contribute-count" aria-hidden="true">{{ count.toVote() }}</span>
      }
    </a>
  `,
  styles: `
    :host { display: contents; }
    .header-contribute {
      display: flex; align-items: center; justify-content: center; height: 2.5rem; padding: 0 0.875rem; flex-shrink: 0;
      border-radius: var(--radius-button); border: 1px solid var(--border-neutral); color: var(--text-light);
      font-size: 0.875rem; font-weight: 500; text-decoration: none; white-space: nowrap; touch-action: manipulation;
    }
    .header-contribute:hover { opacity: 0.7; }
    .header-contribute:focus-visible { outline: 2px solid var(--color-accent-3); outline-offset: 2px; }
    .header-contribute { position: relative; }
    .header-contribute-badge {
      position: absolute; top: -0.375rem; right: -0.375rem; min-width: 1.125rem; height: 1.125rem; padding: 0 0.25rem; display: flex; align-items: center;
      justify-content: center; border-radius: 9999px; background: var(--color-accent-3); color: var(--text-on-orange); font-size: 0.6875rem; font-weight: 700;
    }
    .header-contribute-note { display: none; }
    @media (max-width: 359px) {
      .header-contribute { padding: 0 0.75rem; }
      .header-contribute-word { display: none; }
      .header-contribute-note { display: inline; }
    }
  `,
})
export class ContributeLinkComponent implements OnInit {
  protected readonly count = inject(VoteCountService);
  private readonly api = inject(ContributionApi);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly welcome = inject(ContributionWelcomeService);
  private readonly flow = inject(WelcomeFlow);
  /** Les propositions sont-elles ouvertes ? Lu à l'affichage ; illisible vaut non, on ne promet alors rien. */
  private proposalsOpen: Promise<boolean> = Promise.resolve(false);
  private following = false;

  ngOnInit(): void {
    void this.refresh();
    if (!this.welcome.welcomeSeen()) this.proposalsOpen = this.api.proposalsOpen().catch(() => false);
    // Les voix posées sur l'écran « À voter » tiennent déjà le nombre à jour ; une navigation ailleurs le relit (un morceau a pu entrer au vote).
    const subscription = this.router.events.pipe(filter(event => event instanceof NavigationEnd && !event.urlAfterRedirects.startsWith('/contribuer/voter')))
      .subscribe(() => void this.refresh());
    this.destroyRef.onDestroy(() => subscription.unsubscribe());
  }

  protected follow(event: MouseEvent): void {
    // Un clic « ouvrir ailleurs » reste celui d'un lien ordinaire.
    if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    void this.welcomeOrGo();
  }

  private async welcomeOrGo(): Promise<void> {
    // Un second toucher pendant que le statut est en vol ne fait rien (une seule popup).
    if (this.following) return;
    this.following = true;
    try {
      const from = this.router.url;
      const invite = !this.welcome.welcomeSeen() && !from.startsWith('/contribuer') && (await this.proposalsOpen);
      // Le joueur est parti ailleurs en attendant : on ne l'en arrache pas.
      if (this.router.url !== from) return;
      if (invite && !this.welcome.welcomeSeen()) this.flow.open();
      else await this.router.navigateByUrl('/contribuer');
    } finally {
      this.following = false;
    }
  }

  private async refresh(): Promise<void> {
    try {
      this.count.set(await this.api.countVotes());
    } catch {
      // Sans le nombre, le bouton reste simplement sans pastille.
    }
  }
}
