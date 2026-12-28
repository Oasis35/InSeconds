import { ChangeDetectionStrategy, Component, input, model } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';

/** Les cinq colonnes d'une ligne de source sur grand écran (`lg`) : la source, son état, son dernier passage, son réglage, ses actions. Partagée avec l'en-tête du tableau. */
export const SOURCE_ROW_GRID = 'lg:grid lg:grid-cols-[minmax(9rem,1.1fr)_7rem_1.3fr_1.5fr_auto] lg:items-center lg:gap-x-4';

/**
 * Une ligne de l'écran « Sources » : une source (nom ou logo), son état, son dernier passage, son réglage et ses actions, puis un « Détail » qui déplie le reste
 * (le contenu projeté par défaut). Un seul gabarit : une ligne de tableau dès `lg`, une carte empilée en dessous (les libellés de colonne se lisent alors dans la
 * ligne). Les messages d'une action (`[sourceStatus]`) restent visibles, ligne fermée comme ouverte.
 */
@Component({
  selector: 'app-source-row',
  imports: [TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block', style: 'border-top:1px solid var(--border-subtle)' },
  template: `
    <div class="px-4 py-3 flex flex-col gap-2" [class]="grid">
      <div class="flex items-center justify-between gap-3 lg:contents">
        <div class="min-w-0 flex items-center gap-2 font-semibold text-(--text-hi)"><ng-content select="[sourceName]" /></div>
        <div class="shrink-0 text-sm flex items-center text-(--text-hi)"><ng-content select="[sourceState]" /></div>
      </div>
      <div class="text-sm min-w-0 text-(--text-hi)">
        <span class="lg:hidden text-xs block text-(--text-muted)">{{ 'admin.sasSources.table.last' | translate }}</span>
        <ng-content select="[sourceLast]" />
      </div>
      <div class="text-sm min-w-0 text-(--text-hi)">
        <span class="lg:hidden text-xs block text-(--text-muted)">{{ settingLabelKey() | translate }}</span>
        <ng-content select="[sourceSetting]" />
      </div>
      <div class="flex flex-wrap items-center justify-between lg:justify-end gap-x-3 gap-y-1">
        <ng-content select="[sourceActions]" />
        @if (expandable()) {
          <button type="button" class="min-h-11 px-1 inline-flex items-center gap-1 text-sm underline text-(--text-hi)" [attr.aria-expanded]="open()"
            [attr.aria-controls]="bodyId()" (click)="open.set(!open())" [attr.data-testid]="testId() + '-toggle'">
            {{ 'admin.sasSources.table.detail' | translate }}<span aria-hidden="true" class="text-xs no-underline">{{ open() ? '▴' : '▾' }}</span>
          </button>
        }
      </div>
    </div>
    <div class="px-4 pb-3 flex flex-col gap-1 empty:hidden"><ng-content select="[sourceStatus]" /></div>
    <div [id]="bodyId()" class="px-4 pb-4 pt-3" [class.hidden]="!open()" style="background:rgb(var(--rgb-panel) / 0.5);border-top:1px solid var(--border-subtle)" [attr.data-testid]="testId() + '-body'">
      <ng-content />
    </div>
  `,
})
export class SourceRowComponent {
  protected readonly grid = SOURCE_ROW_GRID;
  /** L'identifiant de la ligne : sert aux `id` et aux `data-testid`. */
  readonly testId = input.required<string>();
  /** Sans détail à déplier (YouTube sans clé), le bouton « Détail » n'existe pas. */
  readonly expandable = input(true);
  readonly open = model(false);
  /** Le libellé de la troisième colonne, lu dans la carte sous `lg`. */
  readonly settingLabelKey = input('admin.sasSources.table.setting');

  protected bodyId(): string {
    return `${this.testId()}-body`;
  }
}
