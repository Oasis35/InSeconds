import { ChangeDetectionStrategy, Component, ElementRef, inject, input, model, viewChild } from '@angular/core';
import { DOCUMENT } from '@angular/common';
import { TranslatePipe } from '@ngx-translate/core';

/**
 * Un champ de lien avec « Coller » : un toucher met le texte du presse-papiers dans le champ (au lieu de l'appui long puis « Coller » du clavier),
 * et « ✕ » le vide. Quand le navigateur refuse de lire le presse-papiers (autorisation, ancien navigateur), le champ prend le focus : le collage
 * normal du système reste possible. Le texte lu n'est jamais gardé ni remonté : il va dans `value`, que la page maîtresse décide d'envoyer.
 */
@Component({
  selector: 'app-paste-field',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe],
  host: { class: 'relative block' },
  template: `
    <input #field type="text" class="app-input w-full" style="padding-right:104px" inputmode="url" autocomplete="off" autocapitalize="none" spellcheck="false"
           [attr.aria-label]="label()" [attr.maxlength]="maxLength()" [attr.data-testid]="testId()" [placeholder]="placeholder()" [disabled]="disabled()"
           [attr.aria-invalid]="invalid() ? 'true' : null" [value]="value()" (input)="value.set($any($event.target).value)" />
    <button type="button" class="absolute right-1.5 top-1/2 inline-flex min-h-11 -translate-y-1/2 items-center rounded-(--radius-button) px-3.5 text-[13px] font-bold uppercase tracking-wider disabled:opacity-40"
            style="color:var(--text-light);border:1px solid var(--border-neutral);background:transparent"
            [disabled]="disabled()" [attr.aria-label]="(value() === '' ? 'ui.pasteField.paste' : 'ui.pasteField.clear') | translate" data-testid="paste-field-button" (click)="onButton()">
      {{ (value() === '' ? 'ui.pasteField.paste' : 'ui.pasteField.clearShort') | translate }}
    </button>
  `,
})
export class PasteFieldComponent {
  readonly value = model('');
  readonly label = input('');
  readonly placeholder = input('');
  readonly maxLength = input<number | null>(null);
  readonly disabled = input(false);
  readonly invalid = input(false);
  readonly testId = input('paste-field-input');

  private readonly document = inject(DOCUMENT);
  private readonly field = viewChild.required<ElementRef<HTMLInputElement>>('field');

  protected async onButton(): Promise<void> {
    if (this.value() !== '') {
      this.value.set('');
      this.field().nativeElement.focus();
      return;
    }
    await this.paste();
  }

  /**
   * Met le texte du presse-papiers dans le champ (rien s'il est vide ; avec `onlyLinks`, seulement un lien `http(s)`), sinon donne le focus au champ.
   * Public pour un champ qui s'ouvre d'un toucher et se remplit tout seul.
   */
  async paste(onlyLinks = false): Promise<void> {
    const clipboard = this.document.defaultView?.navigator.clipboard;
    try {
      const text = clipboard?.readText ? (await clipboard.readText()).trim() : '';
      if (text !== '' && (!onlyLinks || /^https?:\/\//i.test(text))) {
        this.value.set(text);
        return;
      }
    } catch {
      // Autorisation refusée ou lecture impossible : le collage du système prend le relais.
    }
    this.field().nativeElement.focus();
  }
}
