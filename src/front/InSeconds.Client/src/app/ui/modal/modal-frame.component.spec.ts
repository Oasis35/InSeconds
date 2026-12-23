import { DialogRef } from '@angular/cdk/dialog';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { ModalFrameComponent } from './modal-frame.component';

@Component({
  imports: [ModalFrameComponent],
  template: '<app-modal-frame title="Titre"><p id="content">Contenu</p><div modalActions id="actions">Actions</div></app-modal-frame>',
})
class HostComponent {}

describe('ModalFrameComponent', () => {
  function render(disableClose = false) {
    const close = vi.fn();
    TestBed.configureTestingModule({ providers: [provideTranslateService({ fallbackLang: 'fr' }), { provide: DialogRef, useValue: { close, disableClose, containerInstance: null } }] });
    const fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
    return { close, element: fixture.nativeElement as HTMLElement };
  }

  it('montre le titre, le contenu et les actions projetés', () => {
    const { element } = render();

    expect(element.querySelector('h2')!.textContent).toContain('Titre');
    expect(element.querySelector('#content')!.textContent).toBe('Contenu');
    expect(element.querySelector('#actions')!.textContent).toBe('Actions');
  });

  it('ferme la fenêtre au clic sur la croix, qui est une cible tactile de 44 px', () => {
    const { close, element } = render();
    const button = element.querySelector<HTMLButtonElement>('button')!;

    expect(button.getAttribute('aria-label')).toBe('common.close');
    expect(button.getBoundingClientRect().width).toBeGreaterThanOrEqual(44);
    expect(button.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
    button.click();

    expect(close).toHaveBeenCalledTimes(1);
  });

  it("ne ferme pas une fenêtre dont la fermeture est interdite le temps d'une action", () => {
    const { close, element } = render(true);

    element.querySelector<HTMLButtonElement>('button')!.click();

    expect(close).not.toHaveBeenCalled();
  });
});
