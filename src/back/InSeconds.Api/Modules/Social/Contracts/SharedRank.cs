namespace InSeconds.Api.Modules.Social.Contracts;

/// <summary>La règle de rang d'un classement de groupe, commune à l'écran des groupes et aux modes : les ex æquo partagent un rang (1, 1, 3).</summary>
public static class SharedRank
{
    /// <summary>1 + le nombre de scores strictement meilleurs.</summary>
    public static int Of(int score, IEnumerable<int> all) => 1 + all.Count(other => other > score);
}
