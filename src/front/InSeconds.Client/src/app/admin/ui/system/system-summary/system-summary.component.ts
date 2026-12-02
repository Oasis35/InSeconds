import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { BackupTone, backupAlert } from '../../../domain/system';

/**
 * Le résumé technique du rail (PC) : l'API, la sauvegarde, le catalogue sans extrait et les alertes, quatre lignes qui renvoient à la page
 * Système. Les mêmes témoins que le panneau technique, en plus court ; ce qui n'est pas encore lu reste vide.
 */
@Component({
  selector: 'app-system-summary',
  imports: [DatePipe, RouterLink, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <a routerLink="/admin/systeme" [replaceUrl]="replaceUrl()" class="block rounded-xl p-3 text-xs" style="background:var(--bg-surface);color:var(--text-muted)"
      data-testid="system-summary" [attr.aria-label]="'admin.system.summaryOpen' | translate">
      <span class="summary-row" data-testid="summary-api">
        <span aria-hidden="true" [style.color]="apiDown() ? 'var(--text-error)' : 'var(--color-success)'">{{ apiDown() ? '✗' : '✓' }}</span>
        <span class="summary-label">{{ 'admin.system.api' | translate }}</span>
        <span class="summary-value" [style.color]="apiDown() ? 'var(--text-error)' : null">
          @if (apiDown()) { {{ 'admin.system.apiDown' | translate }} } @else if (latencyMs() !== null) { {{ 'admin.system.latency' | translate: { ms: latencyMs() } }} }
        </span>
      </span>
      <span class="summary-row" data-testid="summary-backup">
        <span aria-hidden="true" [style.color]="backupColor()">{{ backupIcon() }}</span>
        <span class="summary-label">{{ 'admin.system.backup' | translate }}</span>
        <span class="summary-value" [style.color]="backupAlert() ? 'var(--text-error)' : null">
          @if (backupAt(); as at) { {{ at | date: 'dd/MM HH:mm' }} } @else { {{ (backupExpected() ? 'admin.system.neverBackedUp' : 'admin.system.noBackup') | translate }} }
        </span>
      </span>
      @if (missingPreviews(); as missing) {
        <span class="summary-row" data-testid="summary-catalogue">
          <span aria-hidden="true" style="color:var(--color-warn)">!</span>
          <span class="summary-label">{{ 'admin.system.missingPreviews' | translate }}</span>
          <span class="summary-value" style="color:var(--color-warn)">{{ missing }}</span>
        </span>
      } @else if (missingPreviews() === 0) {
        <span class="summary-row" data-testid="summary-catalogue">
          <span aria-hidden="true" style="color:var(--color-success)">✓</span>
          <span class="summary-label">{{ 'admin.system.missingPreviews' | translate }}</span>
          <span class="summary-value">0</span>
        </span>
      }
      <span class="summary-row" data-testid="summary-alerts">
        <span aria-hidden="true" [style.color]="alerts() > 0 ? 'var(--text-error)' : 'var(--color-success)'">●</span>
        <span class="summary-label">{{ 'admin.system.alertsLabel' | translate }}</span>
        <span class="summary-value" [style.color]="alerts() > 0 ? 'var(--text-error)' : null">{{ alerts() }}</span>
      </span>
    </a>
  `,
  styles: `
    .summary-row { display: flex; align-items: center; gap: 0.375rem; padding: 0.125rem 0; white-space: nowrap; }
    .summary-label { min-width: 0; overflow: hidden; text-overflow: ellipsis; color: var(--text-light); }
    .summary-value { margin-left: auto; flex: none; font-variant-numeric: tabular-nums; }
  `,
})
export class SystemSummaryComponent {
  readonly apiDown = input(false);
  readonly latencyMs = input<number | null>(null);
  readonly backup = input<BackupTone>('none');
  readonly backupAt = input<string | null>(null);
  /** La sauvegarde est attendue ici (la prod) : sans réussite connue, la ligne passe en rouge. */
  readonly backupExpected = input(false);
  /** Les morceaux actifs sans extrait ; `null` tant que le catalogue n'est pas lu. */
  readonly missingPreviews = input<number | null>(null);
  readonly alerts = input(0);
  /** L'adresse est remplacée plutôt qu'empilée quand on est déjà dans le domaine Pilotage. */
  readonly replaceUrl = input(false);

  /** En échec, en retard ou jamais réussie là où elle est attendue. */
  protected readonly backupAlert = computed(() => backupAlert(this.backup(), this.backupExpected()));

  protected readonly backupIcon = computed(() => {
    if (this.backupAlert()) return '✗';
    return this.backupAt() ? '✓' : '·';
  });

  protected readonly backupColor = computed(() => {
    if (this.backupAlert()) return 'var(--text-error)';
    return this.backupAt() ? 'var(--color-success)' : 'var(--text-faint)';
  });
}
