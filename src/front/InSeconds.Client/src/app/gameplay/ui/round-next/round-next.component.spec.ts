import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { RoundNextComponent } from './round-next.component';

@Component({
  imports: [RoundNextComponent],
  template: `<app-round-next [last]="last()" (next)="clicks = clicks + 1" />`,
})
class HostComponent {
  readonly last = signal(false);
  clicks = 0;
}

describe('RoundNextComponent', () => {
  function setup() {
    TestBed.configureTestingModule({ imports: [HostComponent], providers: [provideTranslateService()] });
    const fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
    return fixture;
  }

  it('propose le morceau suivant, puis le résultat au dernier morceau', async () => {
    const fixture = setup();
    const button = fixture.nativeElement.querySelector('button') as HTMLButtonElement;
    expect(button.textContent?.trim()).toBe('gameplay.round.nextTrack');
    fixture.componentInstance.last.set(true);
    fixture.detectChanges();
    expect(button.textContent?.trim()).toBe('gameplay.round.seeResult');
  });

  it('émet au clic', () => {
    const fixture = setup();
    (fixture.nativeElement.querySelector('button') as HTMLButtonElement).click();
    expect(fixture.componentInstance.clicks).toBe(1);
  });
});
