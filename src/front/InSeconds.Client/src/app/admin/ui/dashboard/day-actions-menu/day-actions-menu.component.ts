import { ChangeDetectionStrategy, Component, ElementRef, inject, input, output, signal } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { ButtonComponent } from '../../../../ui/button/button.component';
import { RepairAction, TodayRepair, trackLabel } from '../../../domain/today-repair';

type Confirming = 'day' | 'all' | 'replace' | null;

/**
 * Le menu « ⋯ » de la carte du jour : « Recalculer ce jour » (jour figé seulement, sinon grisé avec sa raison écrite) et « Tout recalculer ».
 * Un choix remplace la liste par sa confirmation, sur place (jamais de fenêtre). Le composant n'appelle rien : il émet `recompute` ou
 * `recomputeAll` une fois confirmé, la page agit puis relit.
 * Réparer le défi du jour (`repair`, seulement quand le jour affiché est aujourd'hui) : « Générer le défi maintenant » s'il manque, sinon « Refaire
 * tout le défi » et « Remplacer un morceau » (la liste des positions). Ces trois-là émettent leur demande tout de suite : la page ouvre la fenêtre
 * de confirmation (le détail de ce qui change). Les entrées que la règle refuse sont grisées avec leur raison écrite.
 */
@Component({
  selector: 'app-day-actions-menu',
  imports: [TranslatePipe, ButtonComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'relative',
    '(document:click)': 'closeOnOutside($event)',
    '(keydown.escape)': 'close()',
  },
  template: `
    <button type="button" (click)="toggle()" [attr.aria-expanded]="open()" aria-haspopup="menu"
      [attr.aria-label]="'admin.dashboard.actions.menu' | translate" data-testid="day-actions-toggle"
      class="w-11 h-11 shrink-0 flex items-center justify-center rounded-(--radius-button) text-lg leading-none" style="background:var(--bg-inactive);color:var(--text-hi)">
      <span aria-hidden="true">⋯</span>
    </button>
    @if (open()) {
      <div role="menu" class="absolute right-0 top-12 z-20 w-[min(16rem,calc(100vw-2rem))] rounded-(--radius-button) p-1 flex flex-col shadow-lg"
        style="background:var(--bg-surface-2);border:1px solid var(--border-medium)" data-testid="day-actions-menu">
        @switch (confirming()) {
          @case ('day') {
            <div class="p-2 flex flex-col gap-2 text-xs" role="alertdialog" data-testid="recompute-confirm">
              <p style="color:var(--text-hi)">{{ 'admin.challenges.recomputeConfirm' | translate }}</p>
              <div class="flex flex-wrap gap-2">
                <button type="button" appButton variant="danger" size="md" (click)="confirmDay()" data-testid="recompute-yes">{{ 'admin.challenges.recomputeYes' | translate }}</button>
                <button type="button" appButton variant="neutral" size="md" (click)="confirming.set(null)" data-testid="recompute-no">{{ 'admin.challenges.recomputeNo' | translate }}</button>
              </div>
            </div>
          }
          @case ('all') {
            <div class="p-2 flex flex-col gap-2 text-xs" role="alertdialog" data-testid="recompute-all-confirm">
              <p style="color:var(--text-hi)">{{ 'admin.challenges.recomputeAllConfirm' | translate }}</p>
              <div class="flex flex-wrap gap-2">
                <button type="button" appButton variant="danger" size="md" (click)="confirmAll()" data-testid="recompute-all-yes">{{ 'admin.challenges.recomputeAllYes' | translate }}</button>
                <button type="button" appButton variant="neutral" size="md" (click)="confirming.set(null)" data-testid="recompute-all-no">{{ 'admin.challenges.recomputeNo' | translate }}</button>
              </div>
            </div>
          }
          @case ('replace') {
            <div class="flex flex-col" data-testid="repair-replace-list">
              <p class="px-3 pt-2 pb-1 text-xs" style="color:var(--text-muted)">{{ 'admin.dashboard.repair.replacePick' | translate }}</p>
              @for (track of repair()?.tracks ?? []; track track.position) {
                <button type="button" role="menuitem" [disabled]="track.replaceBlocked !== null || busy()" (click)="pickTrack(track.position)"
                  [attr.data-testid]="'repair-replace-' + track.position"
                  class="min-h-11 px-3 py-2 text-left text-sm rounded-md hover:bg-white/[0.06] disabled:opacity-50 flex flex-col">
                  <span class="truncate" style="color:var(--text-hi)">{{ label(track) }}</span>
                  @if (track.replaceBlocked; as reason) {
                    <span class="text-xs" style="color:var(--text-muted)" [attr.data-testid]="'repair-replace-blocked-' + track.position">
                      {{ 'admin.dashboard.repair.blocked.' + reason | translate }}
                    </span>
                  }
                </button>
              }
              <button type="button" appButton variant="neutral" size="md" class="m-2" (click)="confirming.set(null)" data-testid="repair-replace-back">
                {{ 'admin.dashboard.repair.back' | translate }}
              </button>
            </div>
          }
          @default {
            <button type="button" role="menuitem" [disabled]="!canRecompute() || busy()" (click)="confirming.set('day')" data-testid="recompute-link"
              class="min-h-11 px-3 py-2 text-left text-sm rounded-md hover:bg-white/[0.06] disabled:opacity-50 flex flex-col">
              <span style="color:var(--text-hi)">{{ (recomputing() ? 'admin.challenges.recomputing' : 'admin.challenges.recomputeLink') | translate }}</span>
              @if (!canRecompute()) {
                <span class="text-xs" style="color:var(--text-muted)" data-testid="recompute-disabled-reason">{{ 'admin.dashboard.actions.liveDay' | translate }}</span>
              }
            </button>
            <button type="button" role="menuitem" [disabled]="busy()" (click)="confirming.set('all')" data-testid="recompute-all-link"
              class="min-h-11 px-3 py-2 text-left text-sm rounded-md hover:bg-white/[0.06] disabled:opacity-50" style="color:var(--text-hi)">
              {{ (recomputingAll() ? 'admin.challenges.recomputingAll' : 'admin.challenges.recomputeAllLink') | translate }}
            </button>
            @if (repair(); as state) {
              <div class="my-1 mx-2 h-px" style="background:var(--border-medium)" aria-hidden="true"></div>
              @if (!state.hasChallenge) {
                <button type="button" role="menuitem" [disabled]="busy()" (click)="request('generate')" data-testid="repair-generate"
                  class="min-h-11 px-3 py-2 text-left text-sm rounded-md hover:bg-white/[0.06] disabled:opacity-50" style="color:var(--text-hi)">
                  {{ (repairBusy() === 'generate' ? 'admin.dashboard.repair.generating' : 'admin.dashboard.repair.generate') | translate }}
                </button>
              } @else {
                <button type="button" role="menuitem" [disabled]="state.regenerateBlocked || busy()" (click)="request('regenerate')" data-testid="repair-regenerate"
                  class="min-h-11 px-3 py-2 text-left text-sm rounded-md hover:bg-white/[0.06] disabled:opacity-50 flex flex-col">
                  <span style="color:var(--text-hi)">{{ (repairBusy() === 'regenerate' ? 'admin.dashboard.repair.regenerating' : 'admin.dashboard.repair.regenerate') | translate }}</span>
                  @if (state.regenerateBlocked) {
                    <span class="text-xs" style="color:var(--text-muted)" data-testid="repair-regenerate-blocked">
                      {{ 'admin.dashboard.repair.blocked.sessions_started' | translate: { count: state.startedSessions } }}
                    </span>
                  }
                </button>
                <button type="button" role="menuitem" [disabled]="busy()" (click)="confirming.set('replace')" data-testid="repair-replace-link"
                  class="min-h-11 px-3 py-2 text-left text-sm rounded-md hover:bg-white/[0.06] disabled:opacity-50" style="color:var(--text-hi)">
                  {{ (repairBusy() === 'replace' ? 'admin.dashboard.repair.replacing' : 'admin.dashboard.repair.replace') | translate }}
                </button>
              }
            }
          }
        }
      </div>
    }
  `,
})
export class DayActionsMenuComponent {
  /** Le jour affiché est figé en base (la veille et avant) : son recalcul est permis. */
  readonly canRecompute = input(false);
  readonly recomputing = input(false);
  readonly recomputingAll = input(false);
  /** Le recalcul du jour affiché est confirmé. */
  readonly recompute = output<void>();
  /** Le recalcul de tous les jours figés est confirmé. */
  readonly recomputeAll = output<void>();
  /** L'état du défi du jour, seulement quand le jour affiché est aujourd'hui (sinon `null` : aucune réparation n'est offerte). */
  readonly repair = input<TodayRepair | null>(null);
  /** La réparation en cours, ou `null`. */
  readonly repairBusy = input<RepairAction | null>(null);
  /** Générer le défi du jour, ou le refaire en entier : demandé, la page confirme. */
  readonly repairRequested = output<'generate' | 'regenerate'>();
  /** Remplacer le morceau de cette position : demandé, la page confirme. */
  readonly replaceRequested = output<number>();

  protected readonly open = signal(false);
  protected readonly confirming = signal<Confirming>(null);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  protected busy(): boolean {
    return this.recomputing() || this.recomputingAll() || this.repairBusy() !== null;
  }

  protected label = trackLabel;

  protected request(action: 'generate' | 'regenerate'): void {
    this.close();
    this.repairRequested.emit(action);
  }

  protected pickTrack(position: number): void {
    this.close();
    this.replaceRequested.emit(position);
  }

  protected toggle(): void {
    this.confirming.set(null);
    this.open.update(value => !value);
  }

  protected close(): void {
    this.open.set(false);
    this.confirming.set(null);
  }

  protected confirmDay(): void {
    this.close();
    this.recompute.emit();
  }

  protected confirmAll(): void {
    this.close();
    this.recomputeAll.emit();
  }

  protected closeOnOutside(event: Event): void {
    if (this.open() && !this.host.nativeElement.contains(event.target as Node)) this.close();
  }
}
