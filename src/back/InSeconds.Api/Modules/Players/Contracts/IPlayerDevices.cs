namespace InSeconds.Api.Modules.Players.Contracts;

/// <summary>Un appareil encore connecté.</summary>
/// <param name="Label">Libellé grossier (« Chrome · Android »), comme dans la liste des appareils du profil.</param>
public sealed record ActiveDevice(int DeviceSessionId, Guid PlayerId, string? Label);

/// <summary>Les appareils connectés, pour les modules qui gardent quelque chose par appareil.</summary>
public interface IPlayerDevices
{
    /// <summary>Parmi ces appareils, ceux qui le sont encore : ni révoqués, ni supprimés.</summary>
    Task<IReadOnlyList<ActiveDevice>> ListActiveAsync(IReadOnlyCollection<int> deviceSessionIds, CancellationToken ct);
}
