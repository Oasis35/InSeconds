namespace InSeconds.Infrastructure.RateLimiting;

/// <summary>
/// Un plafond par IP posé sur une route, **en plus** de sa politique (<c>[EnableRateLimiting]</c>, qui ne se pose qu'une fois par route).
/// Les limites par joueur se multiplient avec les invités qu'une IP peut créer : ce plafond borne le total d'une même IP. Les valeurs sont
/// dans <see cref="RateLimitingServiceCollectionExtensions"/>, par nom (<see cref="IpCaps"/>).
/// </summary>
[AttributeUsage(AttributeTargets.Method, AllowMultiple = false)]
public sealed class IpCapAttribute(string name) : Attribute
{
    public string Name { get; } = name;
}

/// <summary>Noms des plafonds par IP, stables.</summary>
public static class IpCaps
{
    /// <summary>
    /// Démarrage d'une partie (Daily ou défi sur playlist) : chaque départ demande les extraits à Deezer, dont le quota est partagé (piège 16). Large :
    /// un réseau d'entreprise ou d'opérateur partage une IP entre beaucoup de joueurs légitimes.
    /// </summary>
    public const string Start = "start-per-ip";

    /// <summary>Les signalements envoyés par mail.</summary>
    public const string Report = "report";
}
