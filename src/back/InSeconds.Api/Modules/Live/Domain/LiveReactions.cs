namespace InSeconds.Api.Modules.Live.Domain;

/// <summary>Les réactions qu'un joueur peut envoyer après sa réponse : des choix fermés, jamais de texte libre.</summary>
public static class LiveReactions
{
    public const string Bravo = "bravo";
    public const string Hard = "hard";
    public const string Love = "love";

    public static IReadOnlyList<string> All { get; } = [Bravo, Hard, Love];
}
