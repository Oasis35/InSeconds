import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { ToastService } from '../../../ui/toast/toast.service';
import { ShareButtonComponent } from './share-button.component';

describe('ShareButtonComponent', () => {
  function render(inputs: Record<string, unknown>) {
    TestBed.configureTestingModule({ providers: [provideTranslateService()] });
    const fixture = TestBed.createComponent(ShareButtonComponent);
    fixture.componentRef.setInput('copied', false);
    for (const [name, value] of Object.entries(inputs)) fixture.componentRef.setInput(name, value);
    fixture.detectChanges();
    return fixture;
  }

  it('émet « share » au clic', () => {
    const fixture = render({});
    const emitted = vi.fn();
    fixture.componentInstance.share.subscribe(emitted);
    (fixture.nativeElement as HTMLElement).querySelector('button')!.click();
    expect(emitted).toHaveBeenCalledOnce();
  });

  it('désactive le bouton quand « disabled »', () => {
    const fixture = render({ disabled: true });
    expect((fixture.nativeElement as HTMLElement).querySelector('button')!.disabled).toBe(true);
  });

  it('affiche le message d’échec seulement quand « failed »', () => {
    expect((render({}).nativeElement as HTMLElement).querySelector('p')).toBeNull();
  });

  it('affiche le message d’échec quand « failed »', () => {
    TestBed.resetTestingModule();
    expect((render({ failed: true }).nativeElement as HTMLElement).querySelector('p')).not.toBeNull();
  });

  it('un mode donne ses propres libellés ; ceux du Daily sont les défauts', () => {
    const daily = render({}).nativeElement as HTMLElement;
    expect(daily.querySelector('button')!.textContent).toContain('gameplay.share.button');

    TestBed.resetTestingModule();
    const custom = render({ labelKey: 'custom.share.share', copiedKey: 'custom.share.shareCopied', failedKey: 'custom.share.shareFailed', failed: true }).nativeElement as HTMLElement;
    expect(custom.querySelector('button')!.textContent).toContain('custom.share.share');
    expect(custom.querySelector('p')!.textContent).toContain('custom.share.shareFailed');

    TestBed.resetTestingModule();
    const copied = render({ labelKey: 'custom.share.share', copiedKey: 'custom.share.shareCopied', copied: true }).nativeElement as HTMLElement;
    expect(copied.querySelector('button')!.textContent).toContain('custom.share.shareCopied');
  });

  it('copié : un message de confirmation, une seule fois ; pas de message tant que rien n\'est copié', () => {
    const fixture = render({ copied: false });
    const toasts = TestBed.inject(ToastService);
    expect(toasts.toasts()).toHaveLength(0);

    fixture.componentRef.setInput('copied', true);
    fixture.detectChanges();
    expect(toasts.toasts().map(t => t.messageKey)).toEqual(['common.copiedToast']);

    fixture.detectChanges();
    expect(toasts.toasts()).toHaveLength(1);
  });

  describe('bonnet de Noël', () => {
    afterEach(() => vi.useRealTimers());
    const hat = (el: HTMLElement) => el.querySelector('[data-testid="santa-hat"]');

    it('le pose sur un bouton « festive » le 17 décembre', () => {
      vi.useFakeTimers({ now: new Date('2026-12-17T10:00:00') });
      expect(hat(render({ festive: true }).nativeElement)).not.toBeNull();
    });

    it('ne le pose pas sans « festive » (autres modes)', () => {
      vi.useFakeTimers({ now: new Date('2026-12-17T10:00:00') });
      expect(hat(render({}).nativeElement)).toBeNull();
    });

    it('ne le pose plus après le 25 décembre', () => {
      vi.useFakeTimers({ now: new Date('2026-12-26T00:00:00') });
      expect(hat(render({ festive: true }).nativeElement)).toBeNull();
    });
  });
});
