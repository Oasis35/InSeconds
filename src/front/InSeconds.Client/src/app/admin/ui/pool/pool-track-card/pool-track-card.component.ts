import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { SecondsPipe } from '../../../../ui/format/seconds.pipe';
import { rateColor } from '../../../domain/challenge';
import { PoolTrack, answerCount, anyFoundRate, heardRate, heardSeconds, isSmallSample, missingDays, trackLabel } from '../../../domain/pool-track';
import { PoolRowActionsComponent } from '../pool-row-actions/pool-row-actions.component';
import { PoolStatusComponent } from '../pool-status/pool-status.component';

/**
 * Un morceau du pool en carte (téléphone, sous `lg` : le tableau n'y tient pas), sur deux rangées. La première : la case, l'écoute
 * (`PoolRowActionsComponent`, cyan, 44 px), le texte (artiste en gras qui ouvre la feuille de détail, titre dessous), puis modifier et supprimer sans contour à
 * droite. La seconde, sur une ligne : statut, extrait manquant et « artiste ou titre trouvé » avec son effectif (grisé sous trop peu
 * de réponses ; absent sans réponse), puis ce qu'il donne au Live (trouvé, écoute moyenne, votes) s'il y a été joué. Toute cible fait 44 px au moins.
 */
@Component({
  selector: 'li[appPoolTrackCard]',
  imports: [SecondsPipe, TranslatePipe, PoolStatusComponent, PoolRowActionsComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    'data-testid': 'pool-card',
    class: 'block pr-2 pb-2',
    style: 'border-top:1px solid var(--border-subtle)',
    '[style.background]': 'background()',
  },
  template: `
    <div class="flex items-center">
      <label class="shrink-0 w-11 h-11 flex items-center justify-center cursor-pointer">
        <input type="checkbox" [checked]="selected()" (change)="toggleSelection.emit()" [attr.aria-label]="label()" class="w-5 h-5 cursor-pointer accent-(--color-accent-3)" data-testid="card-select" />
      </label>
      <app-pool-row-actions group="listen" [track]="track()" [active]="active()" [playing]="playing()" [loading]="loading()" [failed]="failed()"
        (listen)="listen.emit()" />
      <button type="button" (click)="open.emit()" data-testid="open-track" class="flex-1 min-w-0 text-left min-h-11 pl-2 flex flex-col justify-center bg-transparent border-0 p-0"
        [class.opacity-60]="track().isDisabled">
        <span class="font-medium truncate text-(--text-hi)">{{ track().artist }}</span>
        <span class="text-sm truncate text-(--text-muted)">{{ track().title }}</span>
      </button>
      <app-pool-row-actions group="manage" [quiet]="true" [track]="track()" (edit)="edit.emit()" (delete)="delete.emit()" />
    </div>

    <div class="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs pl-[96px]" [class.opacity-60]="track().isDisabled">
      <app-pool-status [track]="track()" />
      @if (track().preview === 'missing') {
        <span class="inline-flex items-center gap-1 font-medium text-(--color-fail)" data-testid="card-preview-missing">
          <span class="w-1.5 h-1.5 rounded-full shrink-0 bg-(--color-fail)"></span> {{ 'admin.pool.previewMissing' | translate }}
          @if (missingFor(); as days) {
            <span class="font-normal text-(--text-muted)">{{ 'admin.pool.missingSince' | translate: { days } }}</span>
          }
        </span>
      }
      @if (rate(); as found) {
        <span class="tabular-nums" [style.color]="small() ? 'var(--text-faint)' : 'var(--text-muted)'" data-testid="card-found" [class.opacity-70]="small()">
          {{ 'admin.pool.colFound' | translate }} :
          <span [style.color]="small() ? 'var(--text-faint)' : rateColorOf(found.value)" data-testid="found-rate">{{ found.value }} %</span>
          · {{ 'admin.pool.answersCount' | translate: { count: answers() } }}
        </span>
      }
      @if (track().heard; as heard) {
        <span class="tabular-nums text-(--text-muted)" data-testid="card-live">
          {{ 'admin.pool.colLiveFound' | translate }} :
          @if (liveRate() !== null) {
            <span [style.color]="rateColorOf(liveRate()!)">{{ liveRate() }} %</span> · {{ 'admin.pool.liveListened' | translate: { duration: (liveSeconds()! | appSeconds), count: heard.answers } }}
          } @else {
            {{ 'admin.pool.liveTooFew' | translate: { count: heard.answers } }}
          }
        </span>
      }
      @if (track().feedback; as votes) {
        <span class="tabular-nums text-(--text-muted)" data-testid="card-votes">{{ 'admin.pool.cardVotes' | translate: { more: votes.more, less: votes.less } }}</span>
      }
    </div>
  `,
})
export class PoolTrackCardComponent {
  readonly track = input.required<PoolTrack>();
  readonly selected = input(false);
  /** L'instant d'« aujourd'hui » pour dire depuis combien de jours l'extrait manque : celui de l'affichage, que les tests remplacent. */
  readonly now = input<Date>(new Date());

  /** Le lecteur de la page a chargé l'extrait de ce morceau, il joue, son adresse se charge, sa dernière lecture a échoué. */
  readonly active = input(false);
  readonly playing = input(false);
  readonly loading = input(false);
  readonly failed = input(false);

  readonly toggleSelection = output();
  readonly open = output();
  readonly listen = output();
  readonly edit = output();
  readonly delete = output();

  protected readonly label = computed(() => trackLabel(this.track()));
  protected readonly rateColorOf = rateColor;
  protected readonly rate = computed(() => {
    const value = anyFoundRate(this.track());
    return value === null ? null : { value };
  });
  protected readonly answers = computed(() => answerCount(this.track()));
  protected readonly small = computed(() => isSmallSample(this.answers()));
  protected readonly liveRate = computed(() => heardRate(this.track()));
  protected readonly liveSeconds = computed(() => heardSeconds(this.track()));
  protected readonly missingFor = computed(() => {
    const days = missingDays(this.track(), this.now());
    return days !== null && days >= 1 ? days : null;
  });
  protected readonly background = computed(() => {
    return this.selected() ? 'rgb(var(--rgb-accent-3) / 0.08)' : null;
  });
}
