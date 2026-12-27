import { Injectable, inject } from '@angular/core';
import { Router } from '@angular/router';
import { ModalService } from '../../../ui/modal/modal.service';
import { ContributionWelcomeService } from '../../data-access/contribution-welcome.service';
import { WelcomeDialogComponent } from '../../ui/welcome-dialog/welcome-dialog.component';

/** Ouvre la popup de bienvenue, la compte comme vue dès son ouverture, puis mène à « Proposer » si le joueur touche son bouton. */
@Injectable({ providedIn: 'root' })
export class WelcomeFlow {
  private readonly modal = inject(ModalService);
  private readonly router = inject(Router);
  private readonly welcome = inject(ContributionWelcomeService);

  open(): void {
    this.welcome.markWelcomeSeen();
    this.modal.open<boolean>(WelcomeDialogComponent).closed.subscribe(go => {
      if (go) void this.router.navigateByUrl('/contribuer');
    });
  }
}
