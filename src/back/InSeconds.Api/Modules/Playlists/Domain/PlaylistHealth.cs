namespace InSeconds.Api.Modules.Playlists.Domain;

/// <summary>Ce que l'admin appelle une playlist « en problème » : de quoi la repérer, pas de quoi la réparer.</summary>
public static class PlaylistHealth
{
    /// <summary>
    /// Une playlist disparue chez son service, ou qui garde au moins un titre muet **sans solution** (un muet qui a une version jouable n'en est plus un). Une source
    /// qui n'a pas été revérifiée depuis longtemps n'en est **pas** un : rien ne la revérifie hors des visites de son créateur, l'ancienneté se lit dans la date. Tant que la
    /// recherche des versions jouables avance (<paramref name="searching"/>), ses muets ne sont pas encore « sans solution » : seule une playlist disparue est un problème.
    /// </summary>
    public static bool IsProblem(bool gone, int? silentWithoutSolution, bool searching) => gone || (!searching && silentWithoutSolution is > 0);

    /// <summary>La dernière vérification de la source date de plus de 24 h (information, jamais un problème).</summary>
    public static bool IsStale(PlaylistSourceInfo? info, DateTimeOffset now) => info is not null && !info.Gone && now - info.CheckedAt > RefreshCadence.Absence;
}
