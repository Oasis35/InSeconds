import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { SecondsPipe } from '../../../../ui/format/seconds.pipe';
import { rateColor } from '../../../domain/challenge';
import { PoolTrack, answerCount, anyFoundRate, heardRate, heardSeconds, isSmallSample, missingDays } from '../../../domain/pool-track';
import { ButtonComponent } from '../../../../ui/button/button.component';
import { PoolStatusComponent } from '../pool-status/pool-status.component';

/**
 * Le contenu de la feuille de détail d'un morceau : son état (statut, extrait, genres, taux de réussite) puis ses actions, en boutons
 * larges : écouter, corriger les noms, revérifier l'extrait (s'il manque), remplacer, désactiver ou réactiver (un morceau déjà joué ou
 * désactivé) ou supprimer (un morceau qu'aucun mode n'a joué). Une action grisée dit pourquoi, en toutes lettres (un tooltip ne se voit
 * pas au doigt).
 */
@Component({
  selector: 'app-track-detail',
  imports: [SecondsPipe, TranslatePipe, ButtonComponent, PoolStatusComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="flex flex-col gap-1">
      <p class="text-sm break-words text-(--text-light)" data-testid="track-detail-title">{{ track().title }}</p>
      <div class="flex flex-wrap items-center gap-2 mt-1">
        <app-pool-status [track]="track()" />
        @if (track().preview === 'available') {
          <span class="inline-flex items-center gap-1 text-xs font-medium text-(--color-success)">
            <span class="w-1.5 h-1.5 rounded-full shrink-0 bg-(--color-success)"></span> {{ 'admin.pool.ok' | translate }}
          </span>
        } @else if (track().preview === 'missing') {
          <span class="inline-flex items-center gap-1 text-xs font-medium text-(--color-fail)" data-testid="detail-preview-missing">
            <span class="w-1.5 h-1.5 rounded-full shrink-0 bg-(--color-fail)"></span> {{ 'admin.pool.previewMissing' | translate }}
            @if (missingFor(); as days) {
              <span class="font-normal text-(--text-muted)">{{ 'admin.pool.missingSince' | translate: { days } }}</span>
            }
          </span>
        }
      </div>
    </div>

    <dl class="grid grid-cols-2 gap-x-3 gap-y-2 text-sm">
      @if (track().genres.length > 0) {
        <div class="col-span-2">
          <dt class="text-xs text-(--text-muted)">{{ 'admin.pool.colGenre' | translate }}</dt>
          <dd style="color:var(--text-hi)" data-testid="detail-genres">{{ track().genres.join(', ') }}</dd>
        </div>
      }
      @if (track().releaseYear !== null) {
        <div>
          <dt class="text-xs text-(--text-muted)">{{ 'admin.pool.detail.year' | translate }}</dt>
          <dd class="tabular-nums text-(--text-hi)">{{ track().releaseYear }}</dd>
        </div>
      }
      @let rate = found();
      @if (rate !== null) {
        <div>
          <dt class="text-xs text-(--text-muted)">{{ 'admin.pool.colFound' | translate }}</dt>
          <dd class="tabular-nums" [style.color]="small() ? 'var(--text-faint)' : rateColorOf(rate)" data-testid="detail-found-rate"
            [title]="'admin.pool.foundHint' | translate: { count: answers() }">{{ rate }} %
            <span class="text-xs text-(--text-faint)" data-testid="detail-found-count">({{ 'admin.pool.answersCount' | translate: { count: answers() } }})</span></dd>
        </div>
      }
      @if (track().heard; as heard) {
        <div>
          <dt class="text-xs text-(--text-muted)">{{ 'admin.pool.colLiveFound' | translate }}</dt>
          <dd class="tabular-nums text-(--text-hi)" data-testid="detail-live">
            @if (liveRate() !== null) {
              <span [style.color]="rateColorOf(liveRate()!)">{{ liveRate() }} %</span>
              <span class="text-xs text-(--text-faint)">({{ 'admin.pool.answersCount' | translate: { count: heard.answers } }})</span>
            } @else {
              <span class="text-(--text-muted)">{{ 'admin.pool.liveTooFew' | translate: { count: heard.answers } }}</span>
            }
          </dd>
        </div>
        @if (liveSeconds() !== null) {
          <div>
            <dt class="text-xs text-(--text-muted)">{{ 'admin.pool.colLiveListened' | translate }}</dt>
            <dd class="tabular-nums text-(--text-hi)" data-testid="detail-live-listened">{{ liveSeconds()! | appSeconds }}</dd>
          </div>
        }
      }
      @if (track().feedback; as votes) {
        <div>
          <dt class="text-xs text-(--text-muted)">{{ 'admin.pool.colVotes' | translate }}</dt>
          <dd class="tabular-nums text-(--text-hi)" data-testid="detail-votes">{{ 'admin.pool.votes' | translate: { more: votes.more, less: votes.less } }}</dd>
        </div>
      }
    </dl>

    <div class="flex flex-col gap-2" data-testid="track-detail-actions">
      <button type="button" appButton variant="accent" [block]="true" data-testid="detail-listen" (click)="listen.emit(track())">
        ▶ {{ 'admin.pool.detail.listen' | translate }}
      </button>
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
          <p id="detail-replace-hint" class="text-xs -mt-1 text-(--text-muted)">{{ 'admin.pool.replaceTodayTitle' | translate }}</p>
        }
      }
      @if (track().isUsed || track().isDisabled) {
        @let lockedToday = !track().isDisabled && track().inCurrentChallenge;
        <button type="button" appButton variant="neutral" [block]="true" data-testid="detail-toggle-disabled" (click)="toggleDisabled.emit(track())"
          [disabled]="lockedToday || toggling()" aria-describedby="detail-toggle-hint">
          {{ (track().isDisabled ? 'admin.pool.enable' : 'admin.pool.disable') | translate }}
        </button>
        <p id="detail-toggle-hint" class="text-xs -mt-1 text-(--text-muted)">
          {{ (lockedToday ? 'admin.pool.disableTodayTitle' : (track().isDisabled ? 'admin.pool.enableTitle' : 'admin.pool.disableTitle')) | translate }}
        </p>
      } @else {
        <button type="button" appButton variant="danger" [block]="true" data-testid="detail-delete" (click)="delete.emit(track())">
          {{ 'admin.pool.detail.delete' | translate }}
        </button>
      }
    </div>
  `,
})
export class TrackDetailComponent {
  readonly track = input.required<PoolTrack>();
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

  protected readonly rateColorOf = rateColor;
  protected readonly found = computed(() => anyFoundRate(this.track()));
  protected readonly answers = computed(() => answerCount(this.track()));
  protected readonly small = computed(() => isSmallSample(this.answers()));
  protected readonly liveRate = computed(() => heardRate(this.track()));
  protected readonly liveSeconds = computed(() => heardSeconds(this.track()));
  protected readonly missingFor = computed(() => {
    const days = missingDays(this.track(), this.now());
    return days !== null && days >= 1 ? days : null;
  });
}
