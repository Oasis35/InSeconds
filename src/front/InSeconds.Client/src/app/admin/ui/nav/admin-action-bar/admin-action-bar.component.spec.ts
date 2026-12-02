import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { ActionBarEntry } from '../../../domain/action-bar';
import { AdminActionBarComponent } from './admin-action-bar.component';

describe('AdminActionBarComponent', () => {
  const actions: ActionBarEntry[] = [
    { id: 'add', labelKey: 'admin.candidates.addBar', labelParams: { count: 2 }, variant: 'primary', disabled: false },
    { id: 'dismiss', labelKey: 'admin.candidates.dismiss', variant: 'neutral', disabled: true },
  ];

  function render() {
    TestBed.configureTestingModule({ providers: [provideTranslateService()] });
    const fixture = TestBed.createComponent(AdminActionBarComponent);
    fixture.componentRef.setInput('count', 2);
    fixture.componentRef.setInput('actions', actions);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const run: string[] = [];
    let cleared = 0;
    fixture.componentInstance.actionRun.subscribe(id => run.push(id));
    fixture.componentInstance.cleared.subscribe(() => cleared++);
    const q = <T extends HTMLElement>(testid: string) => el.querySelector<T>(`[data-testid="${testid}"]`)!;
    return { q, run, cleared: () => cleared };
  }

  it('montre le nombre choisi et une barre d\'outils nommée', () => {
    const { q } = render();

    expect(q('admin-action-bar').getAttribute('role')).toBe('toolbar');
    expect(q('admin-action-bar-count').textContent).toContain('admin.actionBar.count');
  });

  it('émet l\'identifiant de l\'action cliquée, et seulement si elle n\'est pas grisée', () => {
    const { q, run } = render();

    q('admin-action-add').click();
    q('admin-action-dismiss').click();

    expect(q<HTMLButtonElement>('admin-action-dismiss').disabled).toBe(true);
    expect(run).toEqual(['add']);
  });

  it('sort de la sélection par une croix de 44 px', () => {
    const { q, cleared } = render();

    q('admin-action-bar-clear').click();

    expect(cleared()).toBe(1);
    expect(q('admin-action-bar-clear').className).toContain('h-11');
    expect(q('admin-action-bar-clear').className).toContain('w-11');
  });

  it('donne un seul bouton plein : celui de l\'action principale', () => {
    const { q } = render();

    expect(q('admin-action-add').classList.contains('app-button--primary')).toBe(true);
    expect(q('admin-action-dismiss').classList.contains('app-button--primary')).toBe(false);
  });
});
