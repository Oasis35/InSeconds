import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { AdminPlaylist } from '../../../domain/admin-playlist';

/**
 * Une playlist déposée dans la liste de l'écran Playlists de l'admin : le titre, l'origine, le déposant, les compteurs (jouables, muets sans solution, remplacés),
 * le nombre de parties et la dernière vérification. La choisir ouvre sa fiche (rendue par la page). Une seule mise en page qui s'adapte à la largeur de la liste (et non de l'écran, la fiche ouverte la rétrécit) : empilée
 * à l'étroit, en colonnes alignées sur celles de l'en-tête de la page au large. Un muet sans solution ou une playlist disparue se lit en rouge (en gris tant qu'une version
 * jouable est cherchée), une vérification ancienne en jaune. Un titre masqué aux joueurs est barré. Jamais le code du lien.
 */
@Component({
  selector: 'li[appPlaylistRow]',
  imports: [DatePipe, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    'data-testid': 'admin-playlist',
    class: 'block px-4 py-1 cursor-pointer transition-colors hover:bg-(--bg-inactive) @4xl:grid @4xl:grid-cols-[minmax(0,2fr)_5.5rem_minmax(0,1fr)_minmax(0,11rem)_4rem_9rem] @4xl:items-center @4xl:gap-3',
    style: 'border-top:1px solid var(--border-subtle)',
    '[style.background]': "open() ? 'var(--bg-inactive)' : null",
    '(click)': 'opened.emit()',
  },
  template: `
    <div class="min-w-0">
      <button type="button" data-testid="open-playlist" (click)="opened.emit(); $event.stopPropagation()" [attr.aria-pressed]="open()"
        class="max-w-full min-h-11 inline-flex items-center text-left cursor-pointer hover:underline text-(--text-hi)">
        <span class="font-medium truncate" [class.line-through]="playlist().titleMasked" data-testid="admin-playlist-title" [title]="playlist().title">{{ playlist().title }}</span>
        @if (playlist().titleMasked) { <span class="sr-only">{{ 'admin.playlists.detail.maskedTitle' | translate }}</span> }
      </button>
      <div class="flex flex-wrap items-center gap-1.5 text-xs pb-2 @4xl:hidden text-(--text-muted)">
        <span class="inline-flex items-center h-5 px-2 rounded-full" style="border:1px solid var(--border-neutral)">{{ kindKey() | translate }}</span>
        <span class="min-w-0 truncate">{{ playlist().creatorPseudo ?? '-' }}</span>
        @if (playlist().gone) { <span class="font-semibold text-(--color-fail)" data-testid="admin-playlist-gone">{{ 'admin.playlists.gone' | translate }}</span> }
      </div>
      <p class="text-xs pb-1 @4xl:hidden text-(--text-muted)">
        @if (playlist().playable !== null) { {{ 'admin.playlists.playableCount' | translate: { count: playlist().playable } }} }
        @if (searchingSilent()) { · <span data-testid="admin-playlist-searching">{{ 'admin.playlists.silentSearching' | translate: { count: playlist().silent } }}</span> }
        @else if ((playlist().silent ?? 0) > 0) { · <b style="color:var(--color-fail)">{{ 'admin.playlists.silentCount' | translate: { count: playlist().silent } }}</b> }
        @if (playlist().replaced > 0) { · {{ 'admin.playlists.replacedCount' | translate: { count: playlist().replaced } }} }
        · {{ 'admin.playlists.gamesCount' | translate: { count: playlist().sessions } }}
      </p>
      <p class="text-xs pb-2 @4xl:hidden" [style.color]="playlist().stale ? 'var(--color-warn)' : 'var(--text-faint)'" data-testid="admin-playlist-checked-small">
        {{ checkedKey() | translate: { date: (playlist().checkedAt | date: 'dd/MM HH:mm') } }}
      </p>
    </div>
    <span class="hidden @4xl:block text-(--text-muted)">{{ kindKey() | translate }}</span>
    <span class="hidden @4xl:block truncate text-(--text-muted)" data-testid="admin-playlist-owner">{{ playlist().creatorPseudo ?? '-' }}</span>
    <span class="hidden @4xl:block tabular-nums text-(--text-hi)" data-testid="admin-playlist-counts">
      {{ playlist().playable ?? '-' }}
      @if (searchingSilent()) { <span style="color:var(--text-muted)" [title]="'admin.playlists.silentSearching' | translate: { count: playlist().silent }">/ {{ playlist().silent }}…</span> }
      @else if ((playlist().silent ?? 0) > 0) { <b style="color:var(--color-fail)">/ {{ playlist().silent }}</b> } @else { <span style="color:var(--text-muted)">/ 0</span> }
      @if (playlist().gone) { <span class="ml-1 font-semibold text-(--color-fail)">{{ 'admin.playlists.gone' | translate }}</span> }
    </span>
    <span class="hidden @4xl:block text-right tabular-nums text-(--text-hi)" data-testid="admin-playlist-games">{{ playlist().sessions }}</span>
    <span class="hidden @4xl:block whitespace-nowrap" [style.color]="playlist().stale ? 'var(--color-warn)' : 'var(--text-muted)'" data-testid="admin-playlist-checked">
      {{ playlist().checkedAt ? (playlist().checkedAt | date: 'dd/MM HH:mm') : '-' }}
    </span>
  `,
})
export class PlaylistRowComponent {
  readonly playlist = input.required<AdminPlaylist>();
  /** La fiche de cette playlist est ouverte : un fond la marque. */
  readonly open = input(false);
  /** Un clic sur la ligne ou sur le titre : ouvrir la fiche. */
  readonly opened = output();

  /** Des muets dont on cherche encore une version jouable : un nombre provisoire, en gris. */
  protected searchingSilent(): boolean {
    return this.playlist().searching && (this.playlist().silent ?? 0) > 0;
  }

  protected kindKey(): string {
    return `admin.playlists.kind.${this.playlist().kind}`;
  }

  protected checkedKey(): string {
    return this.playlist().checkedAt ? 'admin.playlists.checkedAt' : 'admin.playlists.neverChecked';
  }
}
