import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { ThemeActionsMenuComponent } from './theme-actions-menu.component';

describe('ThemeActionsMenuComponent', () => {
  function render(total: number) {
    TestBed.configureTestingModule({ providers: [provideTranslateService()] });
    const fixture = TestBed.createComponent(ThemeActionsMenuComponent);
    fixture.componentRef.setInput('total', total);
    fixture.detectChanges();
    const events: string[] = [];
    fixture.componentInstance.clear.subscribe(() => events.push('clear'));
    fixture.componentInstance.remove.subscribe(() => events.push('remove'));
    const el = fixture.nativeElement as HTMLElement;
    const click = (id: string) => { el.querySelector<HTMLElement>(`[data-testid="${id}"]`)!.click(); fixture.detectChanges(); };
    return { el, events, click };
  }

  it("reste fermé jusqu'au clic sur « ⋯ »", () => {
    const { el, click } = render(3);
    expect(el.querySelector('[data-testid="theme-more-menu"]')).toBeNull();
    click('theme-more');
    expect(el.querySelector('[data-testid="theme-more-menu"]')).not.toBeNull();
  });

  it('un thème avec des morceaux se vide mais ne se supprime pas', () => {
    const { el, events, click } = render(3);
    click('theme-more');
    expect(el.querySelector<HTMLButtonElement>('[data-testid="theme-delete"]')!.disabled).toBe(true);
    click('theme-clear');
    expect(events).toEqual(['clear']);
    expect(el.querySelector('[data-testid="theme-more-menu"]')).toBeNull();
  });

  it('un thème vide se supprime mais ne se vide pas', () => {
    const { el, events, click } = render(0);
    click('theme-more');
    expect(el.querySelector<HTMLButtonElement>('[data-testid="theme-clear"]')!.disabled).toBe(true);
    click('theme-delete');
    expect(events).toEqual(['remove']);
  });
});
