import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, input, OnInit } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { ShellChromeStore } from '../../../core/shell/shell-chrome.store';
import { SoundService } from '../../../core/sound/sound.service';
import { LanguageService } from '../../../core/i18n/language.service';
import { TrackRoundStore } from '../../../gameplay/data-access/track-round.store';
import { RoundSubmission } from '../../../gameplay/domain/track-round';
import { TrackRoundComponent } from '../../../gameplay/feature/track-round/track-round.component';
import { DeezerBadgeComponent } from '../../../gameplay/ui/deezer-badge/deezer-badge.component';
import { HintBarComponent } from '../../../gameplay/ui/hint-bar/hint-bar.component';
import { ScoreBreakdownComponent } from '../../../gameplay/ui/score-breakdown/score-breakdown.component';
import { ScoreCountComponent } from '../../../gameplay/ui/score-count/score-count.component';
import { BrandComponent } from '../../../ui/brand/brand.component';
import { ButtonComponent } from '../../../ui/button/button.component';
import { DecorBackgroundComponent } from '../../../ui/decor-background/decor-background.component';
import { PlaylistPlayStore } from '../../data-access/playlist-play.store';
import { PlayHeaderComponent } from '../../ui/play-header/play-header.component';
import { PlaylistCoverComponent } from '../../ui/playlist-cover/playlist-cover.component';

/**
 * Le jeu par le lien (`/p/<code>`) : l'arrivée (le défi lu, « Jouer »), la manche (celle du défi du jour, sous l'en-tête « Blind test maison »), puis une
 * fin minimale. Rien n'est écrit tant que le joueur n'a pas cliqué sur « Jouer » : la page ne fait que lire le défi. Les erreurs se disent dans la page
 * (lien introuvable, Deezer indisponible, trop de demandes), jamais par une redirection.
 */
@Component({
  selector: 'app-play-page',
  imports: [
    TranslatePipe, RouterLink, DecorBackgroundComponent, BrandComponent, ButtonComponent, TrackRoundComponent, HintBarComponent, ScoreBreakdownComponent,
    ScoreCountComponent, DeezerBadgeComponent, PlayHeaderComponent, PlaylistCoverComponent,
  ],
  providers: [PlaylistPlayStore, TrackRoundStore],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './play.page.html',
})
export class PlayPage implements OnInit {
  /** Le code du lien (`/p/:code`), lié par le routeur. */
  readonly code = input.required<string>();

  protected readonly store = inject(PlaylistPlayStore);
  protected readonly language = inject(LanguageService);
  protected readonly sounds = inject(SoundService);
  private readonly chrome = inject(ShellChromeStore);

  /** Le message sous « Jouer » quand la partie n'a pas pu se créer. */
  protected readonly startFailureKey = computed(() => {
    switch (this.store.startFailure()) {
      case 'deezer_unavailable': return 'errors.playlists.deezer_unavailable';
      case 'too_many_requests': return 'errors.common.too_many_requests';
      case 'error': return 'playlists.play.startFailed';
      default: return null;
    }
  });

  constructor() {
    // La barre du bas disparaît pendant la manche.
    effect(() => this.chrome.setImmersive(this.store.isPlaying()));
    inject(DestroyRef).onDestroy(() => {
      this.chrome.setImmersive(false);
      this.store.dispose();
    });
  }

  ngOnInit(): void {
    void this.store.load(this.code());
  }

  protected play(): void {
    void this.store.begin();
  }

  protected onAnswered(submission: RoundSubmission): void {
    void this.store.submit(submission);
  }

  protected nextTrack(): void {
    this.store.nextTrack();
  }
}
