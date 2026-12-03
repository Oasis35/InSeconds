import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { PoolTrack } from '../../../domain/pool-track';
import { POOL_VIEW } from '../../../domain/pool-views';

/**
 * Les actions d'un clic sur la ligne (ou la carte) d'un morceau : écouter l'extrait (lecture/pause dans la ligne, cyan : c'est du son), puis, dans la
 * vue générale, corriger l'artiste ou le titre et supprimer (un morceau qu'aucun mode n'a joué et qui n'est pas désactivé : sinon on le désactive
 * depuis la feuille). Le reste (revérifier, remplacer, désactiver) reste dans la feuille de détail. Placés à gauche du tableau, contre la case à cocher, ou de part et d'autre du texte de la carte. Boutons icônes de 44 px sur téléphone, visibles en
 * permanence ; aucun ne propage le clic (la ligne entière ouvre la feuille). « Écouter » grisé sans extrait, et le dit (infobulle et nom accessible).
 */
@Component({
  selector: 'app-pool-row-actions',
  imports: [TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'inline-flex items-center gap-1', '(click)': '$event.stopPropagation()' },
  template: `
    <!-- Le title est porté par un span : un bouton désactivé n'affiche pas son tooltip partout. -->
    @if (group() !== 'manage') {
    <span [title]="listenLabel() | translate">
      <button type="button" data-testid="listen-track" (click)="listen.emit(track())" [disabled]="noPreview()"
        class="min-h-11 min-w-11 lg:min-h-8 lg:min-w-8 inline-flex items-center justify-center rounded-(--radius-button) shrink-0 bg-transparent disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer"
        [style.color]="failed() ? 'var(--color-fail)' : 'var(--color-accent-2)'"
        [style.border]="failed() ? '1px solid var(--color-fail)' : '1px solid rgb(var(--rgb-accent-2) / 0.4)'"
        [attr.aria-label]="listenLabel() | translate" [attr.aria-busy]="loading()" [attr.data-state]="state()">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          @switch (state()) {
            @case ('pause') { <path d="M6 4h4v16H6zM14 4h4v16h-4z" /> }
            @case ('loading') { <circle cx="5" cy="12" r="2" /><circle cx="12" cy="12" r="2" /><circle cx="19" cy="12" r="2" /> }
            @default { <path d="M7 4l13 8-13 8z" /> }
          }
        </svg>
      </button>
    </span>
    }
    @if (isPool() && group() !== 'listen') {
      <button type="button" data-testid="edit-track" (click)="edit.emit(track())"
        class="min-h-11 min-w-11 lg:min-h-8 lg:min-w-8 inline-flex items-center justify-center rounded-(--radius-button) shrink-0 bg-transparent cursor-pointer"
        style="color:var(--text-muted)" [style.border]="manageBorder()"
        [title]="'admin.pool.detail.edit' | translate" [attr.aria-label]="'admin.pool.detail.edit' | translate">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M12 20h9" /><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" />
        </svg>
      </button>
      @if (deletable()) {
        <button type="button" data-testid="delete-track" (click)="delete.emit(track())"
          class="min-h-11 min-w-11 lg:min-h-8 lg:min-w-8 inline-flex items-center justify-center rounded-(--radius-button) shrink-0 bg-transparent cursor-pointer"
          style="color:var(--text-muted)" [style.border]="manageBorder()"
          [title]="'admin.pool.detail.delete' | translate" [attr.aria-label]="'admin.pool.detail.delete' | translate">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M3 6h18" /><path d="M8 6V4h8v2" /><path d="M6 6l1 14h10l1-14" />
          </svg>
        </button>
      }
    }
  `,
})
export class PoolRowActionsComponent {
  readonly track = input.required<PoolTrack>();
  /** La vue affichée : `pool` (écouter, corriger, supprimer) ou l'identifiant d'un mode (écouter seulement). */
  readonly view = input<string>(POOL_VIEW);
  /** Cet extrait est celui que le lecteur a chargé (en lecture ou en pause). */
  readonly active = input(false);
  readonly playing = input(false);
  /** L'adresse de l'extrait est en cours de demande. */
  readonly loading = input(false);
  /** La lecture a échoué (extrait introuvable chez Deezer) : le bouton le dit. */
  readonly failed = input(false);

  /** Quelles actions : `all` (le tableau), `listen` (l'écoute seule) ou `manage` (modifier et supprimer), que la carte du téléphone place à deux endroits de sa rangée. */
  readonly group = input<'all' | 'listen' | 'manage'>('all');
  /** Modifier et supprimer sans contour (carte du téléphone : l'écoute reste le seul bouton marqué). */
  readonly quiet = input(false);

  readonly listen = output<PoolTrack>();
  readonly edit = output<PoolTrack>();
  readonly delete = output<PoolTrack>();

  protected readonly isPool = computed(() => this.view() === POOL_VIEW);
  protected readonly manageBorder = computed(() => (this.quiet() ? '1px solid transparent' : '1px solid var(--border-neutral)'));
  protected readonly noPreview = computed(() => this.track().preview === 'missing');
  protected readonly deletable = computed(() => !this.track().isUsed && !this.track().isDisabled);
  /** Ce que le bouton montre : trois points pendant la demande de l'adresse, pause en lecture, lecture sinon (icônes SVG : pas de glyphe qui change selon la plateforme). */
  protected readonly state = computed<'loading' | 'pause' | 'play'>(() => {
    if (this.loading()) return 'loading';
    return this.active() && this.playing() ? 'pause' : 'play';
  });
  protected readonly listenLabel = computed(() => {
    if (this.noPreview()) return 'admin.pool.noPreviewTitle';
    if (this.failed()) return 'admin.candidates.listenFailed';
    return this.active() && this.playing() ? 'admin.candidates.pauseTitle' : 'admin.pool.listenTitle';
  });
}
