import { ChangeDetectionStrategy, Component, DestroyRef, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { BrandComponent } from '../../../ui/brand/brand.component';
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

/** Le palier de l'exemple chiffré : trouvé à 1 s. */
export const EXAMPLE_SECONDS = 1;

/** Hauteur maximale d'une barre du barème, en pixels, pour le palier qui rapporte le plus. */
const BAR_MAX_HEIGHT = 62;

/** Les trois étapes d'une partie (`shell.howItWorks.steps.<clé>`). */
export const STEP_KEYS = ['listen', 'answer', 'score'] as const;

/** La clé de chaque question repliée (`shell.howItWorks.questions.<clé>`). */
export const QUESTION_KEYS = ['mistake', 'hints', 'replay', 'streak', 'account', 'friends'] as const;

/**
 * « Comment ça marche » (`/how-it-works`) : la page des règles pour un nouvel arrivant. Une phrase d'accueil, trois étapes avec le barème
 * (cyan : le temps d'écoute), puis des questions repliées (`<details>`) pour ceux qui veulent le détail. Lecture seule, sans aucune lecture de
 * l'API, prérendue et indexable.
 */
@Component({
  selector: 'app-how-it-works-page',
  imports: [RouterLink, TranslatePipe, SecondsPipe, BrandComponent, AccountLinkComponent, InstagramLinkComponent, DecorBackgroundComponent, HomeLegalLineComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './how-it-works.page.html',
})
export class HowItWorksPage {
  protected readonly steps = EXAMPLE_SCALE.map(step => ({
    ...step,
    barHeight: Math.round((step.points / EXAMPLE_SCALE[0].points) * BAR_MAX_HEIGHT),
    example: step.seconds === EXAMPLE_SECONDS,
  }));
  protected readonly examplePoints = EXAMPLE_SCALE.find(step => step.seconds === EXAMPLE_SECONDS)!.points;
  protected readonly exampleSeconds = EXAMPLE_SECONDS;
  protected readonly stepKeys = STEP_KEYS;
  protected readonly questions = QUESTION_KEYS;

  constructor() {
    // Page de lecture seule : une nouvelle version peut s'appliquer tout de suite.
    inject(VersionService).allowReload(() => 'now', inject(DestroyRef));
  }
}
