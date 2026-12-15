import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { PasteFieldComponent } from './paste-field.component';

describe('PasteFieldComponent', () => {
  // Le presse-papiers simulé par un test ne doit pas gêner les specs suivants du même processus (le service de copie en a besoin).
  afterEach(() => Reflect.deleteProperty(window.navigator, 'clipboard'));

  function render(readText?: () => Promise<string>) {
    TestBed.configureTestingModule({ providers: [provideTranslateService()] });
    const clipboard = readText ? { readText } : undefined;
    Object.defineProperty(window.navigator, 'clipboard', { value: clipboard, configurable: true });
    const fixture = TestBed.createComponent(PasteFieldComponent);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const input = () => el.querySelector<HTMLInputElement>('input')!;
    const button = () => el.querySelector<HTMLButtonElement>('[data-testid="paste-field-button"]')!;
    const press = async () => { button().click(); await fixture.whenStable(); fixture.detectChanges(); };
    return { fixture, input, button, press };
  }

  it('« Coller » met le texte du presse-papiers dans le champ', async () => {
    const { fixture, input, press } = render(() => Promise.resolve('  https://link.deezer.com/s/3xK9 '));

    await press();

    expect(fixture.componentInstance.value()).toBe('https://link.deezer.com/s/3xK9');
    expect(input().value).toBe('https://link.deezer.com/s/3xK9');
  });

  it('quand la lecture est refusée, le champ prend le focus et reste vide', async () => {
    const { fixture, input, press } = render(() => Promise.reject(new DOMException('denied', 'NotAllowedError')));

    await press();

    expect(fixture.componentInstance.value()).toBe('');
    expect(document.activeElement).toBe(input());
  });

  it('sans API de presse-papiers, le champ prend le focus', async () => {
    const { fixture, input, press } = render();

    await press();

    expect(fixture.componentInstance.value()).toBe('');
    expect(document.activeElement).toBe(input());
  });

  it('le bouton devient « ✕ » quand le champ est rempli, et le vide', async () => {
    const { fixture, input, press } = render(() => Promise.resolve('x'));
    await press();

    await press();

    expect(fixture.componentInstance.value()).toBe('');
    expect(input().value).toBe('');
  });

  it('paste(true) ne remplit que d\'un lien http(s) et sinon donne le focus', async () => {
    const link = render(() => Promise.resolve('https://link.deezer.com/s/3xK9'));
    await link.fixture.componentInstance.paste(true);
    expect(link.fixture.componentInstance.value()).toBe('https://link.deezer.com/s/3xK9');
    TestBed.resetTestingModule();

    const other = render(() => Promise.resolve('une phrase copiée avant'));
    await other.fixture.componentInstance.paste(true);
    expect(other.fixture.componentInstance.value()).toBe('');
    expect(document.activeElement).toBe(other.input());
  });

  it('taper dans le champ met à jour la valeur', () => {
    const { fixture, input } = render();

    input().value = 'abc';
    input().dispatchEvent(new Event('input'));

    expect(fixture.componentInstance.value()).toBe('abc');
  });
});
