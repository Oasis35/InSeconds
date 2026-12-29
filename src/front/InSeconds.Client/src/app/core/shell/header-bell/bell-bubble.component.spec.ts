import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { InstallPromptService } from '../../pwa/install-prompt.service';
import { BellBubbleComponent } from './bell-bubble.component';

// Le contenu et les gestes sont couverts, bulle ouverte, par `header-bell.component.spec.ts`.
describe('BellBubbleComponent', () => {
  it('sans rien à régler ni à installer, pas de pied ; le bouton des lecteurs d\'écran ferme', () => {
    const close = vi.fn();
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(), { provide: DialogRef, useValue: { close } }, { provide: InstallPromptService, useValue: { mode: signal(null) } },
        { provide: DIALOG_DATA, useValue: { list: signal(null), settings: signal(null) } },
      ],
    });
    const fixture = TestBed.createComponent(BellBubbleComponent);
    fixture.detectChanges();
    const buttons = (fixture.nativeElement as HTMLElement).querySelectorAll('button');

    expect(buttons).toHaveLength(1);
    buttons[0].click();
    expect(close).toHaveBeenCalledTimes(1);
  });
});
