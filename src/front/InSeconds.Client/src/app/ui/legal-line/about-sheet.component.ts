import { DialogRef } from '@angular/cdk/dialog';
import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { ModalFrameComponent } from '../modal/modal-frame.component';

const ROW = 'flex min-h-13 items-center justify-between gap-3 text-(--text-hi) touch-manipulation';

/** Le panneau « À propos » du pied de page : le contact et les deux pages légales. Il se ferme au toucher d'un lien vers une page. */
@Component({
  selector: 'app-about-sheet',
  imports: [RouterLink, TranslatePipe, ModalFrameComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-modal-frame [title]="'ui.legalLine.about' | translate">
      <nav class="flex flex-col divide-y divide-(--border-medium)" data-testid="about-sheet" [attr.aria-label]="'ui.legalLine.about' | translate">
        <a href="mailto:contact@inseconds.cc" [class]="row">{{ 'ui.legalLine.contact' | translate }}<span class="text-sm text-(--text-muted)">contact&#64;inseconds.cc</span></a>
        <a routerLink="/legal" [class]="row" (click)="close()">{{ 'ui.legalLine.legal' | translate }}<span class="text-(--text-muted)" aria-hidden="true">›</span></a>
        <a routerLink="/privacy" [class]="row" (click)="close()">{{ 'ui.legalLine.privacy' | translate }}<span class="text-(--text-muted)" aria-hidden="true">›</span></a>
      </nav>
    </app-modal-frame>
  `,
})
export class AboutSheetComponent {
  private readonly ref = inject(DialogRef);
  protected readonly row = ROW;

  protected close(): void {
    this.ref.close();
  }
}
