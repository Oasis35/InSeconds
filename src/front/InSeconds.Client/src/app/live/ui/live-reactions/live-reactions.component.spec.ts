import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { LiveReaction } from '../../domain/live-state';
import { LiveReactionsComponent } from './live-reactions.component';

describe('LiveReactionsComponent', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideTranslateService()] });
  });

  it('propose les trois réactions, marque la choisie et envoie celle qu\'on touche', () => {
    const fixture = TestBed.createComponent(LiveReactionsComponent);
    fixture.componentRef.setInput('chosen', 'hard');
    const sent: LiveReaction[] = [];
    fixture.componentInstance.react.subscribe(r => sent.push(r));
    fixture.detectChanges();
    const buttons = [...fixture.nativeElement.querySelectorAll('button')] as HTMLButtonElement[];

    expect(buttons.map(b => b.getAttribute('aria-pressed'))).toEqual(['false', 'true', 'false']);
    buttons[2].click();
    expect(sent).toEqual(['love']);
  });
});
