import { ChangeDetectionStrategy, Component, input, model } from '@angular/core';

/**
 * Une tuile repliable de l'écran « Sources » : un en-tête (titre, résumé d'une ligne, flèche) qui plie et déplie son contenu. Fermée à l'arrivée sur
 * téléphone ; sur grand écran (`lg`) toutes les tuiles restent ouvertes, sans flèche. Le contenu se projette dans le composant.
 */
@Component({
  selector: 'app-source-tile',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    <section class="px-4" style="background:var(--bg-surface);border:1px solid var(--border-subtle);border-radius:var(--radius-card)">
      <h2 class="m-0">
        <button type="button" class="w-full min-h-14 py-2 flex items-center justify-between gap-3 text-left lg:cursor-default" [attr.aria-expanded]="open()"
          [attr.aria-controls]="bodyId()" (click)="open.set(!open())" [attr.data-testid]="testId() + '-toggle'">
          <span class="min-w-0 flex flex-col">
            <span class="text-base font-semibold" style="color:var(--text-hi)">{{ heading() }}</span>
            <span class="text-xs" [style.color]="summaryWarn() ? 'var(--text-accent)' : 'var(--text-muted)'"
              [attr.data-testid]="testId() + '-summary'">{{ summary() }}</span>
          </span>
          <span class="lg:hidden w-4 text-center text-sm shrink-0" style="color:var(--text-muted)" aria-hidden="true">{{ open() ? '▴' : '▾' }}</span>
        </button>
      </h2>
      <div [id]="bodyId()" class="pb-4 pt-3 lg:block" [class.hidden]="!open()" style="border-top:1px solid var(--border-subtle)" [attr.data-testid]="testId() + '-body'">
        <ng-content />
      </div>
    </section>
  `,
})
export class SourceTileComponent {
  /** L'identifiant de la tuile : sert aux `id` et aux `data-testid`. */
  readonly testId = input.required<string>();
  readonly heading = input.required<string>();
  /** Ce que la tuile dit quand elle est fermée (une ligne). */
  readonly summary = input('');
  /** Le résumé est une alerte (ce qui manque) : en ambre. */
  readonly summaryWarn = input(false);
  readonly open = model(false);

  protected bodyId(): string {
    return `${this.testId()}-body`;
  }
}
