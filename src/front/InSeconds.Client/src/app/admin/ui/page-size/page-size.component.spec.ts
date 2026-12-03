import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { PageSizeComponent } from './page-size.component';

describe('PageSizeComponent', () => {
  function render() {
    TestBed.configureTestingModule({ providers: [provideTranslateService()] });
    const fixture = TestBed.createComponent(PageSizeComponent);
    fixture.componentRef.setInput('sizes', [10, 25, 50]);
    fixture.componentRef.setInput('value', 25);
    fixture.detectChanges();
    const chosen: number[] = [];
    fixture.componentInstance.valueChange.subscribe(v => chosen.push(v));
    return { el: fixture.nativeElement as HTMLElement, chosen };
  }

  it("marque la taille en vigueur et n'émet que pour une autre", () => {
    const { el, chosen } = render();

    expect(el.querySelector('[data-testid="page-size-25"]')!.getAttribute('aria-pressed')).toBe('true');
    expect(el.querySelector('[data-testid="page-size-10"]')!.getAttribute('aria-pressed')).toBe('false');

    el.querySelector<HTMLButtonElement>('[data-testid="page-size-25"]')!.click();
    el.querySelector<HTMLButtonElement>('[data-testid="page-size-50"]')!.click();

    expect(chosen).toEqual([50]);
  });
});
