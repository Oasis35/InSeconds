using InSeconds.Api.Modules.Catalogue.Application;
using Microsoft.Extensions.Time.Testing;

namespace InSeconds.UnitTests.Catalogue;

/// <summary>La porte du quota de recherche YouTube : épuisée jusqu'au prochain minuit heure du Pacifique, été comme hiver.</summary>
public class QuotaGateTests
{
    private static DateTimeOffset Utc(int year, int month, int day, int hour, int minute) => new(year, month, day, hour, minute, 0, TimeSpan.Zero);

    private static (SearchQuotaGate Gate, FakeTimeProvider Time) Create(DateTimeOffset now)
    {
        var time = new FakeTimeProvider(now);
        return (new SearchQuotaGate(time), time);
    }

    [Fact]
    public void Neuve_LaPorteEstLibreEtLeCompteurAZero()
    {
        var (gate, _) = Create(Utc(2026, 12, 6, 12, 0));

        Assert.False(gate.IsExhausted);
        Assert.Equal(0, gate.SearchesToday);
    }

    [Fact]
    public void EnHiver_EpuiseA0759Utc_RedevientLibreA0800Utc()
    {
        var (gate, time) = Create(Utc(2026, 12, 6, 7, 59));
        gate.MarkExhausted();

        Assert.True(gate.IsExhausted);

        time.SetUtcNow(Utc(2026, 12, 6, 8, 0));
        Assert.False(gate.IsExhausted);
    }

    [Fact]
    public void EnHiver_EpuiseLaVeille_RestePuiseJusquA0800Utc()
    {
        var (gate, time) = Create(Utc(2026, 12, 5, 20, 0));
        gate.MarkExhausted();

        time.SetUtcNow(Utc(2026, 12, 6, 7, 59));
        Assert.True(gate.IsExhausted);

        time.SetUtcNow(Utc(2026, 12, 6, 8, 0));
        Assert.False(gate.IsExhausted);
    }

    [Fact]
    public void EnEte_LaBasculeEstA0700Utc()
    {
        var (gate, time) = Create(Utc(2026, 7, 6, 6, 59));
        gate.MarkExhausted();

        Assert.True(gate.IsExhausted);

        time.SetUtcNow(Utc(2026, 7, 6, 7, 0));
        Assert.False(gate.IsExhausted);
    }

    [Fact]
    public void NuitDuPassageALHeureDEte_NiJourSauteNiJourRepete()
    {
        // 8 mars 2026 : minuit du Pacifique à 08:00 UTC (heure d'hiver) ; le 9 mars, à 07:00 UTC (heure d'été).
        var (gate, time) = Create(Utc(2026, 3, 8, 8, 0));
        gate.MarkExhausted();

        time.SetUtcNow(Utc(2026, 3, 9, 6, 59));
        Assert.True(gate.IsExhausted);

        time.SetUtcNow(Utc(2026, 3, 9, 7, 0));
        Assert.False(gate.IsExhausted);

        // Le jour suivant se remet à zéro une seule fois, 24 h plus tard.
        gate.MarkExhausted();
        time.SetUtcNow(Utc(2026, 3, 10, 6, 59));
        Assert.True(gate.IsExhausted);
        time.SetUtcNow(Utc(2026, 3, 10, 7, 0));
        Assert.False(gate.IsExhausted);
    }

    [Fact]
    public void NuitDuPassageALHeureDHiver_NiJourSauteNiJourRepete()
    {
        // 1er novembre 2026 : minuit du Pacifique à 07:00 UTC (heure d'été) ; le 2 novembre, à 08:00 UTC (heure d'hiver).
        var (gate, time) = Create(Utc(2026, 11, 1, 7, 0));
        gate.MarkExhausted();

        time.SetUtcNow(Utc(2026, 11, 2, 7, 59));
        Assert.True(gate.IsExhausted);

        time.SetUtcNow(Utc(2026, 11, 2, 8, 0));
        Assert.False(gate.IsExhausted);

        gate.MarkExhausted();
        time.SetUtcNow(Utc(2026, 11, 3, 7, 59));
        Assert.True(gate.IsExhausted);
        time.SetUtcNow(Utc(2026, 11, 3, 8, 0));
        Assert.False(gate.IsExhausted);
    }

    [Fact]
    public void LeCompteurRepartAZeroAuMinuitDuPacifique()
    {
        var (gate, time) = Create(Utc(2026, 12, 6, 7, 0));
        gate.RecordSearch();
        gate.RecordSearch();

        time.SetUtcNow(Utc(2026, 12, 6, 7, 59));
        Assert.Equal(2, gate.SearchesToday);

        time.SetUtcNow(Utc(2026, 12, 6, 8, 0));
        Assert.Equal(0, gate.SearchesToday);

        gate.RecordSearch();
        Assert.Equal(1, gate.SearchesToday);
    }

    [Fact]
    public void ResumesAt_PorteLibre_Aucun_EnHiver_ProchainMinuitDuPacifiqueEn0800Utc()
    {
        var (gate, _) = Create(Utc(2026, 12, 6, 20, 0));
        Assert.Null(gate.ResumesAt);

        gate.MarkExhausted();

        Assert.Equal(Utc(2026, 12, 7, 8, 0), gate.ResumesAt);
    }

    [Fact]
    public void ResumesAt_EnEte_ProchainMinuitDuPacifiqueEn0700Utc_EtRedevientNulUneFoisRouverte()
    {
        var (gate, time) = Create(Utc(2026, 7, 6, 12, 0));
        gate.MarkExhausted();

        Assert.Equal(Utc(2026, 7, 7, 7, 0), gate.ResumesAt);

        time.SetUtcNow(Utc(2026, 7, 7, 7, 0));
        Assert.Null(gate.ResumesAt);
    }
}
