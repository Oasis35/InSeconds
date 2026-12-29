import { DialogRef } from '@angular/cdk/dialog';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { provideTranslateService } from '@ngx-translate/core';
import { GroupWeekNews } from '../../data-access/group-week-news';
import { GroupWeekNewsComponent } from './group-week-news.component';

describe('GroupWeekNewsComponent', () => {
  function create(groups: { group: string; winners: string[]; tied: boolean; rank: number }[]) {
    const news = { week: signal({ weekStart: '2027-01-11', groups }), unread: signal(true), markRead: vi.fn() };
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
    return { row, news, close, navigate };
  }

  it('sans groupe classé, rien', () => {
    expect(create([]).row()).toBeNull();
  });

  it('toucher la ligne la marque lue et ouvre les groupes', () => {
    const { row, news, close, navigate } = create([{ group: 'Les potes', winners: ['Léa'], tied: false, rank: 2 }]);

    row()!.click();

    expect(news.markRead).toHaveBeenCalled();
    expect(close).toHaveBeenCalled();
    expect(navigate).toHaveBeenCalledWith(['/ranking']);
  });
});
