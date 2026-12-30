import { ChangeDetectionStrategy, Component, Injector, OnInit, computed, inject, input, signal } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { firstValueFrom } from 'rxjs';
import { LanguageService } from '../../../core/i18n/language.service';
import { ButtonComponent } from '../../../ui/button/button.component';
import { ModalService } from '../../../ui/modal/modal.service';
import { PlaylistsApi } from '../../data-access/playlists.api';
import { PlaylistKind } from '../../domain/my-playlists';
import { UNAVAILABLE_FIRST, UNAVAILABLE_MORE, UnavailableTrack, tracksToShow } from '../../domain/unavailable';
import { TrackSearchData, TrackSearchSheetComponent } from '../track-search-sheet/track-search-sheet.component';

/**
 * Les titres d'une playlist qui ne sortiront pas dans le jeu, sous le « i » de « Tes playlists » : la phrase, la raison et la liste par paquets, seulement quand il y a de quoi
 * le dire (`tracksToShow`). Un morceau perdu à la conversion d'une playlist Spotify ou Apple Music a « Chercher » : retrouvé, il quitte la liste et rejoint les prochains tirages. Une
 * playlist au maximum de ce que son service laisse lire le dit. Rien pendant la lecture ni si elle échoue : le panneau garde le reste.
 */
@Component({
  selector: 'app-unavailable-tracks',
  imports: [TranslatePipe, ButtonComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    @if (capped()) {
      <p class="mt-3 text-[13px] text-(--text-muted)" data-testid="info-capped">{{ cappedKey() | translate }}</p>
    }
    @if (shown().length > 0) {
      <p class="mt-3" data-testid="unavailable-count">{{ countKey() | translate: { count: format(shown().length) } }}</p>
      <p class="mt-3 mb-2 text-[13px] leading-snug text-(--text-muted)">
        @if (!onlyLost()) { {{ 'playlists.unavailable.why' | translate }} }
        @if (findable()) { <span data-testid="unavailable-find">{{ 'playlists.unavailable.find' | translate }}</span> }
      </p>
      <ul style="border-bottom:1px solid var(--border-medium)">
        @for (track of visible(); track track) {
          <li class="flex items-center gap-3 py-2" style="border-top:1px solid var(--border-medium)" data-testid="unavailable-row">
            <span class="min-w-0 flex-1 text-left leading-snug">
              <span class="block truncate text-[15px] text-(--text-hi)">{{ track.title }}</span>
              <span class="block truncate text-[13px] text-(--text-muted)">{{ track.artist }}</span>
            </span>
            @if (track.canFind) {
              <button appButton type="button" variant="neutral" data-testid="lost-find" (click)="find(track)">{{ 'playlists.lost.search' | translate }}</button>
            }
          </li>
        }
      </ul>
      @if (hidden() > 0) {
        <button appButton type="button" variant="ghost" [block]="true" data-testid="unavailable-more" (click)="more()">{{ (hidden() === 1 ? 'playlists.unavailable.moreOne' : 'playlists.unavailable.more') | translate: { count: format(hidden()) } }}</button>
      }
    }
  `,
})
export class UnavailableTracksComponent implements OnInit {
  /** Le code du défi le plus récent de la playlist. */
  readonly code = input.required<string>();
  /** D'où elle vient : la limite de lecture dépend du service. */
  readonly kind = input.required<PlaylistKind>();

  private readonly api = inject(PlaylistsApi);
  private readonly modal = inject(ModalService);
  private readonly language = inject(LanguageService);
  private readonly injector = inject(Injector);

  protected readonly capped = signal(false);
  protected readonly cappedKey = computed(() => (this.kind() === 'apple_music' ? 'playlists.info.cappedAppleMusic' : 'playlists.info.capped'));
  /** Les titres montrés, choisis à la lecture : en retrouver un ne fait pas disparaître les autres d'un coup. */
  protected readonly shown = signal<readonly UnavailableTrack[]>([]);
  protected readonly findable = computed(() => this.shown().some(t => t.canFind));
  /** Seulement des perdus d'une conversion : on dit « introuvables », jamais un total des indisponibles (sous 10 %, les autres ne sont pas listés). */
  protected readonly onlyLost = computed(() => this.shown().every(t => t.canFind));
  protected readonly countKey = computed(() => {
    const one = this.shown().length === 1;
    if (this.onlyLost()) return one ? 'playlists.unavailable.lostOne' : 'playlists.unavailable.lostMany';
    return one ? 'playlists.unavailable.one' : 'playlists.unavailable.many';
  });
  private readonly limit = signal(UNAVAILABLE_FIRST);
  protected readonly visible = computed(() => this.shown().slice(0, this.limit()));
  protected readonly hidden = computed(() => this.shown().length - this.visible().length);

  protected format(count: number): string {
    return new Intl.NumberFormat(this.language.current() === 'en' ? 'en-GB' : 'fr-FR').format(count);
  }

  ngOnInit(): void {
    void this.load();
  }

  protected more(): void {
    this.limit.update(n => n + UNAVAILABLE_MORE);
  }

  /** « Chercher » : la recherche s'ouvre par-dessus ; un morceau ajouté sort de la liste. */
  protected async find(track: UnavailableTrack): Promise<void> {
    const ref = this.modal.openSheet<boolean, TrackSearchData, TrackSearchSheetComponent>(TrackSearchSheetComponent, {
      data: { code: this.code(), lost: { artist: track.artist, title: track.title } },
      injector: this.injector,
    });
    if ((await firstValueFrom(ref.closed)) === true) this.shown.update(list => list.filter(t => t !== track));
  }

  private async load(): Promise<void> {
    const unavailable = await this.api.unavailable(this.code());
    if (unavailable === null) return;
    this.capped.set(unavailable.sourceCapped);
    this.shown.set(tracksToShow(unavailable));
  }
}
