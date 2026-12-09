import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { PlayHeaderComponent } from './play-header.component';

describe('PlayHeaderComponent', () => {
  it('dit la playlist et le morceau en cours, avec une barre à un segment par morceau', () => {
    TestBed.configureTestingModule({ providers: [provideTranslateService()] });
    const fixture = TestBed.createComponent(PlayHeaderComponent);
    fixture.componentRef.setInput('title', 'Road trip été 2019');
    fixture.componentRef.setInput('currentIndex', 1);
    fixture.componentRef.setInput('trackCount', 5);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;

    expect(el.querySelector('[data-testid="play-header-title"]')?.textContent).toBe('Road trip été 2019');
    expect(el.querySelector('[data-testid="play-header-count"]')?.textContent?.trim()).toBe('2 / 5');
    expect(el.querySelectorAll('[aria-hidden="true"] > div')).toHaveLength(5);
  });
});
