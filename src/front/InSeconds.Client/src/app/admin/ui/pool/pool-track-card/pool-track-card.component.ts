import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { rateColor } from '../../../domain/challenge';
import { ModeUsage, PoolTrack, answerCount, anyFoundRate, isSmallSample, missingDays, trackLabel, usageOf } from '../../../domain/pool-track';
import { POOL_VIEW, modeView } from '../../../domain/pool-views';
import { PoolRowActionsComponent } from '../pool-row-actions/pool-row-actions.component';
import { PoolStatusComponent } from '../pool-status/pool-status.component';

/**
 * Un morceau du pool en carte (téléphone, sous `lg` : le tableau à neuf colonnes n'y tient pas). Sur le modèle de la carte d'un joueur : le nom de
 * l'artiste (qui ouvre la feuille de détail) et le titre, puis le statut, l'extrait et les modes qui l'ont joué, puis
 * « artiste ou titre trouvé » avec son effectif (grisé quand il repose sur trop peu de réponses, « - » sans réponse), puis la rangée d'actions
 * (`PoolRowActionsComponent` : écouter dans la carte, modifier, supprimer). Dans la vue d'un mode, seules les dates et
 * le nombre d'apparitions de ce mode. La case à cocher (44 px) ne sert que dans la vue générale ; toute cible fait 44 px au moins.
 */
@Component({
  selector: 'li[appPoolTrackCard]',
  imports: [TranslatePipe, PoolStatusComponent, PoolRowActionsComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    'data-testid': 'pool-card',
    class: 'flex items-start gap-1 pr-4',
    style: 'border-top:1px solid var(--border-subtle)',
    '[class.pl-4]': '!isPool()',
    '[style.background]': 'background()',
  },
  template: `
    @if (isPool()) {
      <label class="shrink-0 w-11 h-11 flex items-center justify-center cursor-pointer">
        <input type="checkbox" [checked]="selected()" (change)="toggleSelection.emit()" [attr.aria-label]="label()" class="w-5 h-5 cursor-pointer accent-(--color-accent-3)" data-testid="card-select" />
      </label>
    }
    <div class="flex-1 min-w-0 py-1.5 flex flex-col gap-1" [class.opacity-60]="track().isDisabled">
      <button type="button" (click)="open.emit()" data-testid="open-track" class="text-left min-h-11 w-full flex flex-col justify-center bg-transparent border-0 p-0">
        <span class="font-medium truncate" style="color:var(--text-hi)">{{ track().artist }}</span>
        <span class="text-sm truncate" style="color:var(--text-muted)">{{ track().title }}</span>
      </button>

      <div class="flex flex-wrap items-center gap-x-2 gap-y-1">
        @if (isPool()) {
          <app-pool-status [track]="track()" />
          @if (track().preview === 'missing') {
            <span class="inline-flex items-center gap-1 text-xs font-medium" style="color:var(--color-fail)" data-testid="card-preview-missing">
              <span class="w-1.5 h-1.5 rounded-full shrink-0" style="background:var(--color-fail)"></span> {{ 'admin.pool.previewMissing' | translate }}
              @if (missingFor(); as days) {
                <span class="font-normal" style="color:var(--text-muted)">{{ 'admin.pool.missingSince' | translate: { days } }}</span>
              }
            </span>
          }
          @for (usage of track().usages; track usage.mode) {
            <span class="text-xs" style="color:var(--text-light)" data-testid="usage-badge">{{ modeLabelKey(usage) | translate }}</span>
          }
          @if (!track().isUsed) {
            <span class="text-xs" style="color:var(--text-muted)">{{ 'admin.pool.neverPlayed' | translate }}</span>
          }
        } @else {
          @let usage = usageIn();
          <span class="text-xs" style="color:var(--text-muted)">
            {{ 'admin.pool.colLastUsed' | translate }} : {{ usage?.lastUsedDate ?? '-' }} · {{ 'admin.pool.colUsageCount' | translate }} : {{ usage?.usageCount ?? 0 }}
          </span>
        }
      </div>

      @if (rate(); as found) {
        <p class="text-xs tabular-nums" [style.color]="small() ? 'var(--text-faint)' : 'var(--text-muted)'" data-testid="card-found" [class.opacity-70]="small()">
          {{ 'admin.pool.colFound' | translate }} :
          <span [style.color]="small() ? 'var(--text-faint)' : rateColorOf(found.value)" data-testid="found-rate">{{ found.value }} %</span>
          · {{ 'admin.pool.answersCount' | translate: { count: answers() } }}
        </p>
      } @else {
        <p class="text-xs" style="color:var(--text-muted)" data-testid="card-found">{{ 'admin.pool.colFound' | translate }} : <span data-testid="found-rate">-</span></p>
      }

      <app-pool-row-actions class="-ml-1" [track]="track()" [view]="view()" [active]="active()" [playing]="playing()" [loading]="loading()" [failed]="failed()"
        (listen)="listen.emit()" (edit)="edit.emit()" (delete)="delete.emit()" />
    </div>
  `,
})
export class PoolTrackCardComponent {
  readonly track = input.required<PoolTrack>();
  /** La vue affichée : `pool` ou l'identifiant d'un mode (lecture seule : ni case à cocher ni statut). */
  readonly view = input<string>(POOL_VIEW);
  readonly selected = input(false);
  /** Le morceau dont la feuille de détail est ouverte : sa carte est marquée. */
  readonly opened = input(false);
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

  protected readonly isPool = computed(() => this.view() === POOL_VIEW);
  protected readonly label = computed(() => trackLabel(this.track()));
  protected readonly rateColorOf = rateColor;
  private readonly mode = computed(() => (this.isPool() ? null : this.view()));
  protected readonly rate = computed(() => {
    const value = anyFoundRate(this.track(), this.mode());
    return value === null ? null : { value };
  });
  protected readonly answers = computed(() => answerCount(this.track(), this.mode()));
  protected readonly small = computed(() => isSmallSample(this.answers()));
  protected readonly usageIn = computed(() => usageOf(this.track(), this.view()));
  protected readonly missingFor = computed(() => {
    const days = missingDays(this.track(), this.now());
    return days !== null && days >= 1 ? days : null;
  });
  protected readonly background = computed(() => {
    if (this.opened()) return 'var(--bg-inactive)';
    return this.isPool() && this.selected() ? 'rgb(var(--rgb-accent-3) / 0.08)' : null;
  });

  protected modeLabelKey(usage: ModeUsage): string {
    return modeView(usage.mode)?.labelKey ?? usage.mode;
  }
}
