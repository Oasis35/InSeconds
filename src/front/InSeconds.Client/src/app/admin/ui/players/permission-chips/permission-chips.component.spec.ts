import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { PermissionChipsComponent } from './permission-chips.component';

describe('PermissionChipsComponent', () => {
  function render(keys: readonly string[]) {
    TestBed.configureTestingModule({ providers: [provideTranslateService()] });
    const fixture = TestBed.createComponent(PermissionChipsComponent);
    fixture.componentRef.setInput('keys', keys);
    fixture.detectChanges();
    return (fixture.nativeElement as HTMLElement).querySelectorAll('[data-testid="permission-chip"]');
  }

  it('montre une pastille par droit, avec son libellé', () => {
    const chips = render(['catalogue.contribute', 'players.tester']);

    expect(chips).toHaveLength(2);
    expect(chips[1].textContent).toContain('admin.permissions.players.tester.label');
  });

  it('ne montre pas de pastille pour le droit admin (son badge la remplace)', () => {
    const chips = render(['players.admin', 'players.tester']);

    expect(chips).toHaveLength(1);
    expect(chips[0].textContent).toContain('players.tester');
  });

  it('ne montre rien pour un compte sans droit', () => {
    expect(render([])).toHaveLength(0);
  });
});
