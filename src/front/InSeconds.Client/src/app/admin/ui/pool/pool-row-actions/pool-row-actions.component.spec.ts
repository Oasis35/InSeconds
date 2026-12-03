import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { PoolTrack } from '../../../domain/pool-track';
import { poolTrack } from '../../../domain/testing/pool-track.fixture';
import { PoolRowActionsComponent } from './pool-row-actions.component';

describe('PoolRowActionsComponent', () => {
  function render(track: PoolTrack, inputs: Partial<{ view: string; active: boolean; playing: boolean; loading: boolean; failed: boolean }> = {}) {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [provideTranslateService()] });
    const fixture = TestBed.createComponent(PoolRowActionsComponent);
    fixture.componentRef.setInput('track', track);
    for (const [name, value] of Object.entries(inputs)) fixture.componentRef.setInput(name, value);
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    const find = (testId: string) => element.querySelector<HTMLButtonElement>(`[data-testid="${testId}"]`);
    return { fixture, component: fixture.componentInstance, element, find };
  }

  it('un clic sur une action ne remonte pas à la ligne (qui ouvrirait la feuille)', () => {
    const { element, find } = render(poolTrack());
    const parent = document.createElement('div');
    const onRow = vi.fn();
    parent.addEventListener('click', onRow);
    parent.appendChild(element);

    find('listen-track')!.click();
    find('edit-track')!.click();

    expect(onRow).not.toHaveBeenCalled();
  });

  it('chargement : « … » ; lecture : pause ; échec : le dit', () => {
    expect(render(poolTrack(), { active: true, loading: true }).find('listen-track')?.getAttribute('data-state')).toBe('loading');
    expect(render(poolTrack(), { active: true, playing: true }).find('listen-track')?.getAttribute('data-state')).toBe('pause');
    expect(render(poolTrack(), { failed: true }).find('listen-track')?.getAttribute('aria-label')).toBe('admin.candidates.listenFailed');
  });

  it('chaque bouton a un nom accessible', () => {
    const { element } = render(poolTrack());

    for (const button of Array.from(element.querySelectorAll('button'))) expect(button.getAttribute('aria-label')).toBeTruthy();
  });
});
