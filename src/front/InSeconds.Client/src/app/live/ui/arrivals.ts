import { ElementRef, afterRenderEffect, inject } from '@angular/core';

/**
 * Prévient quand des éléments marqués `data-arrival="…"` apparaissent dans ce composant : la clé dit qui c'est. Ceux du premier affichage sont déjà là, ils
 * n'« arrivent » pas (`initial` pour les compter quand même). `source` : le signal dont dépend l'affichage. À appeler dans un constructeur.
 */
export function onArrival(source: () => unknown, arrived: (elements: readonly HTMLElement[]) => void, initial = false): void {
  const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  let known: ReadonlySet<string> | null = initial ? new Set() : null;
  afterRenderEffect(() => {
    source();
    const elements = [...host.querySelectorAll<HTMLElement>('[data-arrival]')];
    const before = known;
    known = new Set(elements.map(e => e.dataset['arrival']!));
    if (before) arrived(elements.filter(e => !before.has(e.dataset['arrival']!)));
  });
}
