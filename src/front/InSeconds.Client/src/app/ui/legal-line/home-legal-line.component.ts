import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { ModalService } from '../modal/modal.service';
import { AboutSheetComponent } from './about-sheet.component';

/**
 * Le pied des pages du jeu, sur une ligne : « Règles » et « À propos » (le contact et les pages légales, dans un panneau bas) à gauche, les réseaux à droite.
 * La page donne la largeur et les marges (celles de son contenu).
 * Les logos sont les fichiers officiels des pages de marque, en blanc, jamais redessinés ni teintés (LinkedIn n'autorise que le bleu, le noir et le blanc).
 */
@Component({
  selector: 'app-home-legal-line',
  imports: [RouterLink, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    <div class="flex items-center justify-between pt-3 pb-1 text-[13px] text-(--text-muted)" data-testid="home-legal-line">
      <nav class="flex gap-4" [attr.aria-label]="'ui.legalLine.label' | translate">
        <a routerLink="/how-it-works" class="inline-flex min-h-11 items-center whitespace-nowrap hover:underline">{{ 'ui.legalLine.rules' | translate }}</a>
        <button type="button" class="inline-flex min-h-11 cursor-pointer items-center whitespace-nowrap touch-manipulation hover:underline" aria-haspopup="dialog" data-testid="about-open" (click)="openAbout()">{{ 'ui.legalLine.about' | translate }}</button>
      </nav>
      <div class="-mr-3 flex">
        @for (network of networks; track network.id) {
          <a [href]="network.href" target="_blank" rel="noopener noreferrer" [attr.data-testid]="'network-' + network.id"
             class="flex size-11 items-center justify-center touch-manipulation hover:opacity-70" [attr.aria-label]="'ui.legalLine.' + network.id | translate">
            <img [src]="network.logo" alt="" width="20" height="20" class="size-5 object-contain" />
          </a>
        }
      </div>
    </div>
  `,
})
export class HomeLegalLineComponent {
  private readonly modal = inject(ModalService);

  protected readonly networks = [
    { id: 'instagram', href: 'https://www.instagram.com/inseconds.cc/', logo: '/logos/instagram.svg' },
    { id: 'github', href: 'https://github.com/Oasis35/InSeconds', logo: '/logos/github.svg' },
    { id: 'linkedin', href: 'https://www.linkedin.com/in/crageau', logo: '/logos/linkedin.png' },
  ] as const;

  protected openAbout(): void {
    this.modal.openSheet(AboutSheetComponent);
  }
}
