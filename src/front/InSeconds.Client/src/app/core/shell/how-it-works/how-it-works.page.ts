import { ChangeDetectionStrategy, Component, DestroyRef, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { BrandComponent } from '../../../ui/brand/brand.component';
import { ButtonComponent } from '../../../ui/button/button.component';
import { DecorBackgroundComponent } from '../../../ui/decor-background/decor-background.component';
import { SecondsPipe } from '../../../ui/format/seconds.pipe';
import { HomeLegalLineComponent } from '../../../ui/legal-line/home-legal-line.component';
import { VersionService } from '../../version/version.service';
import { AccountLinkComponent } from '../account-link/account-link.component';
import { InstagramLinkComponent } from '../instagram-link/instagram-link.component';

/** Un palier d'écoute du barème montré en exemple : la durée en secondes et les points qu'il rapporte. */
export interface ScaleStep {
  readonly seconds: number;
  readonly points: number;
}

/**
 * Le barème par défaut du défi (`Daily:DurationScores`), recopié ici pour l'exemple de la page : cette page de `core` ne connaît aucun mode. Si le
 * barème des réglages change, cet exemple se met à jour à la main (`docs/regles-du-jeu.md` garde le barème de référence). Même chose pour les trois
 * chiffres écrits dans les textes : 5 extraits (`Daily:TracksPerChallenge`), 0,5 s (premier palier) et 2 indices (`Daily:HintsPerChallenge`).
 */
export const EXAMPLE_SCALE: readonly ScaleStep[] = [
  { seconds: 0.5, points: 1000 },
  { seconds: 1, points: 850 },
  { seconds: 1.5, points: 700 },
  { seconds: 2, points: 550 },
  { seconds: 3, points: 400 },
  { seconds: 5, points: 250 },
  { seconds: 10, points: 100 },
];

/** Le palier de l'exemple chiffré : trouvé à 1 s, un seul des deux vaut la moitié des points. */
export const EXAMPLE_SECONDS = 1;

/** Hauteur maximale d'une barre du barème, en pixels, pour le palier qui rapporte le plus. */
const BAR_MAX_HEIGHT = 62;

/** La clé de chaque ligne de la liste « à savoir » (`shell.howItWorks.facts.<clé>`). */
export const FACT_KEYS = ['daily', 'mistake', 'streak', 'friends', 'guest'] as const;

/**
 * « Comment ça marche » (`/how-it-works`) : la page des règles pour un nouvel arrivant. Un exemple chiffré avec le barème (cyan : le temps d'écoute),
 * puis cinq lignes sur ce que le jeu n'explique pas lui-même (une partie par jour, se tromper, la série, les amis, jouer sans compte). Lecture seule,
 * sans aucune lecture de l'API.
 */
@Component({
  selector: 'app-how-it-works-page',
  imports: [RouterLink, TranslatePipe, SecondsPipe, BrandComponent, AccountLinkComponent, InstagramLinkComponent, ButtonComponent, DecorBackgroundComponent, HomeLegalLineComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './how-it-works.page.html',
})
export class HowItWorksPage {
  protected readonly steps = EXAMPLE_SCALE.map(step => ({
    ...step,
    barHeight: Math.round((step.points / EXAMPLE_SCALE[0].points) * BAR_MAX_HEIGHT),
    example: step.seconds === EXAMPLE_SECONDS,
  }));
  protected readonly exampleFull = EXAMPLE_SCALE.find(step => step.seconds === EXAMPLE_SECONDS)!.points;
  protected readonly exampleHalf = this.exampleFull / 2;
  protected readonly exampleSeconds = EXAMPLE_SECONDS;
  protected readonly facts = FACT_KEYS;

  constructor() {
    // Page de lecture seule : une nouvelle version peut s'appliquer tout de suite.
    inject(VersionService).allowReload(() => 'now', inject(DestroyRef));
  }
}
