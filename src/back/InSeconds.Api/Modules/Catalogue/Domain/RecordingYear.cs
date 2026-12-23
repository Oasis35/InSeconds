namespace InSeconds.Api.Modules.Catalogue.Domain;

/// <summary>Ce qu'on accepte comme année d'un enregistrement.</summary>
public static class RecordingYear
{
    /// <summary>Aucun enregistrement n'est plus ancien : une année inférieure est une erreur de saisie.</summary>
    private const int Oldest = 1900;

    public static bool IsPlausible(int year, DateTimeOffset now) => year >= Oldest && year <= now.Year;
}
