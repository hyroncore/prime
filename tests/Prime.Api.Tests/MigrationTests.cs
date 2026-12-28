using System.Reflection;
using Microsoft.EntityFrameworkCore.Migrations;
using Microsoft.EntityFrameworkCore.Migrations.Operations;
using Prime.Api.Migrations;

namespace Prime.Api.Tests;

public class MigrationTests
{
    [Fact]
    public void TwoPartOffersMigration_ResetsRequisitionDataAndNumberingWithoutBackfill()
    {
        var builder = new MigrationBuilder("Npgsql.EntityFrameworkCore.PostgreSQL");
        var up = typeof(TwoPartOffers).GetMethod(
            "Up",
            BindingFlags.Instance | BindingFlags.NonPublic);
        Assert.NotNull(up);
        up!.Invoke(new TwoPartOffers(), new object[] { builder });

        var reset = Assert.IsType<SqlOperation>(Assert.Single(
            builder.Operations.OfType<SqlOperation>(),
            operation => operation.Sql.Contains("TRUNCATE TABLE", StringComparison.Ordinal)));
        Assert.Contains("\"Notifications\"", reset.Sql);
        Assert.Contains("\"ClientResponseRounds\"", reset.Sql);
        Assert.Contains("\"RequisitionAttachments\"", reset.Sql);
        Assert.Contains("\"RequisitionAuditLogs\"", reset.Sql);
        Assert.Contains("\"PurchaseRequisitions\"", reset.Sql);
        Assert.Contains("\"RequisitionSequences\"", reset.Sql);
        Assert.Contains("RESTART IDENTITY CASCADE", reset.Sql);
        Assert.DoesNotContain("\"Users\"", reset.Sql);
        Assert.DoesNotContain("\"Clients\"", reset.Sql);
        Assert.DoesNotContain("\"Permissions\"", reset.Sql);
        Assert.DoesNotContain("\"RolePermissions\"", reset.Sql);
        Assert.DoesNotContain("\"UserPermissions\"", reset.Sql);
        Assert.DoesNotContain("\"DatabaseBackupRecords\"", reset.Sql);

        Assert.DoesNotContain(
            builder.Operations,
            operation => operation is InsertDataOperation or UpdateDataOperation);

        Assert.DoesNotContain(
            builder.Operations,
            operation => operation is DropForeignKeyOperation or DropIndexOperation or DropColumnOperation);

        var drops = Assert.Single(
            builder.Operations.OfType<SqlOperation>(),
            operation => operation.Sql.Contains("DROP CONSTRAINT IF EXISTS", StringComparison.Ordinal));
        Assert.Contains(
            "DROP CONSTRAINT IF EXISTS \"FK_RequisitionAttachments_ClientResponseRounds_ClientResponseRoundId\"",
            drops.Sql);
        Assert.Contains("DROP INDEX IF EXISTS \"IX_ClientResponseRounds_RecordedById\"", drops.Sql);
        Assert.Contains("DROP COLUMN IF EXISTS \"Status\"", drops.Sql);
    }
}
