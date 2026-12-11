import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';

/** Le rond ▶ / ⏸ (cyan : le son) qui écoute l'extrait d'un résultat de recherche. Présentation seulement : le lecteur est à celui qui l'utilise. */
@Component({
  selector: 'app-preview-play-button',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <button type="button" class="flex shrink-0 items-center justify-center rounded-full" style="width:44px;height:44px;border:1px solid var(--color-accent-2);color:var(--color-accent-2)"
            [attr.aria-label]="label()" [attr.aria-pressed]="playing()" (click)="toggled.emit()">
      @if (playing()) {
        <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="6" y="5" width="4" height="14" rx="1"/><rect x="14" y="5" width="4" height="14" rx="1"/></svg>
      } @else {
        <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5.5v13a1 1 0 0 0 1.5.86l10.5-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5z"/></svg>
      }
    </button>
  `,
})
export class PreviewPlayButtonComponent {
  /** L'extrait joue : le bouton montre « pause ». */
  readonly playing = input.required<boolean>();
  /** Le libellé lu par les lecteurs d'écran (déjà traduit). */
  readonly label = input.required<string>();
  readonly toggled = output<void>();
}
