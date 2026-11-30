import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideTranslateService } from '@ngx-translate/core';
import { GuestAccountTileComponent } from './guest-account-tile.component';

@Component({
  imports: [GuestAccountTileComponent],
  template: `<app-guest-account-tile kind="demo" title="Un titre" body="Une phrase" [dismissible]="dismissible" (dismissed)="onDismissed()"><b tileIcon id="icon">i</b></app-guest-account-tile>`,
})
class Host {
  dismissible = true;
  onDismissed = vi.fn();
}

function render(dismissible = true) {
  const fixture = TestBed.createComponent(Host);
  fixture.componentInstance.dismissible = dismissible;
  fixture.detectChanges();
  return { el: fixture.nativeElement as HTMLElement, host: fixture.componentInstance };
}

describe('GuestAccountTileComponent', () => {
  beforeEach(() => TestBed.configureTestingModule({ providers: [provideRouter([]), provideTranslateService()] }));

  it('le titre, la phrase, l\'icône posée, « Créer un compte » et « J\'ai déjà un compte »', () => {
    const { el } = render();
    expect(el.querySelector('[data-testid="guest-tile"]')?.getAttribute('data-kind')).toBe('demo');
    expect(el.textContent).toContain('Un titre');
    expect(el.textContent).toContain('Une phrase');
    expect(el.querySelector('#icon')).not.toBeNull();
    expect(el.querySelector('[data-testid="guest-tile-create"]')?.getAttribute('href')).toBe('/account/login');
    expect(el.querySelector('[data-testid="guest-tile-login"]')?.getAttribute('href')).toBe('/account/login');
  });

  it('la croix ferme la tuile', () => {
    const { el, host } = render();
    (el.querySelector('[data-testid="guest-tile-dismiss"]') as HTMLButtonElement).click();
    expect(host.onDismissed).toHaveBeenCalledTimes(1);
  });

  it('sans croix quand elle ne se ferme pas', () => {
    expect(render(false).el.querySelector('[data-testid="guest-tile-dismiss"]')).toBeNull();
  });
});
