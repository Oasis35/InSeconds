using InSeconds.Deezer;

namespace InSeconds.UnitTests.Deezer;

/// <summary>
/// Le garde-fou de toutes les lectures du client (<see cref="DeezerClient.GuardedAsync{T}"/>) : l'annulation de l'appelant remonte (piège 13), le
/// budget épuisé et tout autre échec rendent « indisponible », le second seul étant journalisé (piège 16).
/// </summary>
public class GuardedCallTests
{
    private const string Unavailable = "indisponible";

    [Fact]
    public async Task Une_reponse_est_rendue_telle_quelle_sans_journal()
    {
        var logged = new List<Exception>();

        var result = await DeezerClient.GuardedAsync(() => Task.FromResult("ok"), Unavailable, logged.Add, CancellationToken.None);

        Assert.Equal("ok", result);
        Assert.Empty(logged);
    }

    [Fact]
    public async Task Piege13_L_annulation_demandee_par_l_appelant_est_relancee()
    {
        using var cts = new CancellationTokenSource();
        await cts.CancelAsync();
        var logged = new List<Exception>();

        await Assert.ThrowsAnyAsync<OperationCanceledException>(
            () => DeezerClient.GuardedAsync<string>(() => throw new OperationCanceledException(cts.Token), Unavailable, logged.Add, cts.Token));

        Assert.Empty(logged);
    }

    [Fact]
    public async Task Piege13_Un_delai_interne_sans_annulation_de_l_appelant_est_un_echec_journalise()
    {
        var logged = new List<Exception>();

        var result = await DeezerClient.GuardedAsync<string>(() => throw new TaskCanceledException(), Unavailable, logged.Add, CancellationToken.None);

        Assert.Equal(Unavailable, result);
        Assert.Single(logged);
    }

    [Fact]
    public async Task Piege16_Le_budget_epuise_rend_indisponible_sans_journal_par_appel()
    {
        var logged = new List<Exception>();

        var result = await DeezerClient.GuardedAsync<string>(() => throw new DeezerBudgetExhaustedException(), Unavailable, logged.Add, CancellationToken.None);

        Assert.Equal(Unavailable, result);
        Assert.Empty(logged);
    }

    [Fact]
    public async Task Tout_autre_echec_est_journalise_puis_rend_indisponible()
    {
        var logged = new List<Exception>();
        var failure = new HttpRequestException("boom");

        var result = await DeezerClient.GuardedAsync<string>(() => throw failure, Unavailable, logged.Add, CancellationToken.None);

        Assert.Equal(Unavailable, result);
        Assert.Same(failure, Assert.Single(logged));
    }
}
