import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { PlayWarningComponent, PlayWarningData } from './play-warning.component';

describe('PlayWarningComponent', () => {
  function render(data: PlayWarningData) {
    const closed: boolean[] = [];
    TestBed.configureTestingModule({
      providers: [provideTranslateService(), { provide: DIALOG_DATA, useValue: data }, { provide: DialogRef, useValue: { close: (value: boolean) => closed.push(value) } }],
    });
    const fixture = TestBed.createComponent(PlayWarningComponent);
    fixture.detectChanges();
    return { el: fixture.nativeElement as HTMLElement, closed };
  }

  it('« Jouer quand même » ferme sur true, « Autre playlist » sur false', () => {
    const { el, closed } = render({ kind: 'low', playable: 38, read: 100 });

    el.querySelector<HTMLElement>('[data-testid="warning-play"]')!.click();
    el.querySelector<HTMLElement>('[data-testid="warning-other"]')!.click();

    expect(closed).toEqual([true, false]);
  });

  it('dit la raison de l\'avertissement : peu retrouvés, ou petite playlist', () => {
    expect(render({ kind: 'low', playable: 38, read: 100 }).el.textContent).toContain('playlists.warn.low.body');
    TestBed.resetTestingModule();
    expect(render({ kind: 'small', playable: 9, read: null }).el.textContent).toContain('playlists.warn.small.body');
  });
});
