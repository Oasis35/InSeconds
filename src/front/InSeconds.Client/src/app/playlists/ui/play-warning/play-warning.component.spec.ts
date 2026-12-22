import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { PlayWarningChoice, PlayWarningComponent, PlayWarningData } from './play-warning.component';

describe('PlayWarningComponent', () => {
  function render(data: PlayWarningData) {
    const closed: PlayWarningChoice[] = [];
    TestBed.configureTestingModule({
      providers: [provideTranslateService(), { provide: DIALOG_DATA, useValue: data }, { provide: DialogRef, useValue: { close: (value: PlayWarningChoice) => closed.push(value) } }],
    });
    const fixture = TestBed.createComponent(PlayWarningComponent);
    fixture.detectChanges();
    return { el: fixture.nativeElement as HTMLElement, closed };
  }

  it('« Jouer quand même » ferme sur true, « Autre playlist » sur false', () => {
    const { el, closed } = render({ kind: 'low', playable: 38, read: 100, lost: 0 });

    el.querySelector<HTMLElement>('[data-testid="warning-play"]')!.click();
    el.querySelector<HTMLElement>('[data-testid="warning-other"]')!.click();

    expect(closed).toEqual([true, false]);
  });

  it('dit la raison de l\'avertissement : peu retrouvés, ou playlist trop longue', () => {
    expect(render({ kind: 'low', playable: 38, read: 100, lost: 0 }).el.textContent).toContain('playlists.warn.low.body');
    TestBed.resetTestingModule();
    expect(render({ kind: 'capped', playable: 9, read: null, lost: 0 }).el.textContent).toContain('playlists.warn.capped.body');
  });

  it('une playlist plus longue que le plafond dit que ce n\'est pas un bug', () => {
    const { el } = render({ kind: 'capped', playable: 600, read: null, lost: 0, announced: 1500, limit: 1200 });

    expect(el.textContent).toContain('playlists.warn.capped.body');
  });

  it('propose « Retrouver les perdus » seulement s\'il y en a, et ferme sur « find »', () => {
    const { el, closed } = render({ kind: 'low', playable: 38, read: 100, lost: 62 });

    el.querySelector<HTMLElement>('[data-testid="warning-find"]')!.click();

    expect(closed).toEqual(['find']);
    TestBed.resetTestingModule();
    expect(render({ kind: 'low', playable: 38, read: 100, lost: 0 }).el.querySelector('[data-testid="warning-find"]')).toBeNull();
    TestBed.resetTestingModule();
    expect(render({ kind: 'capped', playable: 9, read: null, lost: 3 }).el.querySelector('[data-testid="warning-find"]')).toBeNull();
  });
});
