import { ChangeDetectionStrategy, Component } from '@angular/core';
import { AccountLinkComponent } from '../../../core/shell/account-link/account-link.component';
import { InstagramLinkComponent } from '../../../core/shell/instagram-link/instagram-link.component';
import { BrandComponent } from '../../../ui/brand/brand.component';
import { ContribTabsComponent } from './contrib-tabs.component';

/** Le haut des écrans de l'espace contributeur : la marque, l'admin, Instagram (sans le bouton « Contribuer »), puis les onglets « Proposer » et « À voter ». */
@Component({
  selector: 'app-contrib-header',
  imports: [BrandComponent, AccountLinkComponent, InstagramLinkComponent, ContribTabsComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-brand [homeLink]="true">
      <div brandRight class="flex items-center gap-2">
        <app-account-link [contribute]="false" />
        <app-instagram-link />
      </div>
    </app-brand>
    <app-contrib-tabs />
  `,
  styles: `:host { display: contents; }`,
})
export class ContribHeaderComponent {}
