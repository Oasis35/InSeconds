import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { PlayerCountFilter, PlayerSort } from '../../../domain/registered-player';
import { CountChipComponent } from '../../count-chip/count-chip.component';

/**
 * Les pastilles-compteurs de l'onglet Joueurs, qui sont des filtres : « Tous · N » (les défait tous), « Récents · N » (inscrits depuis une semaine)
 * « Testeurs · N » (le droit d'accès aux fonctions en test), « Notifications · N » et « Contributeurs · N » (le droit de proposer des morceaux). Un compteur à zéro disparaît, sauf s'il est le filtre en cours. À côté, le tri : les derniers
 * inscrits d'abord, ou les plus récemment vus (l'ordre de l'API). Les séries (1 jour, 2 à 6, 7 et plus) sont des filtres du même ordre, posés par
 * le bloc des séries ; « Tous » est allumé tant qu'aucun filtre n'est posé.
 */
@Component({
  selector: 'app-players-filters',
  imports: [TranslatePipe, CountChipComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex flex-wrap items-center gap-x-3 gap-y-2', 'data-testid': 'players-filters' },
  template: `
    <div class="flex flex-wrap items-center gap-2" role="group" [attr.aria-label]="'admin.players.countFilters' | translate">
      <button type="button" appCountChip data-testid="count-filter-all" [active]="active() === null" (click)="cleared.emit()">
        {{ 'admin.players.totalCount' | translate: { count: totalCount() } }}
      </button>
      @if (recentCount() > 0 || active() === 'recent') {
        <button type="button" appCountChip data-testid="count-filter-recent" [active]="active() === 'recent'" (click)="toggled.emit('recent')">
          {{ 'admin.players.recentCount' | translate: { count: recentCount() } }}
        </button>
      }
      @if (testerCount() > 0 || active() === 'testers') {
        <button type="button" appCountChip data-testid="count-filter-testers" [active]="active() === 'testers'" (click)="toggled.emit('testers')">
          {{ 'admin.players.testerCount' | translate: { count: testerCount() } }}
        </button>
      }
      @if (contributorCount() > 0 || active() === 'contributors') {
        <button type="button" appCountChip data-testid="count-filter-contributors" [active]="active() === 'contributors'" (click)="toggled.emit('contributors')">
          {{ 'admin.players.contributorCount' | translate: { count: contributorCount() } }}
        </button>
      }
      @if (notifiedCount() > 0 || active() === 'notified') {
        <button type="button" appCountChip data-testid="count-filter-notified" [active]="active() === 'notified'" (click)="toggled.emit('notified')">
          {{ 'admin.players.notifiedCount' | translate: { count: notifiedCount() } }}
        </button>
      }
    </div>
    <button type="button" appCountChip data-testid="sort-created" [active]="sort() === 'created'" (click)="sortToggled.emit()">
      {{ 'admin.players.sortCreated' | translate }}
    </button>
  `,
})
export class PlayersFiltersComponent {
  readonly totalCount = input.required<number>();
  readonly recentCount = input.required<number>();
  readonly testerCount = input.required<number>();
  readonly contributorCount = input.required<number>();
  /** Les comptes qui reçoivent des notifications. */
  readonly notifiedCount = input(0);
  /** Le filtre de compteur en cours, `null` : tous les comptes. */
  readonly active = input<PlayerCountFilter | null>(null);
  readonly sort = input<PlayerSort>('lastSeen');

  readonly toggled = output<'recent' | 'testers' | 'contributors' | 'notified'>();
  readonly cleared = output();
  readonly sortToggled = output();
}
