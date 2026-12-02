import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, input, output, signal } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { RegisteredPlayer, maskEmail } from '../../../domain/registered-player';
import { PermissionChipsComponent } from '../permission-chips/permission-chips.component';
import { PlayerIconComponent } from '../player-icon/player-icon.component';

/**
 * Une ligne du tableau des comptes inscrits. La choisir (le pseudo, ou la ligne entière à la souris) ouvre la feuille de détail du compte,
 * rendue par la page. Les instants s'affichent en heure locale du navigateur : « JJ/MM/AA à HH:MM » pour la dernière visite,
 * « JJ/MM/AAAA » pour l'inscription. Ses droits sont en pastilles (les interrupteurs sont dans la feuille). L'email est masqué
 * (`c•••@gmail.com`) tant qu'on ne clique pas dessus (minimisation, RGPD) ; le filtre de la page cherche quand même dans l'adresse complète.
 */
@Component({
  selector: 'tr[appPlayerRow]',
  imports: [DatePipe, TranslatePipe, PermissionChipsComponent, PlayerIconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    'data-testid': 'registered-player',
    class: 'cursor-pointer transition-colors hover:bg-(--bg-inactive)',
    style: 'border-bottom:1px solid var(--border-subtle)',
    '[style.background]': "open() ? 'var(--bg-inactive)' : null",
    '(click)': 'opened.emit()',
  },
  template: `
    <td class="px-4 py-1 whitespace-nowrap">
      <button type="button" data-testid="open-player" (click)="opened.emit(); $event.stopPropagation()" [attr.aria-pressed]="open()"
        class="max-w-full min-h-11 inline-flex items-center text-left cursor-pointer hover:underline" style="color:var(--text-hi)">{{ player().pseudo ?? '-' }}</button>
      @if (player().isAdmin) {
        <span class="ml-1.5 text-[10px] font-semibold uppercase px-1.5 py-0.5 rounded-full align-middle"
          style="color:var(--color-violet);background:rgb(var(--rgb-violet) / 0.15)">{{ 'admin.players.adminBadge' | translate }}</span>
      }
    </td>
    <td class="px-3 py-2.5" style="color:var(--text-body)">
      @if (player().email; as email) {
        <button type="button" data-testid="player-email" (click)="emailRevealed.set(!emailRevealed()); $event.stopPropagation()"
          [attr.aria-pressed]="emailRevealed()"
          [title]="(emailRevealed() ? 'admin.players.emailHide' : 'admin.players.emailReveal') | translate"
          class="text-left cursor-pointer hover:underline min-h-6">{{ emailRevealed() ? email : mask(email) }}</button>
      } @else {
        -
      }
    </td>
    <td class="px-3 py-2.5 whitespace-nowrap" style="color:var(--text-body)" data-testid="player-created">{{ player().createdAt | date:'dd/MM/yyyy' }}</td>
    <td class="px-3 py-2.5 text-right tabular-nums" style="color:var(--text-body)">{{ player().gamesPlayed }}</td>
    <td class="px-3 py-2.5 text-right tabular-nums whitespace-nowrap"
      [title]="player().streakProtected ? ('admin.players.streakProtected' | translate) : ''"
      [style.color]="player().streakProtected ? 'var(--color-accent-2)' : (player().currentStreak > 0 ? 'var(--color-accent-3)' : 'var(--text-faint)')">
      <span class="inline-flex items-center gap-1">
        <app-player-icon [name]="player().streakProtected ? 'snowflake' : 'flame'" />{{ player().currentStreak }}
      </span>
    </td>
    <td class="px-3 py-2.5 text-right tabular-nums whitespace-nowrap"
      [style.color]="player().streakFreezes > 0 ? 'var(--color-accent-2)' : 'var(--text-faint)'">
      <span class="inline-flex items-center gap-1">
        <app-player-icon name="snowflake" />{{ player().streakFreezes }}
      </span>
    </td>
    <td class="px-3 py-2.5">
      <app-permission-chips [keys]="player().permissions" />
    </td>
    <td class="px-3 py-2.5 whitespace-nowrap">
      @if (player().lastSeenAt; as lastSeenAt) {
        <span style="color:var(--text-body)">{{ 'admin.players.lastSeenAt' | translate: { date: (lastSeenAt | date:'dd/MM/yy'), time: (lastSeenAt | date:'HH:mm') } }}</span>
      } @else {
        <span style="color:var(--text-faint)">{{ 'admin.players.neverSeen' | translate }}</span>
      }
    </td>
  `,
})
export class PlayerRowComponent {
  readonly player = input.required<RegisteredPlayer>();
  /** La feuille de ce compte est ouverte : un fond la marque. */
  readonly open = input(false);
  readonly opened = output();
  protected readonly emailRevealed = signal(false);
  protected readonly mask = maskEmail;
}
