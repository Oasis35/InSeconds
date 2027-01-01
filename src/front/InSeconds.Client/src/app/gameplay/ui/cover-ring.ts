import { AnswerVerdict } from '../domain/round-result';

/** Le tour d'une pochette jugée : vert si tout est trouvé, rouge si rien, neutre sinon. */
export const COVER_RING: Readonly<Record<AnswerVerdict, string>> = { all: 'var(--color-success)', half: 'var(--border-neutral)', none: 'var(--color-fail)' };
