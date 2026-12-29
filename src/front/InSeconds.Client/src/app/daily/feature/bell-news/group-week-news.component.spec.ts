import { DialogRef } from '@angular/cdk/dialog';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { provideTranslateService } from '@ngx-translate/core';
import { GroupWeekNews } from '../../data-access/group-week-news';
import { GroupWeekNewsComponent } from './group-week-news.component';

describe('GroupWeekNewsComponent', () => {
  function create(groups: { group: string; winners: string[]; tied: boolean; rank: number }[], unread = true) {
    const news = { week: signal({ weekStart: '2027-01-11', groups }), unread: signal(unread), markRead: vi.fn(() => news.unread.set(false)) };
    const close = vi.fn();
    const navigate = vi.fn().mockResolvedValue(true);
    TestBed.configureTestingModule({
      
      providers: [
        provideTranslateService(),
        { provide: GroupWeekNews, useValue: news }, { provide: DialogRef, useValue: { close } }, { provide: Router, useValue: { navigate } },
      ],
    });
    const fixture = TestBed.createComponent(GroupWeekNewsComponent);
    fixture.detectChanges();
    const row = () => (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>('[data-testid="bell-group-week"]');
    return { row, news, close, navigate, fixture };
  }

  it('sans groupe classé, rien', () => {
    expect(create([]).row()).toBeNull();
  });

  it('la bulle ouverte, il est lu, et reste marqué neuf jusqu\'à sa fermeture', () => {
    const { row, news, fixture } = create([{ group: 'Les potes', winners: ['Léa'], tied: false, rank: 2 }]);
    fixture.detectChanges();

    expect(news.markRead).toHaveBeenCalledTimes(1);
    expect(row()!.textContent).toContain('daily.groupWeek.new');
  });

  it('déjà lu : ni marque ni nouvelle lecture', () => {
    const { row, news } = create([{ group: 'Les potes', winners: ['Léa'], tied: false, rank: 2 }], false);

    expect(news.markRead).not.toHaveBeenCalled();
    expect(row()!.textContent).not.toContain('daily.groupWeek.new');
  });

  it('toucher la ligne ferme la bulle et ouvre les groupes', () => {
    const { row, close, navigate } = create([{ group: 'Les potes', winners: ['Léa'], tied: false, rank: 2 }]);

    row()!.click();

    expect(close).toHaveBeenCalled();
    expect(navigate).toHaveBeenCalledWith(['/ranking']);
  });
});
