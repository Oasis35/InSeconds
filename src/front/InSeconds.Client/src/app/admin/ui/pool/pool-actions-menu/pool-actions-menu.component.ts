import { CdkConnectedOverlay, CdkOverlayOrigin, ConnectedPosition } from '@angular/cdk/overlay';
import { ChangeDetectionStrategy, Component, ElementRef, effect, input, output, signal, viewChild } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { ButtonComponent } from '../../../../ui/button/button.component';
import { ForceBlock } from '../../../domain/forced-tracks';

const POSITIONS: ConnectedPosition[] = [
  { originX: 'end', originY: 'bottom', overlayX: 'end', overlayY: 'top', offsetY: 4 },
  { originX: 'start', originY: 'bottom', overlayX: 'start', overlayY: 'top', offsetY: 4 },
];

/**
 * Le menu « Actions (N) » du pool, dans la barre d'outils à côté d'« Ajouter » : les actions sur les morceaux cochés. Il est toujours là (grisé
 * tant que rien n'est coché, pour que la page ne saute pas) et regroupe « Revérifier (N) » (l'extrait chez Deezer), « Imposer pour demain » (ces morceaux
 * seront ceux du défi de demain ; absent si l'API ne l'a pas dit), « Supprimer (N) » (grisé, avec sa raison écrite, si la sélection contient un morceau
 * déjà joué) et « Tout déselectionner ». Une entrée grisée dit pourquoi, en toutes lettres. Le contenant est neutre : aucune couleur n'y est posée. Le panneau est
 * posé dans une couche du CDK, qui le garde dans la fenêtre : sur un téléphone, le bouton est loin du bord droit et un panneau ancré dessus en sortirait.
 */
@Component({
  selector: 'app-pool-actions-menu',
  imports: [TranslatePipe, ButtonComponent, CdkOverlayOrigin, CdkConnectedOverlay],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'inline-flex shrink-0' },
  template: `
    <button #trigger type="button" appButton variant="neutral" size="sm" class="touch-target" cdkOverlayOrigin #origin="cdkOverlayOrigin"
      [disabled]="count() === 0" (click)="open.set(!open())" [attr.aria-expanded]="open()" aria-haspopup="menu"
      [attr.aria-label]="'admin.pool.actionsMenu.label' | translate" data-testid="actions-menu">
      {{ 'admin.pool.actionsMenu.button' | translate: { count: count() } }} <span aria-hidden="true">▾</span>
    </button>
    <ng-template cdkConnectedOverlay [cdkConnectedOverlayOrigin]="origin" [cdkConnectedOverlayOpen]="open() && count() > 0" [cdkConnectedOverlayPositions]="positions"
      [cdkConnectedOverlayPush]="true" [cdkConnectedOverlayViewportMargin]="16"
      (overlayOutsideClick)="onOutside($event)" (overlayKeydown)="onKey($event)" (detach)="open.set(false)">
      <div role="menu" class="w-72 max-w-full rounded-(--radius-button) p-1 flex flex-col" style="background:var(--bg-surface-2);border:1px solid var(--border-medium)"
        data-testid="actions-menu-panel">
        <button type="button" role="menuitem" (click)="pick(recheck)" [disabled]="rechecking()" data-testid="recheck-selection"
          class="min-h-11 px-3 py-2 text-left text-sm rounded-(--radius-button) hover:bg-(--bg-inactive) disabled:opacity-50" style="color:var(--text-hi)"
          [title]="'admin.pool.recheckSelectionTitle' | translate">
          {{ (rechecking() ? 'admin.pool.rechecking' : 'admin.pool.recheck') | translate: { count: count() } }}
        </button>
        @if (forceAvailable()) {
          <button type="button" role="menuitem" (click)="pick(force)" [disabled]="forceBlock() !== null || forcing()" data-testid="force-selection"
            class="min-h-11 px-3 py-2 text-left text-sm rounded-(--radius-button) hover:bg-(--bg-inactive) flex flex-col disabled:cursor-not-allowed">
            <span style="color:var(--text-hi)" [class.opacity-50]="forceBlock() !== null">{{ 'admin.pool.forced.action' | translate }}</span>
            @if (forceBlock(); as block) {
              <span class="text-xs" style="color:var(--text-muted)" data-testid="force-hint">{{ 'admin.pool.forced.blocked.' + block | translate }}</span>
            }
          </button>
        }
        <button type="button" role="menuitem" (click)="pick(delete)" [disabled]="hasUsedTrack()" data-testid="delete-selection"
          class="min-h-11 px-3 py-2 text-left text-sm rounded-(--radius-button) hover:bg-(--bg-inactive) flex flex-col disabled:cursor-not-allowed">
          <span style="color:var(--text-hi)" [class.opacity-50]="hasUsedTrack()">{{ 'admin.pool.delete' | translate: { count: count() } }}</span>
          @if (hasUsedTrack()) {
            <span class="text-xs" style="color:var(--text-muted)" data-testid="delete-hint">{{ 'admin.pool.deleteUsedSelection' | translate }}</span>
          }
        </button>
        <div class="my-1" style="border-top:1px solid var(--border-subtle)"></div>
        <button type="button" role="menuitem" (click)="pick(deselectAll)" data-testid="deselect-all"
          class="min-h-11 px-3 py-2 text-left text-sm rounded-(--radius-button) hover:bg-(--bg-inactive)" style="color:var(--text-hi)">
          {{ 'admin.pool.deselectAll' | translate }}
        </button>
      </div>
    </ng-template>
  `,
  styles: `
    @media (pointer: coarse), (max-width: 1023.98px) {
      button.touch-target { min-height: 2.75rem; }
    }
  `,
})
export class PoolActionsMenuComponent {
  /** Le nombre de morceaux cochés. */
  readonly count = input.required<number>();
  /** La sélection contient un morceau déjà joué : il ne se supprime pas (409), l'entrée est grisée et dit pourquoi. */
  readonly hasUsedTrack = input(false);
  /** Un contrôle d'extraits est en cours pour la sélection. */
  readonly rechecking = input(false);
  /** L'API a dit les morceaux imposés : l'entrée « Imposer pour demain » existe. */
  readonly forceAvailable = input(false);
  /** Ce qui empêche d'imposer la sélection pour demain ; `null` : elle peut l'être. */
  readonly forceBlock = input<ForceBlock | null>(null);
  /** Un enregistrement des imposés est en cours. */
  readonly forcing = input(false);

  readonly deselectAll = output();
  readonly force = output();
  readonly recheck = output();
  readonly delete = output();

  protected readonly open = signal(false);
  protected readonly positions = POSITIONS;
  private readonly trigger = viewChild.required('trigger', { read: ElementRef<HTMLElement> });

  constructor() {
    // Plus rien de coché (désélection, changement de page) : le menu se referme, il ne se rouvrirait pas tout seul au prochain cochage.
    effect(() => {
      if (this.count() === 0) this.open.set(false);
    });
  }

  protected pick(action: { emit(): void }): void {
    this.open.set(false);
    action.emit();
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
