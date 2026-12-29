import { ChangeDetectionStrategy, Component, ElementRef, inject, input, signal, viewChild } from '@angular/core';

/**
 * Le « ? » d'aide : un rond qui ouvre une bulle pointée sur lui, avec le contenu projeté. La bulle se referme au toucher ailleurs et à Échap.
 * La bulle prend la largeur de l'ancêtre positionné le plus proche (la ligne qui porte le « ? » doit être `relative`), au-dessus ou en dessous.
 */
@Component({
  selector: 'app-help-bubble',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'inline-flex',
    '(document:click)': 'closeOnOutside($event)',
    '(document:keydown.escape)': 'open.set(false)',
  },
  template: `
    <button #trigger type="button" class="help-trigger" [class.is-open]="open()" [attr.aria-label]="label()" [attr.aria-expanded]="open()"
      data-testid="help-toggle" (click)="toggle()"><span aria-hidden="true">?</span></button>
    @if (open()) {
      <div class="help-bubble" [class.is-below]="placement() === 'below'" role="note" data-testid="help-bubble">
        <ng-content />
        <span class="help-arrow" aria-hidden="true" [style.left.px]="arrowLeft()"></span>
      </div>
    }
  `,
  styles: `
    .help-trigger {
      display: inline-flex; align-items: center; justify-content: center; width: 2.75rem; height: 2.75rem; flex-shrink: 0;
      border: 0; background: transparent; cursor: pointer; touch-action: manipulation; color: var(--text-muted);
    }
    .help-trigger span {
      display: flex; align-items: center; justify-content: center; width: 1.625rem; height: 1.625rem; border-radius: 9999px;
      border: 1px solid var(--border-neutral); font-size: 0.875rem; font-weight: 600;
    }
    .help-trigger.is-open { color: var(--color-accent-3); }
    .help-trigger.is-open span { border-color: var(--color-accent-3); }
    .help-bubble {
      position: absolute; left: 0; right: 0; bottom: calc(100% + 0.5rem); z-index: 20; max-width: 24rem; margin-inline: auto;
      display: flex; flex-direction: column; gap: 0.5rem; padding: 0.75rem 1rem; border-radius: var(--radius-card);
      border: 1px solid var(--border-medium); background: var(--bg-page); text-align: left; font-size: 0.875rem; font-weight: 400;
      line-height: 1.4; color: var(--text-light);
    }
    .help-bubble.is-below { bottom: auto; top: calc(100% + 0.5rem); }
    .help-arrow {
      position: absolute; bottom: -0.4375rem; width: 0.75rem; height: 0.75rem; transform: rotate(45deg); background: var(--bg-page);
      border-right: 1px solid var(--border-medium); border-bottom: 1px solid var(--border-medium);
    }
    .help-bubble.is-below .help-arrow { bottom: auto; top: -0.4375rem; transform: rotate(225deg); }
  `,
})
export class HelpBubbleComponent {
  /** Le nom accessible du « ? » (déjà traduit). */
  readonly label = input.required<string>();
  readonly placement = input<'above' | 'below'>('above');

  protected readonly open = signal(false);
  /** La place de la pointe, depuis le bord gauche de la bulle : sous (ou sur) le milieu du « ? ». */
  protected readonly arrowLeft = signal(0);
  private readonly trigger = viewChild.required<ElementRef<HTMLElement>>('trigger');
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  protected toggle(): void {
    if (!this.open()) this.arrowLeft.set(this.arrowPosition());
    this.open.update(value => !value);
  }

  protected closeOnOutside(event: Event): void {
    if (this.open() && !this.host.nativeElement.contains(event.target as Node)) this.open.set(false);
  }

  /** La bulle est centrée dans son ancêtre positionné et limitée à 24 rem : la pointe se compte depuis son bord. */
  private arrowPosition(): number {
    const button = this.trigger().nativeElement;
    const anchor = button.offsetParent as HTMLElement | null;
    if (!anchor) return 0;
    const width = Math.min(anchor.clientWidth, 24 * parseFloat(getComputedStyle(document.documentElement).fontSize));
    const bubbleLeft = anchor.getBoundingClientRect().left + (anchor.clientWidth - width) / 2;
    const rect = button.getBoundingClientRect();
    return Math.max(8, Math.min(width - 20, rect.left + rect.width / 2 - bubbleLeft - 6));
  }
}
