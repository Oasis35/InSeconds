import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, Injector, computed, effect, inject, untracked } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { firstValueFrom, map } from 'rxjs';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { LanguageService } from '../../../core/i18n/language.service';
import { SessionStore } from '../../../core/session/session.store';
import { ShellChromeStore } from '../../../core/shell/shell-chrome.store';
import { SoundService } from '../../../core/sound/sound.service';
import { animateTrackChange } from '../../../gameplay/ui/round-next/track-change';
import { TrackRoundStore } from '../../../gameplay/data-access/track-round.store';
import { RoundSubmission } from '../../../gameplay/domain/track-round';
import { formatSeconds } from '../../../ui/format/format-seconds';
import { TrackRoundComponent } from '../../../gameplay/feature/track-round/track-round.component';
import { HintBarComponent } from '../../../gameplay/ui/hint-bar/hint-bar.component';
import { RoundScoreComponent } from '../../../gameplay/ui/round-score/round-score.component';
import { RoundNextComponent } from '../../../gameplay/ui/round-next/round-next.component';
import { BrandComponent } from '../../../ui/brand/brand.component';
import { ButtonComponent } from '../../../ui/button/button.component';
import { PointsPipe } from '../../../ui/format/points.pipe';
import { ModalService } from '../../../ui/modal/modal.service';
import { DecorBackgroundComponent } from '../../../ui/decor-background/decor-background.component';
import { AutoStartPlay } from '../../data-access/auto-start.resolver';
import { ChallengeShare } from '../../data-access/challenge-share';
import { PlaylistPlayStore } from '../../data-access/playlist-play.store';
import { GroupSheetComponent } from '../../ui/group-sheet/group-sheet.component';
import { CreatorGroup } from '../../domain/play';
import { PlayEndComponent } from '../../ui/play-end/play-end.component';
import { rowsOfAnswers } from '../../ui/play-end/play-rows';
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
    TranslatePipe, RouterLink, DecorBackgroundComponent, BrandComponent, ButtonComponent, TrackRoundComponent, HintBarComponent, RoundScoreComponent, RoundNextComponent,
    PlayHeaderComponent, PlayEndComponent, PlaylistCoverComponent, PointsPipe,
  ],
  providers: [PlaylistPlayStore, TrackRoundStore, ChallengeShare],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './play.page.html',
})
export class PlayPage {
  /** Le code du lien (`/p/:code`), lu sur la route : un autre lien dans la même page recharge le défi. */
  protected readonly code = toSignal(inject(ActivatedRoute).paramMap.pipe(map(params => params.get('code') ?? '')), { initialValue: '' });

  protected readonly store = inject(PlaylistPlayStore);
  /** Une pastille « ? » par morceau du défi, à l'arrivée. */
  protected readonly pips = computed(() => Array.from({ length: Math.max(0, this.store.trackCount()) }));
  protected readonly session = inject(SessionStore);
  protected readonly language = inject(LanguageService);
  protected readonly share = inject(ChallengeShare);
  protected readonly sounds = inject(SoundService);
  private readonly round = inject(TrackRoundStore);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly router = inject(Router);
  private readonly modal = inject(ModalService);
  private readonly translate = inject(TranslateService);
  private readonly chrome = inject(ShellChromeStore);
  /** Arrivée par le ▶ de « Tes playlists » : le jeu part tout de suite sur le premier morceau, sans l'écran d'arrivée. */
  private autoStart = inject(Router).getCurrentNavigation()?.extras.state?.['autoStart'] === true;
  /** Le défi et la partie déjà lus par la route (`autoStartResolver`) : la manche part sans écran d'arrivée ni de chargement. */
  private readonly preloaded: AutoStartPlay | null = inject(ActivatedRoute).snapshot?.data?.['autoStart'] ?? null;

  /** Le message sous « Jouer » quand la partie n'a pas pu se créer. */
  protected readonly startFailureKey = computed(() => {
    switch (this.store.startFailure()) {
      case 'deezer_unavailable': return 'errors.playlists.deezer_unavailable';
      case 'too_many_requests': return 'errors.common.too_many_requests';
      case 'error': return 'playlists.play.startFailed';
      default: return null;
    }
  });

  /** Les lignes du détail de la fin de partie. */
  protected readonly endRows = computed(() => rowsOfAnswers(this.store.answers()));

  constructor() {
    if (this.preloaded) {
      this.autoStart = false;
      this.store.resume(this.preloaded.challenge, this.preloaded.play);
    }
    effect(() => {
      const code = this.code();
      // Le défi tiré par « Tirer 5 autres » est déjà lu : l'adresse change, la page ne recharge rien.
      if (code && code !== untracked(() => this.store.challenge()?.code)) untracked(() => void this.store.load(code));
    });
    // « Tirer 5 autres » : l'adresse devient celle du nouveau défi (sans empiler l'ancienne dans l'historique).
    effect(() => {
      const drawn = this.store.drawnCode();
      if (drawn && drawn !== untracked(this.code)) untracked(() => void this.router.navigate(['/p', drawn], { replaceUrl: true }));
    });
    effect(() => {
      if (this.autoStart && this.store.phase() === 'arrival') {
        this.autoStart = false;
        untracked(() => void this.store.begin());
      }
    });
    // Fin de partie du créateur : ses groupes se lisent une fois, pour « Défier un groupe ».
    effect(() => {
      if (this.store.phase() === 'ended' && this.store.canRedraw()) untracked(() => void this.store.loadGroups());
    });
    // La barre du bas disparaît pendant la manche.
    effect(() => this.chrome.setImmersive(this.store.isPlaying()));
    inject(DestroyRef).onDestroy(() => {
      this.chrome.setImmersive(false);
      this.store.dispose();
    });
  }

  protected play(): void {
    void this.store.begin();
  }

  /** « Abandonner » : une confirmation d'abord (un toucher par erreur à côté de « Passer »), puis la partie est close et la fin montre les morceaux répondus. */
  protected async confirmAbandon(): Promise<void> {
    const confirmed = await this.modal.confirm({
      title: this.translate.instant('playlists.play.abandonSheet.title'),
      body: this.translate.instant('playlists.play.abandonSheet.body'),
      confirmLabel: this.translate.instant('playlists.play.abandonSheet.confirm'),
      cancelLabel: this.translate.instant('playlists.play.abandonSheet.cancel'),
      tone: 'danger',
    });
    if (confirmed) await this.store.abandon();
  }

  protected onAnswered(submission: RoundSubmission): void {
    void this.store.submit(submission);
  }

  protected nextTrack(): void {
    this.store.nextTrack();
    // Après le lancement du son. Encore « révélé » : le morceau suivant se fait attendre, sa réponse reste à l'écran et rien ne bouge.
    if (this.store.isPlaying() && this.round.phase() !== 'revealed') animateTrackChange(this.host.nativeElement);
  }

  protected sendResult(): void {
    const challenge = this.store.challenge();
    if (challenge) void this.share.sendResult(challenge, this.store.shareTracks(), this.store.totalScore(), formatSeconds);
  }

  private readonly injector = inject(Injector);

  /** Plusieurs groupes : la feuille « Défier quel groupe ? », puis le défi part sur le groupe choisi. */
  protected async pickGroup(): Promise<void> {
    const ref = this.modal.openSheet<number, readonly CreatorGroup[], GroupSheetComponent>(GroupSheetComponent, { data: this.store.groups(), injector: this.injector });
    const groupId = await firstValueFrom(ref.closed);
    if (typeof groupId === 'number') await this.store.challengeGroup(groupId);
  }

  protected redraw(): void {
    this.share.reset();
    void this.store.redraw();
  }
}
