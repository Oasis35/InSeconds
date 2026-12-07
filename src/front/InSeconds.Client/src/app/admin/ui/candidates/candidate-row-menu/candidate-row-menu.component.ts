import { ChangeDetectionStrategy, Component, ElementRef, inject, input, output, signal } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';

/**
 * Le menu « ⋯ » d'une ligne du sas sur téléphone (sous `lg`) : il reprend ce qui ne tient pas sur la rangée, « Au vote » ou « Retirer » selon l'état du
 * candidat, puis « Écarter ». Sur PC, la ligne a ces boutons en direct : la liste cache ce menu. Il se referme au clic ailleurs et à Échap ; chaque
 * entrée a un nom écrit (jamais une icône seule). Le panneau est en `absolute`, sans couche du CDK (comme le menu des thèmes) : la liste du sas ne doit donc
 * pas se retrouver dans un conteneur qui défile ou rogne (`overflow`).
 */
@Component({
  selector: 'app-candidate-row-menu',
  imports: [TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'relative inline-flex',
    '(document:click)': 'closeOnOutside($event)',
    '(keydown.escape)': 'open.set(false)',
  },
  template: `
    <button type="button" class="min-h-11 min-w-11 inline-flex items-center justify-center rounded-(--radius-button) text-lg leading-none cursor-pointer disabled:opacity-30"
      style="color:var(--text-hi);border:1px solid var(--border-neutral)" [disabled]="busy()" [attr.aria-expanded]="open()"
      [attr.aria-label]="'admin.candidates.moreActions' | translate" data-testid="candidate-more" (click)="open.set(!open())">
      <span aria-hidden="true">⋯</span>
    </button>
    @if (open()) {
      <div class="absolute right-0 top-12 z-20 w-48 rounded-(--radius-button) p-1 flex flex-col"
        style="background:var(--bg-surface-2);border:1px solid var(--border-medium)" data-testid="candidate-more-menu">
        @if (inVote()) {
          <button type="button" class="min-h-11 px-3 py-2 text-left text-sm rounded-(--radius-button) hover:bg-(--bg-inactive)" style="color:var(--text-hi)"
            data-testid="candidate-menu-withdraw" (click)="pick(withdraw)">{{ 'admin.candidates.withdrawOne' | translate }}</button>
        } @else {
          <button type="button" class="min-h-11 px-3 py-2 text-left text-sm rounded-(--radius-button) hover:bg-(--bg-inactive) disabled:opacity-40" style="color:var(--text-hi)"
            [disabled]="!votable()" data-testid="candidate-menu-vote" (click)="pick(vote)">{{ 'admin.candidates.voteOne' | translate }}</button>
        }
        <button type="button" class="min-h-11 px-3 py-2 text-left text-sm rounded-(--radius-button) hover:bg-(--bg-inactive)" style="color:var(--text-hi)"
          data-testid="candidate-menu-dismiss" (click)="pick(dismiss)">{{ 'admin.candidates.dismiss' | translate }}</button>
      </div>
    }
  `,
})
export class CandidateRowMenuComponent {
  /** Le candidat est déjà au vote : l'entrée devient « Retirer ». */
  readonly inVote = input(false);
  /** Le candidat peut être soumis au vote (sinon l'entrée est grisée). */
  readonly votable = input(false);
  /** Une action est en cours d'envoi : le menu attend. */
  readonly busy = input(false);
  readonly vote = output<void>();
  readonly withdraw = output<void>();
  readonly dismiss = output<void>();

  protected readonly open = signal(false);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  protected pick(action: { emit: () => void }): void {
    this.open.set(false);
    action.emit();
  }

  protected closeOnOutside(event: Event): void {
    if (this.open() && !this.host.nativeElement.contains(event.target as Node)) this.open.set(false);
  }
}
