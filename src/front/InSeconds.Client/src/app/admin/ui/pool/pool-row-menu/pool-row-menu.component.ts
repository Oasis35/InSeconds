import { CdkConnectedOverlay, CdkOverlayOrigin, ConnectedPosition } from '@angular/cdk/overlay';
import { ChangeDetectionStrategy, Component, ElementRef, computed, input, output, signal, viewChild } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { ForceBlock } from '../../../domain/forced-tracks';
import { PoolTrack } from '../../../domain/pool-track';

const POSITIONS: ConnectedPosition[] = [
  { originX: 'end', originY: 'bottom', overlayX: 'end', overlayY: 'top', offsetY: 4 },
  { originX: 'end', originY: 'top', overlayX: 'end', overlayY: 'bottom', offsetY: -4 },
];

/**
 * Le menu « ⋯ » d'une ligne du pool (PC) : les actions d'un seul morceau qui n'ont pas leur bouton, les mêmes que celles de la sélection : « Redemander l'extrait »,
 * « Imposer pour demain » (absent si l'API ne l'a pas dit ; grisé, avec sa raison écrite, si ce morceau n'est pas tirable demain, si ça fait plus qu'un défi
 * ou si demain est déjà tiré) et « Remplacer par une version avec extrait » (seulement pour un extrait manquant ; grisé pour le morceau du défi du jour).
 * Le panneau est posé dans une couche du CDK : le tableau défile dans un conteneur qui le rognerait.
 */
@Component({
  selector: 'app-pool-row-menu',
  imports: [TranslatePipe, CdkOverlayOrigin, CdkConnectedOverlay],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'inline-flex' },
  template: `
    <button #trigger type="button" cdkOverlayOrigin #origin="cdkOverlayOrigin" (click)="open.set(!open())" data-testid="row-more"
      class="min-h-11 min-w-11 lg:min-h-8 lg:min-w-8 inline-flex items-center justify-center rounded-(--radius-button) shrink-0 bg-transparent cursor-pointer"
      style="color:var(--text-muted);border:1px solid var(--border-neutral)" aria-haspopup="menu" [attr.aria-expanded]="open()"
      [title]="'admin.pool.rowMore' | translate" [attr.aria-label]="'admin.pool.rowMore' | translate">
      <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
        <circle cx="5" cy="12" r="1.8" /><circle cx="12" cy="12" r="1.8" /><circle cx="19" cy="12" r="1.8" />
      </svg>
    </button>
    <ng-template cdkConnectedOverlay [cdkConnectedOverlayOrigin]="origin" [cdkConnectedOverlayOpen]="open()" [cdkConnectedOverlayPositions]="positions"
      (overlayOutsideClick)="onOutside($event)" (overlayKeydown)="onKey($event)" (detach)="open.set(false)">
      <div role="menu" class="w-72 rounded-(--radius-button) p-1 flex flex-col" style="background:var(--bg-surface-2);border:1px solid var(--border-medium)"
        data-testid="row-more-menu">
        <button type="button" role="menuitem" (click)="pick(recheck)" [disabled]="rechecking()" data-testid="row-recheck"
          class="min-h-11 px-3 py-2 text-left text-sm rounded-(--radius-button) hover:bg-(--bg-inactive) disabled:opacity-50" style="color:var(--text-hi)">
          {{ 'admin.pool.recheckTitle' | translate }}
        </button>
        @if (forceAvailable()) {
          <button type="button" role="menuitem" (click)="pick(force)" [disabled]="forceBlock() !== null || forcing()" data-testid="row-force"
            class="min-h-11 px-3 py-2 text-left text-sm rounded-(--radius-button) hover:bg-(--bg-inactive) flex flex-col disabled:cursor-not-allowed">
            <span style="color:var(--text-hi)" [class.opacity-50]="forceBlock() !== null">{{ 'admin.pool.forced.action' | translate }}</span>
            @if (forceBlock(); as block) {
              <span class="text-xs" style="color:var(--text-muted)" data-testid="row-force-hint">{{ 'admin.pool.forced.blocked.' + block | translate }}</span>
            }
          </button>
        }
        @if (replaceAvailable()) {
          <button type="button" role="menuitem" (click)="pick(replace)" [disabled]="track().inCurrentChallenge" data-testid="row-replace"
            class="min-h-11 px-3 py-2 text-left text-sm rounded-(--radius-button) hover:bg-(--bg-inactive) flex flex-col disabled:cursor-not-allowed">
            <span style="color:var(--text-hi)" [class.opacity-50]="track().inCurrentChallenge">{{ 'admin.pool.replaceTitle' | translate }}</span>
            @if (track().inCurrentChallenge) {
              <span class="text-xs" style="color:var(--text-muted)" data-testid="row-replace-hint">{{ 'admin.pool.replaceTodayTitle' | translate }}</span>
            }
          </button>
        }
      </div>
    </ng-template>
  `,
})
export class PoolRowMenuComponent {
  readonly track = input.required<PoolTrack>();
  /** Un contrôle d'extrait est en cours pour ce morceau. */
  readonly rechecking = input(false);
  /** L'API a dit les morceaux imposés : l'entrée « Imposer pour demain » existe. */
  readonly forceAvailable = input(false);
  /** Ce qui empêche d'imposer ce morceau pour demain ; `null` : il peut l'être. */
  readonly forceBlock = input<ForceBlock | null>(null);
  /** Un enregistrement des imposés est en cours. */
  readonly forcing = input(false);

  readonly recheck = output<PoolTrack>();
  readonly force = output<PoolTrack>();
  readonly replace = output<PoolTrack>();

  protected readonly open = signal(false);
  protected readonly positions = POSITIONS;
  protected readonly replaceAvailable = computed(() => this.track().preview === 'missing');
  private readonly trigger = viewChild.required('trigger', { read: ElementRef<HTMLElement> });

  protected pick(action: { emit(track: PoolTrack): void }): void {
    this.open.set(false);
    action.emit(this.track());
  }

  /** Un clic sur le bouton lui-même est le sien (il bascule) : seul un clic ailleurs ferme. */
  protected onOutside(event: MouseEvent): void {
    if (!this.trigger().nativeElement.contains(event.target as Node)) this.open.set(false);
  }

  protected onKey(event: KeyboardEvent): void {
    if (event.key !== 'Escape') return;
    this.open.set(false);
    this.trigger().nativeElement.focus();
  }
}
