import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { ChangeDetectionStrategy, Component, inject, OnInit, signal } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { LanguageService } from '../../../core/i18n/language.service';
import { PointsPipe } from '../../../ui/format/points.pipe';
import { ButtonComponent } from '../../../ui/button/button.component';
import { ModalFrameComponent } from '../../../ui/modal/modal-frame.component';
import { PlaylistsApi } from '../../data-access/playlists.api';
import { GroupChallengeDetail } from '../../domain/group-alert';

/** Ce que la feuille sait du défi suivi : de quoi le lire (code et groupe), de quoi le nommer. */
export interface GroupChallengeSheetData {
  readonly code: string;
  readonly groupId: number;
  readonly groupName: string;
  readonly title: string;
}

/**
 * Le détail d'un défi de groupe, le même pour tout membre : qui a joué (avec son score) et qui n'a pas encore joué, jamais « en cours ». Les membres ne se lisent qu'une fois la
 * propre partie du joueur terminée (avant, seul le nombre de joueurs). « Annuler le défi » n'est offert qu'au créateur, tant que le défi est ouvert : il demande une confirmation puis
 * la feuille se ferme sur `'ended'` pour que l'écran relise ses défis ; les scores restent lisibles.
 */
@Component({
  selector: 'app-group-challenge-sheet',
  imports: [TranslatePipe, PointsPipe, ButtonComponent, ModalFrameComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-modal-frame [title]="data.groupName">
      <div class="flex flex-col gap-3" data-testid="group-sheet-detail">
        <p class="-mt-1 text-sm text-(--text-muted)">{{ data.title }}</p>
        @if (loading()) {
          <p class="text-sm text-(--text-muted)" data-testid="group-sheet-loading">{{ 'playlists.follow.loading' | translate }}</p>
        } @else if (detail(); as d) {
          <p class="text-sm text-(--text-light)" data-testid="group-sheet-summary">
            {{ summaryKey(d) | translate: { played: d.playedCount, total: d.memberCount, date: dateOf(d) } }}
          </p>
          @if (d.members; as members) {
            <ul class="divide-y" style="border-color:var(--border-medium)">
              @for (member of members; track member.pseudo) {
                <li class="flex min-h-11 items-center gap-3 py-1.5 text-[15px]" data-testid="group-sheet-member" [style.color]="member.played ? 'var(--text-hi)' : 'var(--text-muted)'">
                  <span class="w-5 text-center font-bold" [style.color]="member.played ? 'var(--text-light)' : 'var(--text-muted)'" aria-hidden="true">{{ member.played ? '✓' : '○' }}</span>
                  <span class="min-w-0 flex-1 truncate" [class.font-bold]="member.isMe">{{ member.pseudo }}</span>
                  @if (member.played) {
                    <b class="font-(--font-score) tabular-nums" [style.color]="member.isMe ? 'var(--color-accent-3)' : 'var(--text-hi)'">{{ member.score ?? 0 | appPoints }}</b>
                  } @else {
                    <span class="text-sm">{{ 'playlists.follow.notYet' | translate }}</span>
                  }
                </li>
              }
            </ul>
          } @else {
            <p class="text-sm leading-snug text-(--text-muted)" data-testid="group-sheet-locked">{{ 'playlists.follow.finishToSee' | translate }}</p>
          }
          @if (d.isActive && d.isMine) {
            @if (confirming()) {
              <div class="flex flex-col gap-2.5" data-testid="group-sheet-confirm">
                <p class="text-sm leading-snug text-(--text-light)">{{ 'playlists.follow.confirmBody' | translate: { group: data.groupName } }}</p>
                <button appButton type="button" variant="danger" [block]="true" [disabled]="ending()" data-testid="group-sheet-confirm-yes" (click)="end()">{{ 'playlists.follow.confirmYes' | translate }}</button>
                <button appButton type="button" variant="neutral" [block]="true" [disabled]="ending()" data-testid="group-sheet-confirm-no" (click)="confirming.set(false)">{{ 'playlists.follow.confirmNo' | translate }}</button>
              </div>
            } @else {
              <button appButton type="button" variant="neutral" [block]="true" data-testid="group-sheet-cancel" (click)="confirming.set(true)">{{ 'playlists.follow.cancel' | translate }}</button>
            }
          }
          @if (failed()) {
            <p class="text-sm" style="color:var(--text-error)" role="alert" data-testid="group-sheet-error">{{ 'playlists.follow.endFailed' | translate }}</p>
          }
        } @else {
          <p class="text-sm" style="color:var(--text-error)" role="alert" data-testid="group-sheet-unavailable">{{ 'playlists.follow.unavailable' | translate }}</p>
        }
      </div>
    </app-modal-frame>
  `,
})
export class GroupChallengeSheetComponent implements OnInit {
  protected readonly data = inject<GroupChallengeSheetData>(DIALOG_DATA);
  private readonly ref = inject<DialogRef<'ended'>>(DialogRef);
  private readonly api = inject(PlaylistsApi);
  private readonly language = inject(LanguageService);

  protected readonly loading = signal(true);
  protected readonly detail = signal<GroupChallengeDetail | null>(null);
  protected readonly confirming = signal(false);
  protected readonly ending = signal(false);
  protected readonly failed = signal(false);

  ngOnInit(): void {
    void this.load();
  }

  /** La phrase du haut : ouvert (combien ont joué, jusqu'à quand), terminé parce que tout le groupe a joué, ou terminé à sa date de fin ou clos. */
  protected summaryKey(detail: GroupChallengeDetail): string {
    if (detail.isActive) return 'playlists.follow.summaryActive';
    return detail.endedAt === null && detail.playedCount >= detail.memberCount ? 'playlists.follow.summaryAllPlayed' : 'playlists.follow.summaryEnded';
  }

  /** La date de fin, dite au jour près (« mer. 17 déc. ») : le défi finit à minuit UTC, l'heure n'apprendrait rien. */
  protected dateOf(detail: GroupChallengeDetail): string {
    const date = detail.endedAt ?? detail.expiresAt;
    return new Intl.DateTimeFormat(this.language.current() === 'en' ? 'en-GB' : 'fr-FR', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' })
      .format(detail.isActive ? new Date(date.getTime() - 1) : date);
  }

  protected async end(): Promise<void> {
    if (this.ending()) return;
    this.ending.set(true);
    this.failed.set(false);
    const outcome = await this.api.endGroupChallenge(this.data.code, this.data.groupId);
    this.ending.set(false);
    if (outcome.kind === 'ok' || outcome.kind === 'group_challenge_not_found') this.ref.close('ended');
    else this.failed.set(true);
  }

  private async load(): Promise<void> {
    this.detail.set(await this.api.groupChallengeDetail(this.data.code, this.data.groupId));
    this.loading.set(false);
  }
}
