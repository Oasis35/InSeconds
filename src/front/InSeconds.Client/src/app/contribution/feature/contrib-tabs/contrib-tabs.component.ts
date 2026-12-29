import { ChangeDetectionStrategy, Component, OnInit, inject } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { ContributionApi } from '../../data-access/contribution.api';
import { VoteCountService } from '../../data-access/vote-count.service';

/** Les deux onglets de l'espace contributeur : « Proposer » et « À voter » (avec le nombre de morceaux qui attendent une voix). */
@Component({
  selector: 'app-contrib-tabs',
  imports: [RouterLink, RouterLinkActive, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <nav class="contrib-tabs" [attr.aria-label]="'contribution.tabs.label' | translate">
      <a routerLink="/contribuer" class="contrib-tab" data-testid="tab-proposer" routerLinkActive="is-active" ariaCurrentWhenActive="page"
         [routerLinkActiveOptions]="{ exact: true }">{{ 'contribution.tabs.proposer' | translate }}</a>
      <a routerLink="/contribuer/voter" class="contrib-tab" data-testid="tab-voter" routerLinkActive="is-active" ariaCurrentWhenActive="page">
        {{ 'contribution.tabs.voter' | translate }}
        @if (count.toVote() > 0) {
          <span class="contrib-badge" data-testid="tab-voter-count">{{ count.toVote() }}</span>
        }
      </a>
    </nav>
  `,
  styles: `
    .contrib-tabs { display: flex; border-bottom: 1px solid var(--border-subtle); }
    .contrib-tab {
      display: inline-flex; align-items: center; justify-content: center; gap: 0.5rem; flex: 1; height: 3rem; border-bottom: 3px solid transparent;
      color: var(--text-muted); font-weight: 600; text-decoration: none; touch-action: manipulation;
    }
    .contrib-tab.is-active { border-bottom-color: var(--color-accent-3); color: var(--text-hi); }
    .contrib-tab:focus-visible { outline: 2px solid var(--color-accent-3); outline-offset: -2px; }
    .contrib-badge {
      min-width: 1.5rem; height: 1.5rem; padding: 0 0.375rem; display: inline-flex; align-items: center; justify-content: center;
      border-radius: 9999px; background: var(--color-accent-3); color: var(--text-on-orange); font-size: 0.8125rem; font-weight: 700;
    }
  `,
})
export class ContribTabsComponent implements OnInit {
  protected readonly count = inject(VoteCountService);
  private readonly api = inject(ContributionApi);

  ngOnInit(): void {
    // Un échec de lecture : la pastille garde ce qu'elle avait.
    this.api.countVotes().then(count => this.count.set(count), () => undefined);
  }
}
