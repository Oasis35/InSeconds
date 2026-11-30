import { ChangeDetectionStrategy, Component, ElementRef, effect, inject, input, output, untracked } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { ButtonComponent, ButtonVariant } from '../../../ui/button/button.component';
import { pop } from '../../../ui/motion/motion';
import { ToastService } from '../../../ui/toast/toast.service';

/**
 * Le bouton de partage de la fin d'une partie, commun aux modes (un mode n'importe pas l'autre) : « Partager mon score » au Daily, « Partager mon
 * score » (en contour neutre sous « Rejouer ») et « Partager la playlist » aux Setlist. Chaque mode donne ses clés de traduction ; les défauts sont ceux du Daily.
 * Quand le navigateur n'a pas de partage natif, la grille est copiée : le bouton prend son libellé « copié », fait un petit rebond et un message le confirme
 * en bas de l'écran (le menu de partage du téléphone, lui, est celui du système : rien n'est animé).
 */
@Component({
  selector: 'app-share-button',
  imports: [TranslatePipe, ButtonComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './share-button.component.html',
})
export class ShareButtonComponent {
  readonly copied = input.required<boolean>();
  readonly failed = input(false);
  readonly disabled = input(false);
  readonly labelKey = input('gameplay.share.button');
  readonly copiedKey = input('gameplay.share.copied');
  readonly failedKey = input('gameplay.share.failed');
  /** Principal (le Daily) ; neutre quand une autre action est la principale de l'écran (« Rejouer » à la fin d'un run). */
  readonly variant = input<ButtonVariant>('primary');
  readonly share = output<void>();

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly toasts = inject(ToastService);

  constructor() {
    effect(() => {
      if (!this.copied()) return;
      untracked(() => {
        const button = this.host.nativeElement.querySelector('button');
        if (button) pop(button);
        this.toasts.show('common.copiedToast', { tone: 'neutral', durationMs: 2500 });
      });
    });
  }
}
