import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { LiveAvatarComponent } from './live-avatar.component';

describe('LiveAvatarComponent', () => {
  function render(inputs: Record<string, unknown>): HTMLElement {
    TestBed.configureTestingModule({ providers: [provideTranslateService()] });
    const fixture = TestBed.createComponent(LiveAvatarComponent);
    Object.entries(inputs).forEach(([name, value]) => fixture.componentRef.setInput(name, value));
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('un ami : son initiale en violet, le rond plein une fois qu\'il a répondu', () => {
    const el = render({ name: 'élo', friend: true, filled: true });
    expect(el.textContent?.trim()).toBe('É');
    expect(el.dataset['filled']).toBe('true');
    expect(el.className).toContain('bg-(--color-violet)');
  });

  it('un inconnu : la même chose en gris', () => {
    expect(render({ name: 'Max', filled: true }).className).toContain('bg-(--text-faint)');
  });

  it('le joueur : « Toi » en ambre, contour tant qu\'il cherche', () => {
    const el = render({ you: true });
    expect(el.textContent?.trim()).toBe('live.you');
    expect(el.className).toContain('border-(--color-accent-3)');
    expect(el.className).not.toContain('bg-(--color-accent-3)');
  });

  it('ceux qui ne tiennent pas : leur nombre, tel quel', () => {
    expect(render({ name: '+12' }).textContent?.trim()).toBe('+12');
  });
});
