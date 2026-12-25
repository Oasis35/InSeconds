using System.Buffers.Text;
using System.Security.Cryptography;
using InSeconds.Api.Modules.Notifications.Domain;
using Microsoft.AspNetCore.DataProtection;

namespace InSeconds.Api.Modules.Notifications.Application;

/// <summary>Les deux clés en base64url, comme le navigateur et la bibliothèque d'envoi les attendent.</summary>
public sealed record VapidSecrets(string PublicKey, string PrivateKey);

/// <summary>La paire de clés de la base : créée à la première demande, clé privée chiffrée par Data Protection.</summary>
public sealed class VapidKeys(IDataProtectionProvider dataProtection, TimeProvider time)
{
    private readonly IDataProtector _protector = dataProtection.CreateProtector("InSeconds.Notifications.Vapid");

    public async Task<VapidSecrets> GetAsync(INotificationStore store, CancellationToken ct)
    {
        var pair = await store.FindVapidKeyPairAsync(ct) ?? await store.KeepVapidKeyPairAsync(Generate(), ct);
        return new VapidSecrets(pair.PublicKey, _protector.Unprotect(pair.ProtectedPrivateKey));
    }

    private VapidKeyPair Generate()
    {
        using var key = ECDsa.Create(ECCurve.NamedCurves.nistP256);
        var parameters = key.ExportParameters(includePrivateParameters: true);
        // Point non compressé : 0x04, X, Y (65 octets).
        byte[] publicKey = [0x04, .. parameters.Q.X!, .. parameters.Q.Y!];
        return new VapidKeyPair(Base64Url.EncodeToString(publicKey), _protector.Protect(Base64Url.EncodeToString(parameters.D!)), time.GetUtcNow());
    }
}
