import { JobTone } from '../../domain/system';

/** L'indicateur d'une exécution (tâche de la nuit, passage des notifications), selon son ton. */
export const JOB_ICON: Record<JobTone, { icon: string; color: string }> = {
  ok: { icon: '✓', color: 'var(--color-success)' },
  warn: { icon: '!', color: 'var(--color-warn)' },
  error: { icon: '✗', color: 'var(--text-error)' },
  running: { icon: '…', color: 'var(--text-body)' },
  none: { icon: '·', color: 'var(--text-faint)' },
  late: { icon: '✗', color: 'var(--text-error)' },
  off: { icon: '·', color: 'var(--text-faint)' },
};
