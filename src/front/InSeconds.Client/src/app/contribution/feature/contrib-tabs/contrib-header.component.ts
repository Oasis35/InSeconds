import { ChangeDetectionStrategy, Component } from '@angular/core';
import { AccountLinkComponent } from '../../../core/shell/account-link/account-link.component';
import { BrandComponent } from '../../../ui/brand/brand.component';
import { ContribTabsComponent } from './contrib-tabs.component';

/** Le haut des écrans de l'espace contributeur : la marque, l'accès admin, puis les onglets « Proposer » et « À voter ». */
@Component({
  selector: 'app-contrib-header',
  imports: [BrandComponent, AccountLinkComponent, ContribTabsComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-brand [homeLink]="true">
      <app-account-link brandRight class="-mr-2.5" />
    </app-brand>
    <app-contrib-tabs />
  `,
  styles: `:host { display: contents; }`,
})
export class ContribHeaderComponent {}
