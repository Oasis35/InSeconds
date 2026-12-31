import { Injectable, Injector, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ComponentType, createGlobalPositionStrategy, createNoopScrollStrategy } from '@angular/cdk/overlay';
import { Dialog, DialogRef } from '@angular/cdk/dialog';
import { firstValueFrom, fromEvent, merge, startWith, takeUntil } from 'rxjs';
import { ConfirmDialogComponent, ConfirmDialogData } from './confirm-dialog.component';
import { ModalPresence } from './modal-presence';

export interface ModalOptions<D> {
  data?: D;
  /** Largeur maximale de la fenêtre (CSS). */
  maxWidth?: string;
  /** Empêche la fermeture par Échap et par le fond (étape qui doit aller au bout). */
  disableClose?: boolean;
  /**
   * Injecteur de la fenêtre. Sans lui, elle ne voit que les services de la racine : pour qu'elle
   * retrouve ceux de la page qui l'ouvre (un store fourni par la route), passer l'injecteur de la page.
   */
  injector?: Injector;
  /** Classe de panneau en plus de celle de la modale (un style propre à une fenêtre, par exemple son alignement). */
  panelClass?: string;
  /** Panneau bas : le geste « retour » d'Android le ferme au lieu de quitter la page. */
  closeOnBack?: boolean;
}

/** Entre le bouton et sa bulle, et entre la bulle et les bords de l'écran (px). */
const BUBBLE_GAP = 8;
const BUBBLE_MARGIN = 12;
const BUBBLE_WIDTH = 360;
/** De combien la bulle dépasse au plus à droite de son bouton, pour finir près du bord de la colonne. */
const BUBBLE_OVERHANG = 56;

/** `CloseWatcher` (Chromium) : pas encore dans les types du DOM. */
type CloseWatcherType = new () => EventTarget & { destroy(): void };

function closeOnBackGesture(ref: Pick<DialogRef, 'close' | 'closed'>): void {
  const type = (window as { CloseWatcher?: CloseWatcherType }).CloseWatcher;
  if (!type) return;
  const watcher = new type();
  watcher.addEventListener('close', () => ref.close());
  ref.closed.subscribe(() => watcher.destroy());
}

/**
 * Ouvre les fenêtres de l'app avec le CDK Dialog : piège du focus, Échap, fond
 * cliquable, retour du focus à l'élément d'origine et `role="dialog"` viennent de la bibliothèque,
 * plus du code maison. Trois présentations :
 * - `open` : modale centrée ;
 * - `openSheet` : panneau bas (série, confirmations en cours de partie).
 * - `openAnchored` : bulle accrochée au bouton qui l'ouvre (la cloche de l'accueil).
 * Le contenu utilise `<app-modal-frame>` pour le titre et le bouton de fermeture ; une bulle n'en a pas, son nom est `ariaLabel`.
 */
@Injectable({ providedIn: 'root' })
export class ModalService {
  private readonly dialog = inject(Dialog);
  private readonly injector = inject(Injector);

  constructor() {
    const presence = inject(ModalPresence);
    merge(this.dialog.afterOpened, this.dialog.afterAllClosed)
      .pipe(takeUntilDestroyed())
      .subscribe(() => presence.set(this.dialog.openDialogs.length > 0));
  }

  open<R, D = unknown, C = unknown>(component: ComponentType<C>, options: ModalOptions<D> = {}): DialogRef<R, C> {
    return this.dialog.open<R, D, C>(component, {
      data: options.data,
      disableClose: options.disableClose ?? false,
      injector: options.injector,
      maxWidth: options.maxWidth ?? '24rem',
      width: 'calc(100% - 2rem)',
      panelClass: options.panelClass ? ['app-modal-panel', options.panelClass] : 'app-modal-panel',
      backdropClass: 'app-modal-backdrop',
      autoFocus: 'first-tabbable',
      restoreFocus: true,
      ariaModal: true,
    });
  }

  openSheet<R, D = unknown, C = unknown>(component: ComponentType<C>, options: ModalOptions<D> = {}): DialogRef<R, C> {
    const ref = this.dialog.open<R, D, C>(component, {
      data: options.data,
      disableClose: options.disableClose ?? false,
      injector: options.injector,
      maxWidth: options.maxWidth ?? '32rem',
      width: '100%',
      panelClass: 'app-sheet-panel',
      backdropClass: 'app-modal-backdrop',
      positionStrategy: createGlobalPositionStrategy(this.injector).centerHorizontally().bottom('0'),
      autoFocus: 'first-tabbable',
      restoreFocus: true,
      ariaModal: true,
    });
    if (options.closeOnBack) closeOnBackGesture(ref);
    return ref;
  }

  /**
   * Une bulle sous `anchor`, sa pointe vers lui, dans la fenêtre au-dessus de la barre du bas. Le fond laisse voir le bouton : le toucher, comme toucher à côté,
   * ferme la bulle, et le geste « retour » d'Android aussi (`CloseWatcher`) au lieu de quitter la page.
   */
  openAnchored<R, D = unknown, C = unknown>(component: ComponentType<C>, anchor: HTMLElement, options: ModalOptions<D> & { ariaLabel: string }): DialogRef<R, C> {
    const position = createGlobalPositionStrategy(this.injector);
    const ref = this.dialog.open<R, D, C>(component, {
      data: options.data,
      injector: options.injector,
      ariaLabel: options.ariaLabel,
      panelClass: 'app-bubble-panel',
      backdropClass: 'app-bubble-backdrop',
      positionStrategy: position,
      // La page derrière garde sa place : bloquer son défilement ferait sortir l'en-tête, collant, et le bouton avec lui. Le fond ne laisse défiler ni au doigt (styles) ni à la molette (plus bas).
      scrollStrategy: createNoopScrollStrategy(),
      autoFocus: 'dialog',
      restoreFocus: true,
      ariaModal: true,
    });
    const { overlayElement, backdropElement } = ref.overlayRef;
    fromEvent(window, 'resize').pipe(startWith(null), takeUntil(ref.closed)).subscribe(() => {
      const box = anchor.getBoundingClientRect();
      const center = box.left + box.width / 2;
      const screen = document.documentElement.clientWidth;
      const width = Math.min(BUBBLE_WIDTH, screen - 2 * BUBBLE_MARGIN);
      const left = Math.max(BUBBLE_MARGIN, Math.min(screen - BUBBLE_MARGIN, box.right + BUBBLE_OVERHANG) - width);
      position.top(`${box.bottom + BUBBLE_GAP}px`).left(`${left}px`);
      ref.overlayRef.updateSize({ width });
      ref.overlayRef.updatePosition();
      overlayElement.style.setProperty('--bubble-top', `${box.bottom + BUBBLE_GAP}px`);
      overlayElement.style.setProperty('--bubble-tip', `${center}px`);
      backdropElement?.style.setProperty('--anchor-x', `${center}px`);
      backdropElement?.style.setProperty('--anchor-y', `${box.top + box.height / 2}px`);
    });
    if (backdropElement) fromEvent<WheelEvent>(backdropElement, 'wheel', { passive: false }).pipe(takeUntil(ref.closed)).subscribe(event => event.preventDefault());
    closeOnBackGesture(ref);
    return ref;
  }

  /** Demande une confirmation dans un panneau bas ; `false` si le joueur ferme sans choisir. */
  async confirm(data: ConfirmDialogData): Promise<boolean> {
    const ref = this.openSheet<boolean, ConfirmDialogData, ConfirmDialogComponent>(ConfirmDialogComponent, { data });
    return (await firstValueFrom(ref.closed)) === true;
  }
}
