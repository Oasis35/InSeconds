import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { LiveAboardComponent } from './live-aboard.component';

describe('LiveAboardComponent', () => {
  function render(open: boolean, aboard: string[]) {
    TestBed.configureTestingModule({ imports: [LiveAboardComponent], providers: [provideTranslateService()] });
    const fixture = TestBed.createComponent(LiveAboardComponent);
    fixture.componentRef.setInput('open', open);
    fixture.componentRef.setInput('aboard', aboard);
    fixture.detectChanges();
    return (id: string) => (fixture.nativeElement as HTMLElement).querySelector(`[data-testid="${id}"]`)?.textContent?.trim();
  }

  it('le nombre et les pseudos ; ouvert, rien ne le dit', () => {
    const text = render(true, ['Léa', 'Tom']);
    expect([text('live-aboard-count'), text('live-aboard-names'), text('live-closed')]).toEqual(['2', 'Léa, Tom', undefined]);
  });

  it('personne et fermé : zéro, aucun pseudo, « fermé »', () => {
    const text = render(false, []);
    expect([text('live-aboard-count'), text('live-aboard-names'), text('live-closed')]).toEqual(['0', undefined, 'admin.live.closed']);
  });
});
