import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { NgComponentOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, Signal, Type, inject, signal } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { InstallStepsComponent } from '../../../ui/install-steps/install-steps.component';
import { InstallPromptService } from '../../pwa/install-prompt.service';
import { BellSettings } from './bell-parts';

export interface BellBubbleData {
  readonly lists: Signal<readonly Type<unknown>[]>;
  readonly settings: Signal<BellSettings | null>;
}

/** La bulle de la cloche : les nouvelles, qui défilent seules, puis un pied plus sombre toujours visible (les notifications, l'installation tant qu'elle est possible). */
@Component({
  selector: 'app-bell-bubble',
  imports: [NgComponentOutlet, TranslatePipe, InstallStepsComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex min-h-0 flex-col', 'data-testid': 'bell-bubble' },
  template: `
    @for (list of data.lists(); track list) {
      @if (!$first) {
        <div class="shrink-0 border-t" style="border-color:var(--border-medium)"></div>
      }
      <ng-container *ngComponentOutlet="list" />
    }
    @if (data.settings()?.available() || install.mode()) {
      <div class="flex shrink-0 flex-col px-4 py-1" [class.border-t]="data.lists().length > 0" [style.background]="data.lists().length > 0 ? 'var(--bg-bubble-foot)' : null" style="border-color:var(--border-medium)">
        @if (data.settings(); as settings) {
          <ng-container *ngComponentOutlet="settings.row" />
        }
        @if (install.mode(); as mode) {
          <button type="button" class="flex min-h-13 items-center gap-3 text-left cursor-pointer touch-manipulation" data-testid="bell-install" (click)="installApp()"
                  [attr.aria-expanded]="mode === 'ios' ? steps() : null">
            <span class="flex w-[42px] shrink-0 justify-center text-(--text-hi)" aria-hidden="true">
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12M7 10l5 5 5-5M5 21h14" /></svg>
            </span>
            <span class="flex-1 text-sm font-semibold text-(--text-hi)">{{ 'shell.install.title' | translate }}</span>
            <span class="w-5 shrink-0 text-center text-xl text-(--text-muted)" aria-hidden="true">›</span>
          </button>
          @if (mode === 'ios' && steps()) {
            <app-install-steps class="pb-3 pl-[54px]" />
          }
        }
      </div>
    }
    <!-- Un lecteur d'écran sur téléphone n'a ni Échap ni fond à toucher. -->
    <button type="button" class="sr-only" (click)="ref.close()">{{ 'common.close' | translate }}</button>
  `,
})
export class BellBubbleComponent {
  protected readonly data = inject<BellBubbleData>(DIALOG_DATA);
  protected readonly ref = inject(DialogRef);
  protected readonly install = inject(InstallPromptService);
  protected readonly steps = signal(false);

  /** Android : l'invite du navigateur prend la place de la bulle. iPhone : les étapes de Safari se déplient. */
  protected installApp(): void {
    if (this.install.mode() === 'ios') {
      this.steps.update(open => !open);
      return;
    }
    this.ref.close();
    void this.install.promptNative();
  }
}
