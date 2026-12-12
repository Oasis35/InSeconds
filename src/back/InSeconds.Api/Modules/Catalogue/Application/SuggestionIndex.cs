using System.Globalization;
using System.Text;
using Hangfire;
using InSeconds.Api.Infrastructure.Jobs;
using InSeconds.Api.Modules.Catalogue.Domain;
using Microsoft.Extensions.Options;
using Wolverine;

namespace InSeconds.Api.Modules.Catalogue.Application;

// L'index local des suggestions de réponse : ce que Deezer a déjà renvoyé à l'autocomplétion, gardé en base pour répondre sans lui et pour
// survivre aux redéploiements. Voir `.claude/rules/back/catalogue-deezer.md` (piège 57).

/// <summary>Réglages de l'index local des suggestions, relus à chaud (<c>Catalogue:SuggestionIndex:*</c>). Une valeur hors bornes retombe sur le défaut.</summary>
public sealed class SuggestionIndexOptions
{
    public const string Section = "Catalogue:SuggestionIndex";

    public const int DefaultMinLocalResults = 10;
    public const int DefaultRetentionDays = 90;
    public const int DefaultMaxEntries = 200_000;

    /// <summary>Interrupteur : fermé, la recherche passe toujours par Deezer et l'index ne reçoit ni ne rend rien (la purge continue).</summary>
    public bool Enabled { get; set; } = true;

    /// <summary>
    /// Nombre de suggestions trouvées dans l'index à partir duquel on répond sans appeler Deezer (de 1 à 10, le nombre de suggestions rendues).
    /// Moins, Deezer répond (et enrichit l'index) ; si Deezer ne répond pas, ce que l'index a trouvé est rendu.
    /// </summary>
    public int MinLocalResults { get; set; } = DefaultMinLocalResults;

    /// <summary>Une ligne que Deezer n'a pas renvoyée depuis ce nombre de jours est supprimée par la tâche nocturne (de 7 à 730).</summary>
    public int RetentionDays { get; set; } = DefaultRetentionDays;

    /// <summary>Au-delà de ce nombre de lignes, la tâche nocturne supprime les moins récemment revues (de 1 000 à 2 000 000 : le disque du VPS est le plafond réel).</summary>
    public int MaxEntries { get; set; } = DefaultMaxEntries;

    public int EffectiveMinLocalResults() => MinLocalResults is >= 1 and <= SearchTracksEndpoint.ResultLimit ? MinLocalResults : DefaultMinLocalResults;

    public int EffectiveRetentionDays() => RetentionDays is >= 7 and <= 730 ? RetentionDays : DefaultRetentionDays;

    public int EffectiveMaxEntries() => MaxEntries is >= 1_000 and <= 2_000_000 ? MaxEntries : DefaultMaxEntries;
}

/// <summary>
/// Normalisation des textes de l'index : minuscules, sans accents, tout ce qui n'est ni lettre ni chiffre devient une espace, espaces réduites à une.
/// La même fonction sert à ranger un morceau et à lire la saisie, pour qu'« Éric   Clapton » et « eric clapton » se retrouvent.
/// </summary>
public static class SuggestionText
{
    /// <summary>Mots de la saisie au plus pris en compte (le reste de la saisie est ignoré).</summary>
    public const int MaxTokens = 6;

    public static string Normalize(string text)
    {
        var decomposed = text.Normalize(NormalizationForm.FormD);
        var builder = new StringBuilder(decomposed.Length);
        var pendingSpace = false;
        foreach (var c in decomposed)
        {
            if (CharUnicodeInfo.GetUnicodeCategory(c) == UnicodeCategory.NonSpacingMark)
                continue;
            if (char.IsLetterOrDigit(c))
            {
                if (pendingSpace && builder.Length > 0)
                    builder.Append(' ');
                pendingSpace = false;
                builder.Append(char.ToLowerInvariant(c));
            }
            else
            {
                pendingSpace = true;
            }
        }

        return builder.ToString();
    }

    /// <summary>Les mots de la saisie normalisée (au plus <see cref="MaxTokens"/>), vide si elle n'a ni lettre ni chiffre.</summary>
    public static string[] Tokens(string query) =>
        Normalize(query).Split(' ', StringSplitOptions.RemoveEmptyEntries).Take(MaxTokens).ToArray();
}

/// <summary>Supprime de l'index les morceaux que Deezer n'a plus renvoyés depuis la durée de conservation, puis les plus anciens au-delà du plafond.</summary>
public sealed record PurgeSuggestionIndex;

public static class PurgeSuggestionIndexHandler
{
    public static async Task<SuggestionPurgeResult> Handle(
        PurgeSuggestionIndex command, ISuggestionIndex index, IOptionsMonitor<SuggestionIndexOptions> options, ILogger<PurgeSuggestionIndex> logger, CancellationToken ct)
    {
        var settings = options.CurrentValue;
        var result = await index.PurgeAsync(settings.EffectiveRetentionDays(), settings.EffectiveMaxEntries(), ct);
        SuggestionIndexLog.Purged(logger, result.Expired, result.Overflow);
        return result;
    }
}

/// <summary>
/// Tâche <c>catalogue-purge-suggestion-index</c>, chaque nuit à 3 h 15 UTC : la purge de l'index local des suggestions, par la durée puis par le
/// plafond. Une seule étape ; en échec, la tâche échoue et se retente (Hangfire, puis le soir suivant). Pas de signal healthchecks.io : un index
/// qui n'est pas purgé une nuit ne casse rien.
/// </summary>
public sealed class PurgeSuggestionIndexJob(IMessageBus bus) : IScheduledJob
{
    public const string Id = "catalogue-purge-suggestion-index";
    public const string DefaultCron = "15 3 * * *";

    [DisableConcurrentExecution(timeoutInSeconds: 600)]
    [AutomaticRetry(Attempts = 3)]
    public async Task<object?> RunAsync(CancellationToken cancellationToken)
    {
        var result = await bus.InvokeAsync<SuggestionPurgeResult>(new PurgeSuggestionIndex(), cancellationToken);
        // Un dictionnaire : Hangfire n'écrit pas les propriétés à zéro d'un objet.
        return new Dictionary<string, object?> { ["expired"] = result.Expired, ["overflow"] = result.Overflow };
    }
}

/// <summary>Journal de l'index. Jamais le texte saisi par un joueur, jamais un artiste ni un titre (piège 36) : des nombres seulement.</summary>
internal static partial class SuggestionIndexLog
{
    [LoggerMessage(EventId = 1250, Level = LogLevel.Information, Message = "Index des suggestions purgé : {Expired} ligne(s) trop anciennes, {Overflow} au-delà du plafond")]
    public static partial void Purged(ILogger logger, int expired, int overflow);

    [LoggerMessage(EventId = 1251, Level = LogLevel.Warning, Message = "Index des suggestions indisponible ({Operation}), la recherche continue sans lui")]
    public static partial void Unavailable(ILogger logger, Exception exception, string operation);
}
