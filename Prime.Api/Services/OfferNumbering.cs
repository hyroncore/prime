using Microsoft.EntityFrameworkCore;
using Prime.Api.Data;
using Prime.Api.Models;

namespace Prime.Api.Services;

public static class OfferNumbering
{
    public const int MaxSequence = 9_999;

    public static string BuildNumber(OfferPartType partType, int year, int sequence)
    {
        var prefix = partType == OfferPartType.Technical ? "OT" : "OF";
        return $"{prefix}-{year:D4}-{sequence:D4}";
    }

    public static string FormatReference(string offerNumber, int offerRevision)
        => offerRevision <= 0
            ? offerNumber
            : $"{offerNumber} rev. {offerRevision:D2}";

    public static string? BuildReferenceList(IEnumerable<ClientPartResponse> responses)
    {
        var references = responses
            .Where(response => !string.IsNullOrWhiteSpace(response.OfferNumber) && response.OfferRevision.HasValue)
            .Select(response => FormatReference(response.OfferNumber!, response.OfferRevision!.Value))
            .ToList();
        return references.Count == 0 ? null : string.Join(" | ", references);
    }

    /// <summary>
    /// Atomically retrieves the next offer sequence for a year using a single
    /// INSERT ... ON CONFLICT DO UPDATE ... RETURNING statement.
    /// </summary>
    public static async Task<int> NextSequenceAsync(PrimeDbContext db, int year)
    {
        var next = await db.Database.CreateExecutionStrategy().ExecuteAsync(async () =>
        {
            var result = await db.Database.SqlQueryRaw<int>(
                @"INSERT INTO ""OfferSequences"" (""Year"", ""CurrentValue"")
                  VALUES ({0}, 1)
                  ON CONFLICT (""Year"")
                  DO UPDATE SET ""CurrentValue"" = ""OfferSequences"".""CurrentValue"" + 1
                  RETURNING ""CurrentValue"" AS ""Value""",
                year)
                .ToListAsync();

            return result[0];
        });

        if (next > MaxSequence)
        {
            throw new InvalidOperationException(
                $"تجاوز حد تسلسل العروض ({MaxSequence:D4}) للسنة {year}");
        }

        return next;
    }
}
