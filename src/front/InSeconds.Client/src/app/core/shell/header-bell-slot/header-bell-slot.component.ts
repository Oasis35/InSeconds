import { NgComponentOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, Type, effect, inject, signal } from '@angular/core';
import { ErrorReportingService } from '../../errors/error-reporting.service';
import { SessionStore } from '../../session/session.store';
import { HEADER_BELL } from './header-bell-slot';

/**
 * L'emplacement de la cloche (`HEADER_BELL`). Le composant n'est chargé que pour un testeur (`players.tester`, les défis de groupe sont en test) : les autres
 * joueurs ne téléchargent rien. Un composant qui ne se charge pas n'empêche rien, l'échec est remonté en avertissement.
 */
@Component({
  selector: 'app-header-bell-slot',
  imports: [NgComponentOutlet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (component(); as type) {
      <ng-container *ngComponentOutlet="type" />
    }
  `,
  styles: ':host { display: contents; }',
})
export class HeaderBellSlotComponent {
  protected readonly component = signal<Type<unknown> | null>(null);

  constructor() {
    const slot = inject(HEADER_BELL);
    const session = inject(SessionStore);
    const reporting = inject(ErrorReportingService);
    let requested = false;
    effect(() => {
      if (requested || !slot || !session.has('players.tester')) return;
      requested = true;
      slot.load().then(
        type => this.component.set(type),
        () => reporting.report({ source: 'js', level: 'warning', message: 'HeaderBell: chargement impossible' }),
      );
    });
  }
}
