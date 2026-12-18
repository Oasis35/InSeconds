import { NgComponentOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, viewChild } from '@angular/core';
import { AccountLinkComponent } from '../../../core/shell/account-link/account-link.component';
import { HomeAnnounceSlotComponent } from '../../../core/shell/home-announce-slot/home-announce-slot.component';
import { HomeModeEntriesComponent } from '../../../core/shell/home-mode-entries/home-mode-entries.component';
import { HowItWorksTileComponent } from '../../../core/shell/how-it-works-tile/how-it-works-tile.component';
import { InstagramLinkComponent } from '../../../core/shell/instagram-link/instagram-link.component';
import { InstallLineComponent } from '../../../core/shell/install-line/install-line.component';
import { SoundLinkComponent } from '../../../core/shell/sound-link/sound-link.component';
import { StoragePort } from '../../../core/storage/storage.port';
import { SoundService } from '../../../core/sound/sound.service';
import { BrandComponent } from '../../../ui/brand/brand.component';
import { DecorBackgroundComponent } from '../../../ui/decor-background/decor-background.component';
import { burstsAllowed, newYearNow } from '../../../ui/new-year/new-year';
import { HomeLegalLineComponent } from '../../../ui/legal-line/home-legal-line.component';
import { HOME_CHALLENGE } from '../../data-access/home-challenge';
import { burstDay, takeNewYearBurst } from '../../data-access/new-year-burst';

/**
 * L'accueil (`/`), neutre : l'en-tête, la carte du défi (`HOME_CHALLENGE`, fournie par le domaine du défi) et les cartes des autres domaines
 * (`<app-home-mode-entries>`), avec **une seule tuile du moment** (la prochaine action). Défi à jouer : la carte du défi en tête, puis les
 * autres cartes. Défi fait : les cartes de tête des autres modes passent devant, puis le résultat, puis le
 * reste. Cette page ne connaît ni le défi ni aucun mode : elle lit seulement l'avancement de la carte (`HomePhase`).
 */
@Component({
  selector: 'app-home-page',
  imports: [
    NgComponentOutlet, BrandComponent, DecorBackgroundComponent, InstagramLinkComponent, SoundLinkComponent, AccountLinkComponent,
    HomeAnnounceSlotComponent, HomeModeEntriesComponent, InstallLineComponent, HomeLegalLineComponent, HowItWorksTileComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="da-bg min-h-app flex flex-col relative" style="color:var(--text-body)">
      <app-decor-background [snow]="true" />

      <main class="relative flex-1 flex flex-col px-5 pt-2 pb-5 w-full max-w-lg mx-auto overflow-x-clip" data-testid="home">
        <header class="pb-6">
          <app-brand [lively]="true" [bursts]="newYearBurst">
            @if (phase() !== 'loading') {
              <div brandRight class="flex items-center gap-2">
                <app-account-link />
                @if (sounds.available) {
                  <app-sound-link />
                }
                <app-instagram-link />
              </div>
            }
          </app-brand>
        </header>

        @if (phase() === 'play' || phase() === 'done') {
          <app-home-announce-slot />
        }

        <!-- Défi fait : les cartes de tête des autres modes passent devant, c'est la prochaine action. -->
        @if (phase() === 'done') {
          <app-home-mode-entries #lead placement="lead" [class.-mt-3]="leading()" [class.mb-3]="leading()" />
        }
        <ng-container *ngComponentOutlet="challenge.card; inputs: { leading: leading() }" />
        @switch (phase()) {
          @case ('play') {
            @if (newcomer()) {
              <app-how-it-works-tile class="mt-3" />
            }
            <app-home-mode-entries />
          }
          @case ('done') {
            <app-home-mode-entries placement="rest" />
            <app-install-line class="mt-3" [gamesPlayed]="challenge.gamesPlayed()" />
          }
        }
      </main>
      @if (phase() !== 'loading') { <app-home-legal-line class="mt-auto" /> }
    </div>
  `,
})
export class HomePage {
  protected readonly challenge = inject(HOME_CHALLENGE);
  protected readonly sounds = inject(SoundService);
  /** Les gerbes du Nouvel An : une fois par jour, décidé à l'ouverture de l'accueil (jamais au prérendu). */
  protected readonly newYearBurst = this.newYearBurstDay(inject(StoragePort));
  protected readonly phase = this.challenge.phase;
  /** Aucune partie terminée (invité compris) : la tuile « Comment ça marche ? » est proposée ; `null` tant que l'état du joueur n'est pas lu. */
  protected readonly newcomer = computed(() => this.challenge.gamesPlayed() === 0);
  private readonly lead = viewChild<HomeModeEntriesComponent>('lead');
  /** Une carte de tête d'un autre mode est posée : le résultat du défi n'est plus la tuile du moment. */
  protected readonly leading = computed(() => this.lead()?.hasLeadingEntry() ?? false);

  /** Les gerbes ne partent que les 1er et 2 janvier (pas la veille, où les barres du logo clignotent), une fois par jour. */
  private newYearBurstDay(storage: StoragePort): boolean {
    const now = new Date();
    return newYearNow()?.phase === 'year' && burstsAllowed(now) && takeNewYearBurst(storage, burstDay(now));
  }
}
