using InSeconds.Api.Infrastructure.Settings;
using InSeconds.Api.Modules.Live.Domain;
using Microsoft.Extensions.Options;

namespace InSeconds.Api.Modules.Live.Application;

/// <summary>
/// Réglages du live, relus à chaud depuis <c>infra.settings</c> (<c>Live:…</c>). Fermé par défaut : seul le staging l'ouvre (<c>appsettings.Staging.json</c>).
/// </summary>
public sealed class LiveOptions
{
    public const string Section = "Live";

    public const int DefaultTrackSeconds = 60;
    public const int DefaultPauseSeconds = 5;
    public const int DefaultAbsenceSeconds = 10;

    /// <summary>Le mode est ouvert (aux testeurs). Fermé : ses routes répondent 404 et le bouton de l'accueil n'apparaît pas.</summary>
    [HotSetting(Group = "live")]
    public bool Enabled { get; set; }

    /// <summary>Le temps pour répondre à un morceau (de 20 à 180 s) ; un morceau déjà parti garde le sien.</summary>
    [HotSetting(Group = "live", Min = 20, Max = 180, Effective = nameof(EffectiveTrackSeconds))]
    public int TrackSeconds { get; set; } = DefaultTrackSeconds;

    /// <summary>Le compte à rebours entre la dernière réponse et le morceau suivant (de 3 à 30 s).</summary>
    [HotSetting(Group = "live", Min = 3, Max = 30, Effective = nameof(EffectivePauseSeconds))]
    public int PauseSeconds { get; set; } = DefaultPauseSeconds;

    /// <summary>Sans signe de vie depuis ce délai, un joueur n'est plus attendu (de 6 à 60 s : le téléphone relit l'état toutes les 2 s).</summary>
    [HotSetting(Group = "live", Min = 6, Max = 60, Effective = nameof(EffectiveAbsenceSeconds))]
    public int AbsenceSeconds { get; set; } = DefaultAbsenceSeconds;

    public int EffectiveTrackSeconds => TrackSeconds is >= 20 and <= 180 ? TrackSeconds : DefaultTrackSeconds;

    public int EffectivePauseSeconds => PauseSeconds is >= 3 and <= 30 ? PauseSeconds : DefaultPauseSeconds;

    public int EffectiveAbsenceSeconds => AbsenceSeconds is >= 6 and <= 60 ? AbsenceSeconds : DefaultAbsenceSeconds;
}

/// <summary>Les réglages du live tels que le jeu les applique, lus à chaque appel (piège 58).</summary>
public sealed class LiveRules(IOptionsMonitor<LiveOptions> options)
{
    public bool Enabled => options.CurrentValue.Enabled;

    public LiveTimings Timings
    {
        get
        {
            var current = options.CurrentValue;
            return new LiveTimings(
                TimeSpan.FromSeconds(current.EffectiveTrackSeconds), TimeSpan.FromSeconds(current.EffectivePauseSeconds), TimeSpan.FromSeconds(current.EffectiveAbsenceSeconds));
        }
    }
}
