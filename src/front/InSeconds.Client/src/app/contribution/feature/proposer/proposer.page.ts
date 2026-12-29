import { ChangeDetectionStrategy, Component, effect, inject, OnInit, signal, untracked } from '@angular/core';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { ModalService } from '../../../ui/modal/modal.service';
import { AudioPreviewPlayer } from '../../../core/audio-preview/audio-preview.player';
import { errorMessageKey } from '../../../core/errors/error-messages';
import { ButtonComponent } from '../../../ui/button/button.component';
import { DecorBackgroundComponent } from '../../../ui/decor-background/decor-background.component';
import { ErrorMessageComponent } from '../../../ui/error-message/error-message.component';
import { ContribPlayButtonComponent } from '../contrib-tabs/contrib-play-button.component';
import { ContribHeaderComponent } from '../contrib-tabs/contrib-header.component';
import { ProposerStore } from '../../data-access/proposer.store';
import { PROPOSAL_PERIODS, Proposal } from '../../domain/proposal';
import { ContribTrack, MAX_QUERY_LENGTH, isSearchable, trackSubtitle } from '../../domain/contrib-track';

/**
 * « Proposer » (`/contribuer`, réservé au droit `catalogue.contribute`) : un champ de recherche Deezer, des résultats sans pochette (piège 47), un
 * ▶ par ligne (un seul son à la fois) et « + », qui devient une coche. Pendant une recherche, « Tes envois » est masqué. Rien d'autre n'est dit : le contributeur n'apprend rien du
 * pool (piège 54). Sous le champ, « Tes envois » : ▶ pour réécouter, date, croix d'annulation (confirmée en bas d'écran), filtres repliés (texte, période). Une panne de Deezer se dit, avec « Réessayer ». Propositions fermées par l'admin : ni champ ni note, un message qui le dit.
 */
@Component({
  selector: 'app-proposer-page',
  imports: [TranslatePipe, ButtonComponent, DecorBackgroundComponent, ErrorMessageComponent, ContribHeaderComponent, ContribPlayButtonComponent],
  providers: [ProposerStore, AudioPreviewPlayer],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './proposer.page.html',
  styles: `
    .proposer-add, .proposer-sent, .proposal-cancel {
      display: flex; align-items: center; justify-content: center; flex-shrink: 0; border-radius: var(--radius-button); touch-action: manipulation;
    }
    .proposer-add { width: 2.75rem; height: 2.75rem; border: 1px solid var(--color-accent-3); color: var(--color-accent-3); background: transparent; }
    .proposer-add:disabled { opacity: 0.5; }
    .proposer-sent { width: 2.75rem; height: 2.75rem; color: var(--color-success); }
    .proposal-cancel { width: 2.75rem; height: 2.75rem; margin-right: -0.5rem; border: 0; background: transparent; color: var(--text-muted); }
    .proposals-chip {
      height: 2.75rem; padding: 0 0.875rem; border-radius: var(--radius-button); border: 1px solid var(--border-subtle); background: transparent; color: var(--text-light); font-size: 0.875rem;
    }
    .proposals-chip.is-on { border-color: var(--color-accent-3); color: var(--color-accent-3); }
  `,
})
export class ProposerPage implements OnInit {
  protected readonly store = inject(ProposerStore);
  protected readonly player = inject(AudioPreviewPlayer);
  protected readonly maxLength = MAX_QUERY_LENGTH;
  protected readonly errorMessageKey = errorMessageKey;
  protected readonly subtitle = trackSubtitle;
  protected readonly periods = PROPOSAL_PERIODS;
  protected readonly filtersOpen = signal(false);
  private readonly modal = inject(ModalService);
  private readonly translate = inject(TranslateService);

  constructor() {
    // « Tes envois » s'efface pendant une recherche : l'extrait d'un envoi en cours s'arrête avec lui, plus de bouton pour le couper.
    effect(() => {
      if (this.store.open() && this.searchable()) untracked(() => this.player.key()?.startsWith('p') && this.player.stop());
    });
  }

  ngOnInit(): void {
    void this.store.loadStatus();
    void this.store.loadProposals();
  }

  /** « 4 déc. » : le jour de l'envoi. */
  protected dateOf(date: Date): string {
    return date.toLocaleDateString(this.translate.currentLang() || 'fr', { day: 'numeric', month: 'short' });
  }

  protected listenProposal(deezerTrackId: number): void {
    void this.player.listen('p' + deezerTrackId, () => this.store.proposalPreviewUrlOf(deezerTrackId));
  }

  /** Confirmation en bas d'écran avant d'annuler : pas de clic accidentel. */
  protected async cancel(item: Proposal): Promise<void> {
    const confirmed = await this.modal.confirm({
      title: this.translate.instant('contribution.proposals.cancelTitle'),
      body: `${item.title} · ${item.artist}`,
      confirmLabel: this.translate.instant('contribution.proposals.cancelYes'),
      cancelLabel: this.translate.instant('contribution.proposals.cancelKeep'),
      tone: 'danger',
    });
    if (confirmed) await this.store.withdraw(item.deezerTrackId);
  }

  /** Une recherche est en attente de texte : ni résultat ni erreur à montrer. */
  protected searchable(): boolean {
    return isSearchable(this.store.query());
  }

  protected listen(track: ContribTrack): void {
    void this.player.listen(String(track.deezerTrackId), () => this.store.previewUrlOf(track));
  }
}
