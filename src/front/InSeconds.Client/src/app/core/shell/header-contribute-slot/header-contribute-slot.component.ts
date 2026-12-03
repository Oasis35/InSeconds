import { NgComponentOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, Type, effect, inject, signal } from '@angular/core';
import { ErrorReportingService } from '../../errors/error-reporting.service';
import { SessionStore } from '../../session/session.store';
import { HEADER_CONTRIBUTE } from './header-contribute-slot';

/**
 * L'emplacement du bouton « Contribuer » (`HEADER_CONTRIBUTE`). Le composant n'est chargé que pour un compte qui a le droit `catalogue.contribute` :
 * les autres joueurs ne téléchargent rien. Un composant qui ne se charge pas n'empêche rien, l'échec est remonté en avertissement.
 */
@Component({
  selector: 'app-header-contribute-slot',
  imports: [NgComponentOutlet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (component(); as type) {
      <ng-container *ngComponentOutlet="type" />
    }
  `,
  styles: ':host { display: contents; }',
})
export class HeaderContributeSlotComponent {
  protected readonly component = signal<Type<unknown> | null>(null);

  constructor() {
    const slot = inject(HEADER_CONTRIBUTE);
    const session = inject(SessionStore);
    const reporting = inject(ErrorReportingService);
    let requested = false;
    // Le droit arrive avec l'identité : le composant se charge dès qu'on le sait, une seule fois.
    effect(() => {
      if (requested || !slot || !session.has('catalogue.contribute')) return;
      requested = true;
      slot.load().then(
        type => this.component.set(type),
        () => reporting.report({ source: 'js', level: 'warning', message: 'HeaderContribute: chargement impossible' }),
      );
    });
  }
}
