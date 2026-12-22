import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { PrepareProgressComponent } from './prepare-progress.component';

describe('PrepareProgressComponent', () => {
  function render(left: number, total: number): HTMLElement {
    TestBed.configureTestingModule({ providers: [provideTranslateService()] });
    const fixture = TestBed.createComponent(PrepareProgressComponent);
    fixture.componentRef.setInput('left', left);
    fixture.componentRef.setInput('total', total);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('remplit la barre en proportion des titres déjà cherchés', () => {
    const element = render(200, 314);
    expect(element.querySelector<HTMLElement>('span[aria-hidden]')!.style.width).toBe('36%');
    expect(element.querySelector('[data-testid="prepare-count"]')).not.toBeNull();
  });

  it('reste à 0 % sans titre, et à 100 % quand il ne reste rien', () => {
    expect(render(0, 0).querySelector<HTMLElement>('span[aria-hidden]')!.style.width).toBe('0%');
    TestBed.resetTestingModule();
    expect(render(0, 50).querySelector<HTMLElement>('span[aria-hidden]')!.style.width).toBe('100%');
  });
});
