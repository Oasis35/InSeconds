import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { rateColor } from '../../../domain/challenge';
import { ModeUsage, PoolTrack, answerCount, foundRate, missingDays, usageOf } from '../../../domain/pool-track';
import { POOL_VIEW, modeView } from '../../../domain/pool-views';
import { ButtonComponent } from '../../../../ui/button/button.component';

/**
 * Le contenu de la feuille de détail d'un morceau : son état (statut, extrait, genres, modes qui l'ont joué, taux de réussite) puis
 * ses actions, en boutons larges. Dans la vue générale : écouter, corriger les noms, revérifier l'extrait (s'il manque), remplacer,
 * désactiver ou réactiver (un morceau déjà joué ou désactivé) ou supprimer (un morceau qu'aucun mode n'a joué). Dans la vue d'un mode,
 * en lecture seule : écouter, et « Voir dans le pool » pour agir sur le morceau. Une action grisée dit pourquoi, en toutes lettres
 * (un tooltip ne se voit pas au doigt).
 */
@Component({
  selector: 'app-track-detail',
  imports: [TranslatePipe, ButtonComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="flex flex-col gap-1">
      <p class="text-sm break-words" style="color:var(--text-light)" data-testid="track-detail-title">{{ track().title }}</p>
      <div class="flex flex-wrap items-center gap-2 mt-1">
        @if (isPool()) {
          @if (track().isDisabled) {
            <span class="text-xs px-2 py-0.5 rounded-full" style="color:var(--color-fail);background:var(--bg-inactive)">{{ 'admin.pool.disabled' | translate }}</span>
          } @else if (track().isUsed) {
            <span class="text-xs px-2 py-0.5 rounded-full" style="color:var(--text-muted);background:var(--bg-inactive)">{{ 'admin.pool.used' | translate }}</span>
          } @else {
            <span class="text-xs px-2 py-0.5 rounded-full" style="color:var(--text-indigo);background:rgb(var(--rgb-violet) / 0.12)">{{ 'admin.pool.available' | translate }}</span>
          }
          @if (track().preview === 'available') {
            <span class="inline-flex items-center gap-1 text-xs font-medium" style="color:var(--color-success)">
              <span class="w-1.5 h-1.5 rounded-full shrink-0" style="background:var(--color-success)"></span> {{ 'admin.pool.ok' | translate }}
            </span>
          } @else if (track().preview === 'missing') {
            <span class="inline-flex items-center gap-1 text-xs font-medium" style="color:var(--color-fail)" data-testid="detail-preview-missing">
              <span class="w-1.5 h-1.5 rounded-full shrink-0" style="background:var(--color-fail)"></span> {{ 'admin.pool.previewMissing' | translate }}
              @if (missingFor(); as days) {
                <span class="font-normal" style="color:var(--text-muted)">{{ 'admin.pool.missingSince' | translate: { days } }}</span>
              }
            </span>
          }
        }
        @for (usage of track().usages; track usage.mode) {
          <span class="text-xs px-2 py-0.5 rounded-full whitespace-nowrap" data-testid="detail-usage-badge"
            style="color:var(--text-indigo);background:rgb(var(--rgb-violet) / 0.12)">{{ modeLabelKey(usage) | translate }}</span>
        }
        @if (!track().isUsed) {
          <span class="text-xs" style="color:var(--text-muted)">{{ 'admin.pool.neverPlayed' | translate }}</span>
        }
      </div>
    </div>

    <dl class="grid grid-cols-2 gap-x-3 gap-y-2 text-sm">
      @if (track().genres.length > 0) {
        <div class="col-span-2">
          <dt class="text-xs" style="color:var(--text-muted)">{{ 'admin.pool.colGenre' | translate }}</dt>
          <dd style="color:var(--text-hi)" data-testid="detail-genres">{{ track().genres.join(', ') }}</dd>
        </div>
      }
      @if (track().releaseYear !== null) {
        <div>
          <dt class="text-xs" style="color:var(--text-muted)">{{ 'admin.pool.detail.year' | translate }}</dt>
          <dd class="tabular-nums" style="color:var(--text-hi)">{{ track().releaseYear }}</dd>
        </div>
      }
      @let rate = found();
      @if (rate !== null) {
        <div>
          <dt class="text-xs" style="color:var(--text-muted)">{{ 'admin.pool.colFound' | translate }}</dt>
          <dd class="tabular-nums" [style.color]="rateColorOf(rate)" data-testid="detail-found-rate"
            [title]="'admin.pool.foundHint' | translate: { count: answers() }">{{ rate }} %</dd>
        </div>
      }
      @if (!isPool()) {
        @let usage = usageIn();
        <div>
          <dt class="text-xs" style="color:var(--text-muted)">{{ 'admin.pool.colLastUsed' | translate }}</dt>
          <dd style="color:var(--text-hi)">{{ usage?.lastUsedDate ?? '' }}</dd>
        </div>
        <div>
          <dt class="text-xs" style="color:var(--text-muted)">{{ 'admin.pool.colUnlockDate' | translate }}</dt>
          <dd style="color:var(--text-hi)">{{ usage?.unlockDate ?? '' }}</dd>
        </div>
        <div>
          <dt class="text-xs" style="color:var(--text-muted)">{{ 'admin.pool.colUsageCount' | translate }}</dt>
          <dd class="tabular-nums" style="color:var(--text-hi)">{{ usage?.usageCount ?? 0 }}</dd>
        </div>
      }
    </dl>

    <div class="flex flex-col gap-2" data-testid="track-detail-actions">
      <button type="button" appButton variant="accent" [block]="true" data-testid="detail-listen" (click)="listen.emit(track())">
        ▶ {{ 'admin.pool.detail.listen' | translate }}
      </button>
      @if (isPool()) {
        <button type="button" appButton variant="neutral" [block]="true" data-testid="detail-edit" (click)="edit.emit(track())">
          {{ 'admin.pool.detail.edit' | translate }}
        </button>
        @if (track().preview === 'missing') {
          <button type="button" appButton variant="neutral" [block]="true" data-testid="detail-recheck" (click)="recheck.emit(track())"
            [disabled]="rechecking()">
            {{ 'admin.pool.recheckTitle' | translate }}
          </button>
          <button type="button" appButton variant="neutral" [block]="true" data-testid="detail-replace" (click)="replace.emit(track())"
            [disabled]="track().inCurrentChallenge" [attr.aria-describedby]="track().inCurrentChallenge ? 'detail-replace-hint' : null">
            {{ 'admin.pool.replaceTitle' | translate }}
          </button>
          @if (track().inCurrentChallenge) {
            <p id="detail-replace-hint" class="text-xs -mt-1" style="color:var(--text-muted)">{{ 'admin.pool.replaceTodayTitle' | translate }}</p>
          }
        }
        @if (track().isUsed || track().isDisabled) {
          @let lockedToday = !track().isDisabled && track().inCurrentChallenge;
          <button type="button" appButton variant="neutral" [block]="true" data-testid="detail-toggle-disabled" (click)="toggleDisabled.emit(track())"
            [disabled]="lockedToday || toggling()" aria-describedby="detail-toggle-hint">
            {{ (track().isDisabled ? 'admin.pool.enable' : 'admin.pool.disable') | translate }}
          </button>
          <p id="detail-toggle-hint" class="text-xs -mt-1" style="color:var(--text-muted)">
            {{ (lockedToday ? 'admin.pool.disableTodayTitle' : (track().isDisabled ? 'admin.pool.enableTitle' : 'admin.pool.disableTitle')) | translate }}
          </p>
        } @else {
          <button type="button" appButton variant="danger" [block]="true" data-testid="detail-delete" (click)="delete.emit(track())">
            {{ 'admin.pool.detail.delete' | translate }}
          </button>
        }
      } @else {
        <button type="button" appButton variant="neutral" [block]="true" data-testid="detail-open-in-pool" (click)="openInPool.emit(track())">
          {{ 'admin.pool.openInPoolTitle' | translate }}
        </button>
      }
    </div>
  `,
})
export class TrackDetailComponent {
  readonly track = input.required<PoolTrack>();
  /** La vue d'où l'on vient : `pool` (toutes les actions) ou l'identifiant d'un mode (lecture seule). */
  readonly view = input<string>(POOL_VIEW);
  /** Un contrôle d'extrait est en cours pour ce morceau. */
  readonly rechecking = input(false);
  /** Une désactivation ou une réactivation est en cours pour ce morceau. */
  readonly toggling = input(false);
  /** L'instant d'« aujourd'hui » pour dire depuis combien de jours l'extrait manque : celui de l'affichage, que les tests remplacent. */
  readonly now = input<Date>(new Date());

  readonly listen = output<PoolTrack>();
  readonly edit = output<PoolTrack>();
  readonly recheck = output<PoolTrack>();
  readonly replace = output<PoolTrack>();
  readonly toggleDisabled = output<PoolTrack>();
  readonly delete = output<PoolTrack>();
  readonly openInPool = output<PoolTrack>();

  protected readonly isPool = computed(() => this.view() === POOL_VIEW);
  protected readonly rateColorOf = rateColor;
  protected readonly found = computed(() => foundRate(this.track(), this.isPool() ? null : this.view()));
  protected readonly answers = computed(() => answerCount(this.track(), this.isPool() ? null : this.view()));
  protected readonly usageIn = computed(() => usageOf(this.track(), this.view()));
  protected readonly missingFor = computed(() => {
    const days = missingDays(this.track(), this.now());
    return days !== null && days >= 1 ? days : null;
  });

  protected modeLabelKey(usage: ModeUsage): string {
    return modeView(usage.mode)?.labelKey ?? usage.mode;
  }
}
