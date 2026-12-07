import { test, expect } from '../fixtures/test';
import { GamePage } from '../pages/game.page';
import { BlindRoundPage } from '../pages/blind-round.page';

// Indices du défi (piège 55) : un stock de deux pour tout le défi, pris au clic sous le lecteur, au niveau que l'écoute ouvre ; le second essai reste offert.
test.describe('Indices du défi', () => {
  test.beforeEach(async ({ api }) => {
    await api.reseed();
  });

  test("avant le premier seuil, pas d'indice ; à 1 s, la décennie, le stock passe à un et le second essai reste offert", async ({ page }) => {
    const game = new GamePage(page);
    const round = new BlindRoundPage(page);
    await game.startWithFakeClock();
    await round.waitForAutoStart();

    // 0,5 s : « Indice dès 1 s », rien à toucher, le stock est de deux.
    await round.waitForAnswerInput();
    await expect(round.hintLocked).toBeVisible();
    await expect(round.hintButton).toHaveCount(0);
    await expect(round.hintStock).toHaveAttribute('data-remaining', '2');

    await round.listenUpTo(1);
    await expect(round.hintButton).toBeVisible();
    await round.hintButton.click();

    await expect(round.hintFacts).toHaveCount(1);
    await expect(round.hintFacts.first()).toHaveAttribute('data-kind', 'decade');
    await expect(round.hintStock).toHaveAttribute('data-remaining', '1');

    // Aucun point en moins, et la seconde tentative reste offerte.
    await round.typeAnswer('zzz réponse invalide zzz');
    await round.submit();
    await expect(round.retryVerdict).toBeVisible();
  });

  test("le stock est celui du défi entier : deux indices pris, plus d'indice au morceau suivant", async ({ page }) => {
    const game = new GamePage(page);
    const round = new BlindRoundPage(page);
    await game.startWithFakeClock();

    // Deux morceaux, un indice chacun (réponse vide : on ne joue pas la correction ici).
    for (const taken of [1, 0]) {
      await round.chooseDuration(1);
      await round.waitForAnswerInput();
      await round.hintButton.click();
      await expect(round.hintTaken).toBeVisible();
      await expect(round.hintStock).toHaveAttribute('data-remaining', String(taken));
      await round.submitEmpty();
      await round.goNext();
    }

    await round.chooseDuration(1);
    await round.waitForAnswerInput();
    await expect(round.hintExhausted).toBeVisible();
    await expect(round.hintButton).toHaveCount(0);
    await expect(round.hintStock).toHaveAttribute('data-remaining', '0');
    // « Plus d'indice » le dit déjà : le compteur « 0 restant » n'est pas affiché.
    await expect(round.hintStock).toBeHidden();
  });

  test("après un rechargement, la reprise retrouve l'indice pris et le stock", async ({ page }) => {
    const game = new GamePage(page);
    const round = new BlindRoundPage(page);
    await game.startWithFakeClock();
    await round.chooseDuration(1);
    await round.waitForAnswerInput();
    const taken = page.waitForResponse(r => /\/api\/daily\/sessions\/\d+\/hints$/.test(r.url()) && r.request().method() === 'POST');
    await round.hintButton.click();
    await taken;

    await game.goto();
    await game.waitForResumePrompt();
    await game.resumeButton.click();
    await round.waitForAnswerInput();

    await expect(round.hintTaken).toBeVisible();
    await expect(round.hintFacts.first()).toHaveAttribute('data-kind', 'decade');
    await expect(round.hintStock).toHaveAttribute('data-remaining', '1');
  });
});
