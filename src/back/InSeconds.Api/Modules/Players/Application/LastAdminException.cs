using Microsoft.AspNetCore.Diagnostics;

namespace InSeconds.Api.Modules.Players.Application;

/// <summary>Le dernier admin ne s'efface pas (RGPD compris) : la garde « jamais zéro admin ». Rien n'a été écrit quand elle est levée.</summary>
public sealed class LastAdminException() : Exception("Le dernier admin ne peut pas être effacé.");

/// <summary>Rend <see cref="LastAdminException"/> en 409 <c>players.last_admin</c> (effacement de son propre compte), au format des autres erreurs.</summary>
internal sealed class LastAdminExceptionHandler(IProblemDetailsService problemDetails) : IExceptionHandler
{
    public async ValueTask<bool> TryHandleAsync(HttpContext httpContext, Exception exception, CancellationToken cancellationToken)
    {
        if (exception is not LastAdminException)
            return false;
        var problem = PlayersProblems.LastAdmin();
        httpContext.Response.StatusCode = problem.Status!.Value;
        return await problemDetails.TryWriteAsync(new ProblemDetailsContext { HttpContext = httpContext, ProblemDetails = problem, Exception = exception });
    }
}
