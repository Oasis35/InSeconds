using FsCheck;
using FsCheck.Fluent;
using InSeconds.Api.Modules.Gameplay.Domain;

namespace InSeconds.UnitTests.Gameplay;

/// <summary>
/// La correction sur des réponses tirées au hasard : ce que <see cref="FuzzyAnswerMatcherTests"/> montre sur des exemples doit tenir pour toutes. Un échec affiche
/// la réponse fautive (réduite au plus court) et la graine pour la rejouer.
/// </summary>
public class FuzzyAnswerMatcherPropertyTests
{
    private static readonly FuzzyAnswerMatcher Matcher = new();

    /// <summary>Les mots vides que ces lettres peuvent écrire une fois les accents retirés (« dé » devient « de »).</summary>
    private static readonly HashSet<string> StopWords = ["and", "de", "du", "des", "et", "un", "une"];

    private static string WithoutAccents(string word) => word.Replace('é', 'e').Replace('à', 'a').Replace('ç', 'c').Replace('ù', 'u');

    /// <summary>Des mots qui ne sont pas des mots vides : des consonnes et des lettres accentuées.</summary>
    private static readonly Gen<string> Word = (
        from length in Gen.Choose(1, 9)
        from letters in Gen.ArrayOf(Gen.Elements("bcdghjkmnpqrsxzéàçù".ToCharArray()), length)
        select new string(letters)).Where(word => !StopWords.Contains(WithoutAccents(word)));

    private static Arbitrary<string> Answers(int minLength = 1, int maxLength = 60) => (
        from count in Gen.Choose(1, 5)
        from words in Gen.ArrayOf(Word, count)
        select string.Join(' ', words)).Where(answer => answer.Length >= minLength && answer.Length <= maxLength).ToArbitrary();

    private static void Holds(Arbitrary<string> answers, Func<string, bool> property) =>
        Check.QuickThrowOnFailure(Prop.ForAll(answers, property));

    [Fact]
    public void UneReponseExacte_EstToujoursAcceptee() => Holds(Answers(), answer => Matcher.IsMatch(answer, answer));

    [Fact]
    public void LaCasse_LesAccentsEtLaPonctuation_NeComptentPas() => Holds(Answers(), answer =>
        Matcher.IsMatch($"  {answer.ToUpperInvariant().Replace(" ", ", ")} !", answer)
        && Matcher.IsMatch(WithoutAccents(answer), answer));

    [Fact]
    public void UneMentionEntreParenthesesOuUnArticle_NeComptePas() => Holds(Answers(), answer =>
        Matcher.IsMatch($"the {answer} (Radio Edit)", answer) && Matcher.IsMatch(answer, $"{answer} [feat. Zzz]"));

    [Fact]
    public void UneFauteDeFrappe_EstAccepteeAPartirDeTroisCaracteres() =>
        Holds(Answers(minLength: 3), answer => Matcher.IsMatch("w" + answer[1..], answer));

    [Fact]
    public void UneReponseDeMoinsDeTroisCaracteres_ExigeLExactitude() =>
        Holds(Answers(maxLength: 2), answer => !Matcher.IsMatch("w" + answer[1..], answer));

    /// <summary>« w » n'est dans aucune réponse tirée : trois de plus font une distance de trois au moins, au-delà du maximum.</summary>
    [Fact]
    public void TroisFautes_SontToujoursRefusees() => Holds(Answers(), answer => !Matcher.IsMatch(answer + "www", answer));

    /// <summary>Tous les caractères, les invalides compris : ceux qu'un JSON peut porter jusqu'à la correction.</summary>
    [Fact]
    public void AucuneSaisie_NeFaitEchouerLaCorrection()
    {
        var anyText = (from codes in Gen.ArrayOf(Gen.Choose(0, 0xFFFF)) select new string(codes.Select(code => (char)code).ToArray())).ToArbitrary();

        Check.QuickThrowOnFailure(Prop.ForAll(anyText, anyText, (given, expected) =>
        {
            _ = Matcher.IsMatch(given, expected);
            return true;
        }));
    }
}
