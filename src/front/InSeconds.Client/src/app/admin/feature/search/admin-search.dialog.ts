import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { DialogRef } from '@angular/cdk/dialog';
import { TranslatePipe } from '@ngx-translate/core';
import { ModalFrameComponent } from '../../../ui/modal/modal-frame.component';
import { MIN_QUERY_LENGTH, SearchPick } from '../../domain/admin-search';
import { AdminSearchStore } from '../../data-access/admin-search.store';
import { SearchResultsComponent } from '../../ui/search/search-results/search-results.component';

/**
 * La fenêtre de la recherche globale de l'admin (`AdminShellPage` l'ouvre par `ModalService`, avec son injecteur pour retrouver le store de la coque) :
 * un champ, puis les résultats groupés par type. Choisir un résultat ferme la fenêtre et rend le choix à la coque, qui ouvre la page et sa feuille de
 * détail. Le texte tapé n'est ni envoyé ni journalisé : la recherche se fait sur les listes lues à l'ouverture.
 */
@Component({
  selector: 'app-admin-search-dialog',
  imports: [TranslatePipe, ModalFrameComponent, SearchResultsComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-modal-frame [title]="'admin.search.title' | translate">
      <div class="flex flex-col gap-3" data-testid="admin-search">
        <label for="admin-search-field" class="sr-only">{{ 'admin.search.label' | translate }}</label>
        <input id="admin-search-field" type="search" class="app-input w-full" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="search"
          [placeholder]="'admin.search.placeholder' | translate" [value]="store.query()" (input)="store.setQuery(field.value)" #field data-testid="admin-search-field" />
        @if (store.status() === 'error') {
          <p class="text-sm" role="alert" style="color:var(--text-error)" data-testid="search-error">{{ 'admin.search.error' | translate }}</p>
        }
        @if (store.query().trim().length < minLength) {
          <p class="text-sm" style="color:var(--text-muted)" data-testid="search-hint">{{ 'admin.search.hint' | translate }}</p>
        } @else if (store.status() === 'loading' && store.results().total === 0) {
          <p class="text-sm" style="color:var(--text-muted)" role="status">{{ 'admin.search.loading' | translate }}</p>
        } @else if (store.results().total === 0) {
          <p class="text-sm" style="color:var(--text-muted)" role="status" data-testid="search-empty">{{ 'admin.search.empty' | translate }}</p>
        } @else {
          <div class="max-h-[60dvh] overflow-y-auto"><app-search-results [results]="store.results()" (picked)="pick($event)" /></div>
        }
      </div>
    </app-modal-frame>
  `,
})
export class AdminSearchDialog {
  protected readonly store = inject(AdminSearchStore);
  private readonly ref = inject<DialogRef<SearchPick | undefined>>(DialogRef);
  protected readonly minLength = MIN_QUERY_LENGTH;

  constructor() {
    void this.store.open();
  }

  protected pick(choice: SearchPick): void {
    this.ref.close(choice);
  }
}
