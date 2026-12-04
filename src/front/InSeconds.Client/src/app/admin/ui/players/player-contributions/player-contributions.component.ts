import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, input, signal } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { Contributor, GivenVote, Proposal, RECENT_PROPOSALS_SHOWN } from '../../../domain/contributions';

/**
 * La section « Contributions » de la feuille d'un compte qui a le droit de proposer : ses propositions comptées (toutes, ajoutées au pool,
 * écartées, en attente) puis les dernières, datées, avec leur décision ; « Tout l'historique » déplie ce que l'API rend (les 200 dernières).
 * Artiste et titre seulement : jamais d'email, de pochette ni d'extrait. Le composant n'appelle rien.
 */
@Component({
  selector: 'app-player-contributions',
  imports: [DatePipe, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block', 'data-testid': 'player-contributions' },
  template: `
    <h3 class="text-sm font-semibold pb-1" style="color:var(--text-muted)">{{ 'admin.players.contributions.title' | translate }}</h3>
    @if (contributor(); as c) {
      <dl class="m-0 text-sm" data-testid="contributions-counts">
        @for (row of rows(); track row.key) {
          <div class="flex items-center justify-between gap-3 py-2" style="border-top:1px solid var(--border-subtle)">
            <dt style="color:var(--text-hi)">{{ 'admin.players.contributions.' + row.key | translate }}</dt>
            <dd class="m-0 tabular-nums" [style.color]="row.key === 'added' && row.count > 0 ? 'var(--color-success)' : 'var(--text-body)'"
              [attr.data-testid]="'contributions-' + row.key">{{ row.count }}</dd>
          </div>
        }
      </dl>
      @if (c.recent.length > 0) {
        <h4 class="text-xs font-semibold pt-3 pb-1 m-0" style="color:var(--text-muted)">{{ 'admin.players.contributions.recent' | translate }}</h4>
        <ul class="flex flex-col text-sm" data-testid="contributions-recent">
          @for (p of shown(); track p.deezerTrackId + '|' + p.proposedAt) {
            <li class="flex items-start justify-between gap-3 py-2" style="border-top:1px solid var(--border-subtle)" data-testid="contribution">
              <span class="min-w-0 flex flex-col">
                <span class="wrap-anywhere" style="color:var(--text-hi)">{{ p.title }}</span>
                <span class="text-xs wrap-anywhere" style="color:var(--text-muted)">{{ p.artist }}</span>
              </span>
              <span class="shrink-0 text-right text-xs tabular-nums" [style.color]="p.outcome === 'added' ? 'var(--color-success)' : 'var(--text-muted)'"
                data-testid="contribution-status">{{ p.proposedAt | date:'dd/MM/yy' }} · {{ 'admin.players.contributions.outcome.' + p.outcome | translate }}</span>
            </li>
          }
        </ul>
        @if (c.recent.length > shownCount) {
          <button type="button" class="text-sm underline min-h-11 px-1" style="color:var(--text-muted)" [attr.aria-expanded]="all()" (click)="all.set(!all())"
            data-testid="contributions-all">{{ (all() ? 'admin.players.contributions.fewer' : 'admin.players.contributions.all') | translate }}</button>
        }
      }
      @if (c.voted > 0) {
        <h4 class="text-xs font-semibold pt-3 pb-1 m-0" style="color:var(--text-muted)" data-testid="contributions-voted">{{ 'admin.players.contributions.voted' | translate: { count: c.voted } }}</h4>
        <ul class="flex flex-col text-sm" data-testid="contributions-votes">
          @for (v of shownVotes(); track v.deezerTrackId) {
            <li class="flex flex-col gap-1 py-2" style="border-top:1px solid var(--border-subtle)" data-testid="contribution-vote">
              <span class="min-w-0 flex flex-col">
                <span class="wrap-anywhere" style="color:var(--text-hi)">{{ v.title }}</span>
                <span class="text-xs wrap-anywhere" style="color:var(--text-muted)">{{ v.artist }}</span>
              </span>
              <span class="text-xs tabular-nums wrap-anywhere" style="color:var(--text-muted)" data-testid="contribution-vote-status">
                {{ 'admin.players.contributions.choice.' + v.choice | translate }} · {{ v.votedAt | date:'dd/MM/yy' }} · {{ 'admin.players.contributions.outcome.' + v.outcome | translate }}</span>
            </li>
          }
        </ul>
        @if (c.votes.length > shownCount) {
          <button type="button" class="text-sm underline min-h-11 px-1" style="color:var(--text-muted)" [attr.aria-expanded]="allVotes()" (click)="allVotes.set(!allVotes())"
            data-testid="contributions-all-votes">{{ (allVotes() ? 'admin.players.contributions.fewer' : 'admin.players.contributions.all') | translate }}</button>
        }
      }
    } @else if (status() === 'error') {
      <p class="text-xs" style="color:var(--text-error)" role="alert" data-testid="contributions-error">{{ 'admin.players.contributions.error' | translate }}</p>
    } @else {
      <p class="text-xs" style="color:var(--text-muted)" role="status">{{ 'admin.players.contributions.loading' | translate }}</p>
    }
  `,
})
export class PlayerContributionsComponent {
  /** La fiche lue, ou `null` tant qu'aucune lecture n'a abouti. */
  readonly contributor = input<Contributor | null>(null);
  readonly status = input<'idle' | 'loading' | 'error'>('loading');

  protected readonly shownCount = RECENT_PROPOSALS_SHOWN;
  protected readonly all = signal(false);
  protected readonly allVotes = signal(false);

  protected readonly rows = computed(() => {
    const c = this.contributor();
    return c
      ? [
        { key: 'proposed', count: c.proposed },
        { key: 'added', count: c.added },
        { key: 'dismissed', count: c.dismissed },
        { key: 'pending', count: c.pending },
      ]
      : [];
  });

  protected readonly shownVotes = computed((): readonly GivenVote[] => {
    const votes = this.contributor()?.votes ?? [];
    return this.allVotes() ? votes : votes.slice(0, RECENT_PROPOSALS_SHOWN);
  });

  protected readonly shown = computed((): readonly Proposal[] => {
    const recent = this.contributor()?.recent ?? [];
    return this.all() ? recent : recent.slice(0, RECENT_PROPOSALS_SHOWN);
  });
}
