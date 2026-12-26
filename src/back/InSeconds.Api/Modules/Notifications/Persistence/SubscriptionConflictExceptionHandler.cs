using InSeconds.Api.Infrastructure.Persistence;
using Microsoft.AspNetCore.Mvc;

namespace InSeconds.Api.Modules.Notifications.Persistence;

/// <summary>Le même appareil s'abonne deux fois au même moment (deux onglets) : 409 <c>common.conflict</c> au lieu d'un 500, le front réessaiera.</summary>
internal sealed class SubscriptionConflictExceptionHandler(IProblemDetailsService problemDetails)
    : UniqueViolationExceptionHandler(problemDetails, ProblemFor)
{
    internal static ProblemDetails? ProblemFor(Exception exception) =>
        ViolatedConstraint(exception) is PushSubscriptionConfiguration.EndpointIndex or PushSubscriptionConfiguration.DeviceIndex
            ? new ProblemDetails { Status = StatusCodes.Status409Conflict, Title = "Abonnement en cours d'enregistrement." }
            : null;
}
