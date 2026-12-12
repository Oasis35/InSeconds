using InSeconds.Api.Modules.Catalogue.Application;
using InSeconds.Api.Modules.Catalogue.Domain;

namespace InSeconds.UnitTests.Catalogue;

/// <summary>La normalisation des textes de l'index local des suggestions, et les bornes de ses réglages.</summary>
public class SuggestionIndexTextTests
{
    [Theory]
    [InlineData("Éric   Clapton", "eric clapton")]
    [InlineData("  AC/DC - Back In Black ", "ac dc back in black")]
    [InlineData("Beyoncé", "beyonce")]
    [InlineData("L'été indien", "l ete indien")]
    [InlineData("100% (Remix)", "100 remix")]
    [InlineData("!!!", "")]
    public void Normalize_MinusculesSansAccentsNiPonctuation(string text, string expected) =>
        Assert.Equal(expected, SuggestionText.Normalize(text));

    [Fact]
    public void Tokens_PlafonneALaSaisie_EtIgnoreLaPonctuation()
    {
        Assert.Equal(["daft", "punk"], SuggestionText.Tokens(" Daft   Punk!"));
        Assert.Equal(SuggestionText.MaxTokens, SuggestionText.Tokens("un deux trois quatre cinq six sept huit").Length);
        Assert.Empty(SuggestionText.Tokens("?!"));
    }

    [Fact]
    public void LesReglages_HorsBornes_RetombentSurLeDefaut()
    {
        var options = new SuggestionIndexOptions { MinLocalResults = 0, RetentionDays = 1, MaxEntries = 5 };

        Assert.Equal(SuggestionIndexOptions.DefaultMinLocalResults, options.EffectiveMinLocalResults());
        Assert.Equal(SuggestionIndexOptions.DefaultRetentionDays, options.EffectiveRetentionDays());
        Assert.Equal(SuggestionIndexOptions.DefaultMaxEntries, options.EffectiveMaxEntries());

        options = new SuggestionIndexOptions { MinLocalResults = 3, RetentionDays = 30, MaxEntries = 50_000 };
        Assert.Equal((3, 30, 50_000), (options.EffectiveMinLocalResults(), options.EffectiveRetentionDays(), options.EffectiveMaxEntries()));
    }
}
