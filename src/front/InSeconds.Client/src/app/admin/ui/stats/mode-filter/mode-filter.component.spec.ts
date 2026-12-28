import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { ModeFilterComponent } from './mode-filter.component';

describe('ModeFilterComponent', () => {
  function render(mode: string | null) {
    TestBed.configureTestingModule({ imports: [ModeFilterComponent], providers: [provideTranslateService()] });
    const fixture = TestBed.createComponent(ModeFilterComponent);
    fixture.componentRef.setInput('mode', mode);
    fixture.detectChanges();
    return { fixture, element: fixture.nativeElement as HTMLElement };
  }

  it('« Tous » puis chaque mode, celui qui est lu est marqué', () => {
    const buttons = Array.from(render(null).element.querySelectorAll('button'));

    expect(buttons.map(b => b.getAttribute('data-testid'))).toEqual(['mode-all', 'mode-daily', 'mode-playlists', 'mode-live']);
    expect(buttons.map(b => b.getAttribute('aria-pressed'))).toEqual(['true', 'false', 'false', 'false']);
  });

  it('annonce le mode choisi', () => {
    const { fixture, element } = render('live');
    const chosen = vi.fn();
    fixture.componentInstance.modeSelected.subscribe(chosen);

    element.querySelector<HTMLElement>('[data-testid="mode-playlists"]')!.click();
    element.querySelector<HTMLElement>('[data-testid="mode-all"]')!.click();

    expect(chosen.mock.calls).toEqual([['playlists'], [null]]);
  });
});
