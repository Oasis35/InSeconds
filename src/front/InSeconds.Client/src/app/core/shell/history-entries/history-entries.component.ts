import { NgComponentOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, Type, inject, signal } from '@angular/core';
import { ErrorReportingService } from '../../errors/error-reporting.service';
import { HISTORY_ENTRIES } from './history-entries';

/**
 * L'emplacement des entrées des autres domaines sur la page Historique (`HISTORY_ENTRIES`) : chacune est chargée à la demande et posée dans l'ordre de son `order`, quel que soit
 * l'ordre des fournisseurs. Une entrée qui ne se charge pas n'empêche rien : l'échec est remonté en avertissement. Tant qu'aucune entrée n'a rien à
 * montrer, l'emplacement disparaît : resté vide, il compterait pour un bloc de la page et doublerait le vide.
 */
@Component({
  selector: 'app-history-entries',
  imports: [NgComponentOutlet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex flex-col gap-3 [&:not(:has(>:not(:empty)))]:hidden' },
  template: `
    @for (type of components(); track type) {
      <ng-container *ngComponentOutlet="type" />
    }
  `,
})
export class HistoryEntriesComponent implements OnInit {
  protected readonly components = signal<readonly Type<unknown>[]>([]);

  private readonly entries = [...inject(HISTORY_ENTRIES)].sort((a, b) => a.order - b.order);
  private readonly reporting = inject(ErrorReportingService);
  private destroyed = false;

  constructor() {
    inject(DestroyRef).onDestroy(() => (this.destroyed = true));
  }

  ngOnInit(): void {
    void Promise.all(this.entries.map(entry => entry.load().catch(() => {
      this.reporting.report({ source: 'js', level: 'warning', message: 'HistoryEntries: chargement impossible' });
      return null;
    }))).then(types => {
      if (!this.destroyed) this.components.set(types.filter((type): type is Type<unknown> => type !== null));
    });
  }
}
