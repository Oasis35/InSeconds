import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { LiveVote } from '../../domain/live-state';
import { LiveVoteComponent } from './live-vote.component';

describe('LiveVoteComponent', () => {
  it('émet le vote touché et montre celui que le serveur a gardé', () => {
    TestBed.configureTestingModule({ providers: [provideTranslateService()] });
    const fixture = TestBed.createComponent(LiveVoteComponent);
    const cast: LiveVote[] = [];
    fixture.componentInstance.cast.subscribe(vote => cast.push(vote));
    fixture.componentRef.setInput('chosen', 'more');
    fixture.detectChanges();
    const title = () => (fixture.nativeElement as HTMLElement).querySelector('[data-testid="live-vote-title"]');
    expect(title()).toBeNull();
    fixture.componentRef.setInput('titled', true);
    fixture.detectChanges();
    expect(title()).not.toBeNull();
    const button = (vote: LiveVote) => (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>(`[data-testid="live-vote-${vote}"]`)!;

    button('less').click();

    expect(cast).toEqual(['less']);
    expect([button('more').getAttribute('aria-pressed'), button('less').getAttribute('aria-pressed')]).toEqual(['true', 'false']);
  });
});
