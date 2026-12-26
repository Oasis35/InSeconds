import { TestBed } from '@angular/core/testing';
import { TranslateService, provideTranslateService } from '@ngx-translate/core';
import { ShareService } from '../../core/share/share.service';
import { ChallengeShare } from './challenge-share';

describe('ChallengeShare', () => {
  let shared: string[];
  let share: ChallengeShare;

  beforeEach(() => {
    shared = [];
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(), ChallengeShare,
        { provide: ShareService, useValue: { share: (text: string) => { shared.push(text); return Promise.resolve('shared'); } } },
      ],
    });
    TestBed.inject(TranslateService).setTranslation('fr', { playlists: { share: { result: '{{ score }} pts sur « {{ title }} »', text: 'Défi « {{ title }} »' } } });
    TestBed.inject(TranslateService).use('fr');
    share = TestBed.inject(ChallengeShare);
  });

  it('le résultat : le score et la playlist, une ligne par morceau, puis le lien du défi', async () => {
    await share.sendResult({ title: 'Road trip', code: 'ABCD2345' }, [
      { artistCorrect: true, titleCorrect: true, listenedSeconds: 0.5 },
      { artistCorrect: true, titleCorrect: false, listenedSeconds: 3 },
    ], 1300, (seconds, lang) => `${seconds}s(${lang})`);

    const lines = shared[0].split('\n');
    expect(lines[0]).toMatch(/^1\D?300 pts sur « Road trip »$/);
    expect(lines.slice(1, 3)).toEqual(['✅✅ 0.5s(fr)', '✅❌ 3s(fr)']);
    expect(lines[3]).toMatch(/\/p\/ABCD2345\?utm_source=share$/);
  });

  it('l\'envoi du lien seul reste une phrase et le lien', async () => {
    await share.send({ title: 'Road trip', code: 'ABCD2345' });

    expect(shared[0].split('\n')).toHaveLength(2);
  });
});
