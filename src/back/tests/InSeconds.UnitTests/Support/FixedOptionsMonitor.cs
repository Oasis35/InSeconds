using Microsoft.Extensions.Options;

namespace InSeconds.UnitTests.Support;

/// <summary>Des options qui ne changent pas : de quoi construire un service qui lit un <see cref="IOptionsMonitor{T}"/>.</summary>
public sealed class FixedOptionsMonitor<T>(T value) : IOptionsMonitor<T>
{
    public T CurrentValue { get; } = value;

    public T Get(string? name) => CurrentValue;

    public IDisposable? OnChange(Action<T, string?> listener) => null;
}
