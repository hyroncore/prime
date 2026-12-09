using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql.EntityFrameworkCore.PostgreSQL.Metadata;
using Prime.Api.Data;

#nullable disable

namespace Prime.Api.Migrations;

[DbContext(typeof(PrimeDbContext))]
[Migration("20261209140000_AddDatabaseBackupRecords")]
public class AddDatabaseBackupRecords : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.CreateTable(
            name: "DatabaseBackupRecords",
            columns: table => new
            {
                Id = table.Column<int>(type: "integer", nullable: false)
                    .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                CreatedAt = table.Column<DateTime>(
                    type: "timestamp with time zone",
                    nullable: false,
                    defaultValueSql: "CURRENT_TIMESTAMP"),
                CreatedById = table.Column<int>(type: "integer", nullable: true),
                Notes = table.Column<string>(type: "text", nullable: false),
                FileSize = table.Column<long>(type: "bigint", nullable: false)
            },
            constraints: table =>
            {
                table.PrimaryKey("PK_DatabaseBackupRecords", x => x.Id);
                table.ForeignKey(
                    name: "FK_DatabaseBackupRecords_Users_CreatedById",
                    column: x => x.CreatedById,
                    principalTable: "Users",
                    principalColumn: "Id",
                    onDelete: ReferentialAction.SetNull);
            });

        migrationBuilder.CreateIndex(
            name: "IX_DatabaseBackupRecords_CreatedAt",
            table: "DatabaseBackupRecords",
            column: "CreatedAt");

        migrationBuilder.CreateIndex(
            name: "IX_DatabaseBackupRecords_CreatedById",
            table: "DatabaseBackupRecords",
            column: "CreatedById");
    }

    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropTable(name: "DatabaseBackupRecords");
    }
}
