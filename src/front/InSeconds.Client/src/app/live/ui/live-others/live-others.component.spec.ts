import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { LIVE_OTHERS } from '../../data-access/testing/fake-live-api';
import { LiveOthersComponent } from './live-others.component';

describe('LiveOthersComponent', () => {
  it('une ligne par joueur : son pseudo et où il en est', () => {
    TestBed.configureTestingModule({ providers: [provideTranslateService()] });
    const fixture = TestBed.createComponent(LiveOthersComponent);
    fixture.componentRef.setInput('you', { pseudo: '', done: true, artistCorrect: false, titleCorrect: false, listenedSeconds: 0, reaction: 'love' });
    fixture.componentRef.setInput('others', LIVE_OTHERS);
    fixture.detectChanges();
    const lines = [...(fixture.nativeElement as HTMLElement).querySelectorAll<HTMLElement>('[data-testid="live-other"]')];

    expect(lines.map(l => [l.querySelector('b')?.textContent, l.dataset['outcome']])).toEqual([['Léa', 'searching'], ['Tom', 'found']]);
    expect(lines[1].textContent).toContain('live.others.found');

    // Lui d'abord ; sa réaction se lit déjà sur le bouton allumé.
    const you = (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>('li:first-child')!;
    expect([you.dataset['testid'], you.dataset['outcome'], you.querySelector('b')?.textContent]).toEqual(['live-you', 'missed', 'live.you']);
    expect(you.textContent).not.toContain('live.reactions');
  });
});
