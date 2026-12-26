using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Prime.Api.Data;

namespace Prime.Api.Services;

public static class RequisitionCodeGenerator
{
    public const int CounterDigits = 5;
    public const int MaxSequence = 99_999;

    /// <summary>
    /// Builds an internal PR identifier: S-{SectorCode}-{5 decimal digits}
    /// e.g. "S-10-00001". Matches /^S-[0-9]{2}-[0-9]{5}$/ within the configured range.
    /// </summary>
    public static string BuildIdentifier(string sectorCode, int sequenceValue)
        => $"S-{sectorCode}-{sequenceValue.ToString($"D{CounterDigits}")}";

    /// <summary>
    /// Atomically retrieves the next decimal sequence for the sector using
    /// a single INSERT ... ON CONFLICT DO UPDATE ... RETURNING statement.
    /// This is safe with EnableRetryOnFailure — no manual transaction needed.
    /// </summary>
    public static async Task<(string Identifier, int Sequence)> NextIdentifierAsync(
        PrimeDbContext db,
        string sectorCode)
    {
        var code = sectorCode.Trim();

        // Atomic upsert: insert row with value=1, or increment existing row's value.
        // Returns the new current_value in a single round-trip.
        var next = await db.Database.CreateExecutionStrategy().ExecuteAsync(async () =>
        {
            var result = await db.Database.SqlQueryRaw<int>(
                @"INSERT INTO ""RequisitionSequences"" (""SectorCode"", ""CurrentValue"")
                  VALUES ({0}, 1)
                  ON CONFLICT (""SectorCode"")
                  DO UPDATE SET ""CurrentValue"" = ""RequisitionSequences"".""CurrentValue"" + 1
                  RETURNING ""CurrentValue"" AS ""Value""",
                code)
                .ToListAsync();

            return result[0];
        });

        if (next > MaxSequence)
        {
            throw new InvalidOperationException(
                $"تجاوز حد التسلسل ({MaxSequence:D5}) للقسم {code}");
        }

        return (BuildIdentifier(code, next), next);
    }
}
