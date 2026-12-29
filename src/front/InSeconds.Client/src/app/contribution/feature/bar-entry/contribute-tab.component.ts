import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { filter, map } from 'rxjs';
import { ContributionWelcomeService } from '../../data-access/contribution-welcome.service';
import { ContributionApi } from '../../data-access/contribution.api';
import { provideContributionApi } from '../../data-access/contribution.providers';
import { VoteCountService } from '../../data-access/vote-count.service';
import { WelcomeFlow } from '../welcome/welcome.flow';

/**
 * L'onglet « Contribuer » de la barre du bas, avant « Profil » (`BAR_CONTRIBUTE`, chargé pour un compte qui a le droit `catalogue.contribute`), au même dessin
 * que les autres onglets (`.bar-tab`, `styles.scss`). Une pastille ambre donne le nombre de morceaux à voter, relu à l'affichage et à chaque navigation
 * (l'écran « À voter » le tient à jour à chaque voix) ; un échec de lecture n'affiche rien.
 * Au premier toucher (hors de l'espace contributeur, propositions ouvertes), la popup de bienvenue passe devant (`WelcomeFlow`).
 */
@Component({
  selector: 'app-contribute-tab',
  imports: [TranslatePipe],
  providers: [provideContributionApi()],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <a href="/contribuer" (click)="follow($event)" data-testid="tab-contribute" [attr.aria-current]="active() ? 'page' : null"
       class="bar-tab" [class.bar-tab--active]="active()">
      <span class="relative" aria-hidden="true">
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18V5l8-2v7"/><circle cx="6" cy="18" r="3"/><path d="M15 17h6M18 14v6"/></svg>
        @if (count.toVote() > 0) {
          <span class="absolute -top-1.5 left-4 min-w-4 rounded-full bg-(--color-accent-3) px-1 text-center text-xs font-bold leading-4 text-(--text-on-orange)" data-testid="tab-contribute-count">{{ count.toVote() }}</span>
        }
      </span>
      <span>{{ 'contribution.tab' | translate }}</span>
      @if (count.toVote() > 0) { <span class="sr-only">{{ 'contribution.tabToVote' | translate: { count: count.toVote() } }}</span> }
    </a>
  `,
  styles: ':host { display: contents; }',
})
export class ContributeTabComponent implements OnInit {
  protected readonly count = inject(VoteCountService);
  private readonly api = inject(ContributionApi);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly welcome = inject(ContributionWelcomeService);
  private readonly flow = inject(WelcomeFlow);
  private readonly url = toSignal(
    this.router.events.pipe(filter((e): e is NavigationEnd => e instanceof NavigationEnd), map(e => e.urlAfterRedirects)),
    { initialValue: this.router.url },
  );
  protected readonly active = computed(() => /^\/contribuer(\/|$)/.test(this.url().split(/[?#]/)[0]));
  /** Les propositions sont-elles ouvertes ? Lu à l'affichage ; illisible vaut non, on ne promet alors rien. */
  private proposalsOpen: Promise<boolean> = Promise.resolve(false);
  private following = false;
  private latest = 0;

  ngOnInit(): void {
    void this.refresh();
    if (!this.welcome.welcomeSeen()) this.proposalsOpen = this.api.proposalsOpen().catch(() => false);
    // Les voix posées sur l'écran « À voter » tiennent déjà le nombre à jour ; une navigation ailleurs le relit (un morceau a pu entrer au vote).
    const subscription = this.router.events.pipe(filter(event => event instanceof NavigationEnd))
      .subscribe(() => void this.refresh());
    this.destroyRef.onDestroy(() => subscription.unsubscribe());
  }

  private voting(): boolean {
    return this.router.url.startsWith('/contribuer/voter');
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

  /** Sur « À voter », l'écran tient le nombre : on n'y lit rien, et une lecture partie avant d'y arriver ou dépassée par une autre est ignorée. */
  private async refresh(): Promise<void> {
    if (this.voting()) return;
    const latest = ++this.latest;
    try {
      const toVote = await this.api.countVotes();
      if (latest === this.latest && !this.voting()) this.count.set(toVote);
    } catch {
      // Sans le nombre, l'onglet reste simplement sans pastille.
    }
  }
}
