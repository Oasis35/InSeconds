import { ChangeDetectionStrategy, Component, InjectionToken, Injector, inject } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { firstValueFrom } from 'rxjs';
import { ModalFrameComponent } from './modal-frame.component';
import { ModalPresence } from './modal-presence';
import { ModalService } from './modal.service';

@Component({
  imports: [ModalFrameComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<app-modal-frame title="Renommer"><input id="field" /></app-modal-frame>`,
})
class SampleContentComponent {}

const PAGE_SERVICE = new InjectionToken<string>('PAGE_SERVICE');

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<span id="page-service">{{ service }}</span>`,
})
class NeedsPageServiceComponent {
  protected readonly service = inject(PAGE_SERVICE);
}

describe('ModalService', () => {
  let modal: ModalService;
  let opener: HTMLButtonElement;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideTranslateService()] });
    modal = TestBed.inject(ModalService);
    opener = document.body.appendChild(document.createElement('button'));
    opener.focus();
  });

  afterEach(() => {
    opener.remove();
    document.querySelectorAll('.cdk-overlay-container').forEach(el => (el.innerHTML = ''));
  });

  it('une classe de panneau demandée s\'ajoute à celle de la modale, et les autres modales n\'en portent aucune', () => {
    const plain = modal.open(SampleContentComponent);
    const pane = () => Array.from(document.querySelectorAll('.cdk-overlay-pane'));
    expect(pane().every(p => p.classList.contains('app-modal-panel') && !p.classList.contains('app-video-dialog-panel'))).toBe(true);
    plain.close();

    modal.open(SampleContentComponent, { panelClass: 'app-video-dialog-panel' });

    expect(pane().some(p => p.classList.contains('app-modal-panel') && p.classList.contains('app-video-dialog-panel'))).toBe(true);
  });

  const settle = () => new Promise(resolve => setTimeout(resolve, 0));
  // Échap est écouté par le CDK sur le document (OverlayKeyboardDispatcher), depuis l'élément qui a le focus.
  const pressEscape = () =>
    (document.activeElement ?? document.body).dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', keyCode: 27, bubbles: true } as KeyboardEventInit),
    );
  const dialogElement = () => document.querySelector<HTMLElement>('[role="dialog"]');

  it('ouvre une fenêtre accessible, reliée à son titre, avec le focus à l\'intérieur', async () => {
    modal.open(SampleContentComponent);
    await settle();

    const dialog = dialogElement()!;
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    const title = document.getElementById(dialog.getAttribute('aria-labelledby')!.split(' ')[0]);
    expect(title?.textContent).toContain('Renommer');
    expect(dialog.contains(document.activeElement)).toBe(true);
  });

  it('donne à la fenêtre les services de la page qui l\'ouvre quand on lui passe son injecteur', async () => {
    const page = Injector.create({ providers: [{ provide: PAGE_SERVICE, useValue: 'store de la page' }], parent: TestBed.inject(Injector) });

    modal.open(NeedsPageServiceComponent, { injector: page });
    await settle();

    expect(document.getElementById('page-service')?.textContent).toBe('store de la page');
  });

  it('se ferme avec Échap et rend le focus à l\'élément d\'origine', async () => {
    const ref = modal.open(SampleContentComponent);
    await settle();

    const closed = firstValueFrom(ref.closed);
    pressEscape();
    await closed;
    await settle();

    expect(dialogElement()).toBeNull();
    expect(document.activeElement).toBe(opener);
  });

  it('se ferme en cliquant sur le fond', async () => {
    const ref = modal.open(SampleContentComponent);
    await settle();

    const closed = firstValueFrom(ref.closed);
    document.querySelector<HTMLElement>('.app-modal-backdrop')!.click();

    expect(await closed).toBeUndefined();
  });

  it('ferme avec le bouton du cadre', async () => {
    const ref = modal.open(SampleContentComponent);
    await settle();

    const closed = firstValueFrom(ref.closed);
    dialogElement()!.querySelector<HTMLButtonElement>('button[aria-label]')!.click();

    await closed;
    expect(dialogElement()).toBeNull();
  });

  it('dit à ModalPresence qu\'une fenêtre est ouverte, jusqu\'à la fermeture de la dernière', async () => {
    const presence = TestBed.inject(ModalPresence);
    expect(presence.open()).toBe(false);

    const first = modal.open(SampleContentComponent);
    const second = modal.openSheet(SampleContentComponent);
    await settle();
    expect(presence.open()).toBe(true);

    second.close();
    await settle();
    expect(presence.open()).toBe(true);

    first.close();
    await settle();
    expect(presence.open()).toBe(false);
  });

  it('ouvre un panneau bas', async () => {
    modal.openSheet(SampleContentComponent);
    await settle();

    expect(document.querySelector('.app-sheet-panel [role="dialog"]')).not.toBeNull();
  });

  describe('bulle accrochée', () => {
    const open = () => modal.openAnchored(NeedsPageServiceComponent, opener, {
      ariaLabel: 'Notifications', injector: Injector.create({ providers: [{ provide: PAGE_SERVICE, useValue: 'x' }], parent: TestBed.inject(Injector) }),
    });

    it('porte son nom, vise le bouton qui l\'ouvre et ne sort pas de l\'écran', async () => {
      opener.style.cssText = 'position:fixed;top:10px;left:20px;width:44px;height:44px';
      open();
      await settle();

      const pane = document.querySelector<HTMLElement>('.app-bubble-panel')!;
      expect(dialogElement()!.getAttribute('aria-label')).toBe('Notifications');
      expect(pane.getBoundingClientRect().left).toBeGreaterThanOrEqual(0);
      expect(Number.parseFloat(pane.style.getPropertyValue('--bubble-tip'))).toBeCloseTo(42);
      expect(document.querySelector<HTMLElement>('.app-bubble-backdrop')!.style.getPropertyValue('--anchor-x')).toBe('42px');
    });

    it.each([[412, 344], [320, 256], [360, 330]])('reste dans un écran de %i px', async (screen, right) => {
      vi.spyOn(document.documentElement, 'clientWidth', 'get').mockReturnValue(screen);
      opener.style.cssText = `position:fixed;top:10px;left:${right - 44}px;width:44px;height:44px`;
      open();
      await settle();

      const box = document.querySelector<HTMLElement>('.app-bubble-panel')!.getBoundingClientRect();
      expect(box.left).toBeGreaterThanOrEqual(12);
      expect(box.right).toBeCloseTo(screen - 12);
    });

    it('se ferme au fond, et par le geste retour d\'Android (CloseWatcher)', async () => {
      let watcher: EventTarget | undefined;
      const destroy = vi.fn();
      vi.stubGlobal('CloseWatcher', class extends EventTarget {
        readonly destroy = destroy;
        constructor() {
          super();
          watcher = this;
        }
      });
      open();
      watcher!.dispatchEvent(new Event('close'));
      await settle();
      expect(dialogElement()).toBeNull();
      expect(destroy).toHaveBeenCalledTimes(1);

      vi.unstubAllGlobals();
      open();
      document.querySelector<HTMLElement>('.app-bubble-backdrop')!.click();
      await settle();
      expect(dialogElement()).toBeNull();
    });
  });

  describe('openSheet avec closeOnBack', () => {
    it('se ferme par le geste retour d\'Android (CloseWatcher)', async () => {
      let watcher: EventTarget | undefined;
      vi.stubGlobal('CloseWatcher', class extends EventTarget {
        readonly destroy = vi.fn();
        constructor() {
          super();
          watcher = this;
        }
      });
      TestBed.inject(ModalService).openSheet(SampleContentComponent, { closeOnBack: true });
      await settle();

      watcher!.dispatchEvent(new Event('close'));
      await settle();

      expect(dialogElement()).toBeNull();
      vi.unstubAllGlobals();
    });
  });

  describe('confirm', () => {
    const data = { title: 'Abandonner ?', body: 'La partie sera perdue.', confirmLabel: 'Abandonner', cancelLabel: 'Continuer', tone: 'danger' as const };

    async function buttons(): Promise<HTMLButtonElement[]> {
      await settle();
      return [...dialogElement()!.querySelectorAll<HTMLButtonElement>('button.app-button')];
    }

    it('met le focus sur l\'annulation : Entrée par réflexe ne détruit rien', async () => {
      void modal.confirm(data);
      const [, cancel] = await buttons();

      expect(document.activeElement).toBe(cancel);
    });

    it('renvoie true sur confirmation', async () => {
      const answer = modal.confirm(data);
      const [confirm] = await buttons();

      confirm.click();

      expect(await answer).toBe(true);
    });

    it('renvoie false sur annulation ou fermeture', async () => {
      const cancelled = modal.confirm(data);
      (await buttons())[1].click();
      expect(await cancelled).toBe(false);

      const dismissed = modal.confirm(data);
      await settle();
      pressEscape();
      expect(await dismissed).toBe(false);
    });
  });
});
