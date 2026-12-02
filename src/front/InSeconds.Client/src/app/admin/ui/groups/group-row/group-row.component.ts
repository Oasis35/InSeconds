import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { AdminGroup } from '../../../domain/admin-group';

/**
 * Un groupe dans la liste de la page Groupes de l'admin : le nom, le nombre de membres, le créateur et la date de création. Le choisir (le nom, ou
 * la ligne entière à la souris) ouvre sa feuille de détail (rendue par la page) : ses membres et la modération. Une seule mise en page qui s'adapte
 * (`lg`) : empilée sur téléphone, en colonnes alignées sur celles de l'en-tête de la page sur PC. Jamais le code d'invitation.
 */
@Component({
  selector: 'li[appGroupRow]',
  imports: [DatePipe, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    'data-testid': 'admin-group',
    class: 'block px-4 py-1 cursor-pointer transition-colors hover:bg-(--bg-inactive) lg:grid lg:grid-cols-[minmax(0,2fr)_5rem_minmax(0,1fr)_6rem] lg:items-center lg:gap-3',
    style: 'border-top:1px solid var(--border-subtle)',
    '[style.background]': "open() ? 'var(--bg-inactive)' : null",
    '(click)': 'opened.emit()',
  },
  template: `
    <div class="min-w-0">
      <button type="button" data-testid="open-group" (click)="opened.emit(); $event.stopPropagation()" [attr.aria-pressed]="open()"
        class="max-w-full min-h-11 inline-flex items-center text-left cursor-pointer hover:underline" style="color:var(--text-hi)">
        <span class="font-medium truncate" data-testid="admin-group-name" [title]="group().name">{{ group().name }}</span>
      </button>
      <p class="text-xs pb-2 lg:hidden" style="color:var(--text-muted)">
        {{ 'admin.groups.memberCount' | translate: { count: group().memberCount } }} · {{ group().ownerPseudo ?? '-' }} · {{ group().createdAt | date: 'dd/MM/yyyy' }}
      </p>
    </div>
    <span class="hidden lg:block text-right tabular-nums" style="color:var(--text-hi)" data-testid="admin-group-members">{{ group().memberCount }}</span>
    <span class="hidden lg:block truncate" style="color:var(--text-muted)">{{ group().ownerPseudo ?? '-' }}</span>
    <span class="hidden lg:block whitespace-nowrap" style="color:var(--text-muted)">{{ group().createdAt | date: 'dd/MM/yyyy' }}</span>
  `,
})
export class GroupRowComponent {
  readonly group = input.required<AdminGroup>();
  /** La feuille de ce groupe est ouverte : un fond la marque. */
  readonly open = input(false);
  /** Un clic sur la ligne ou sur le nom : ouvrir la feuille. */
  readonly opened = output();
}
