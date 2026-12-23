import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { PlayWarningComponent, PlayWarningData } from './play-warning.component';

describe('PlayWarningComponent', () => {
  function render() {
    const closed: boolean[] = [];
    const data: PlayWarningData = { announced: 1500, limit: 1200 };
    TestBed.configureTestingModule({
      providers: [provideTranslateService(), { provide: DIALOG_DATA, useValue: data }, { provide: DialogRef, useValue: { close: (value: boolean) => closed.push(value) } }],
    });
    const fixture = TestBed.createComponent(PlayWarningComponent);
    fixture.detectChanges();
    return { el: fixture.nativeElement as HTMLElement, closed };
  }

  it('« Jouer quand même » ferme sur true, « Autre playlist » sur false', () => {
    const { el, closed } = render();

    el.querySelector<HTMLElement>('[data-testid="warning-play"]')!.click();
    el.querySelector<HTMLElement>('[data-testid="warning-other"]')!.click();

    expect(closed).toEqual([true, false]);
  });

  it('dit que la playlist est plus longue que ce qu\'on en lit', () => {
    expect(render().el.textContent).toContain('playlists.warn.capped.body');
  });
});
