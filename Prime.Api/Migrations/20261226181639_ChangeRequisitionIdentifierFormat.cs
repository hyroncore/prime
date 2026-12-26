using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql.EntityFrameworkCore.PostgreSQL.Metadata;

#nullable disable

namespace Prime.Api.Migrations
{
    /// <inheritdoc />
    public partial class ChangeRequisitionIdentifierFormat : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql(
                """
                WITH numbered AS (
                    SELECT "Id",
                           "SectorCode",
                           ROW_NUMBER() OVER (
                               PARTITION BY "SectorCode"
                               ORDER BY "CreatedAt", "Id"
                           ) AS "Sequence"
                    FROM "PurchaseRequisitions"
                )
                UPDATE "PurchaseRequisitions" AS r
                SET "Identifier" = 'S-' || numbered."SectorCode" || '-'
                    || LPAD(numbered."Sequence"::text, 5, '0')
                FROM numbered
                WHERE r."Id" = numbered."Id";
                """);

            migrationBuilder.Sql(
                """
                ALTER TABLE "RequisitionSequences" RENAME TO "RequisitionSequencesLegacy";
                ALTER TABLE "RequisitionSequencesLegacy" DROP CONSTRAINT "PK_RequisitionSequences";
                DROP INDEX "IX_RequisitionSequences_PlantShortCode_SectorCode";
                """);

            migrationBuilder.CreateTable(
                name: "RequisitionSequences",
                columns: table => new
                {
                    Id = table.Column<int>(type: "integer", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                    SectorCode = table.Column<string>(type: "text", nullable: false),
                    CurrentValue = table.Column<int>(type: "integer", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_RequisitionSequences", x => x.Id);
                });

            migrationBuilder.CreateIndex(
                name: "IX_RequisitionSequences_SectorCode",
                table: "RequisitionSequences",
                column: "SectorCode",
                unique: true);

            migrationBuilder.Sql(
                """
                INSERT INTO "RequisitionSequences" ("SectorCode", "CurrentValue")
                SELECT sectors."SectorCode",
                       GREATEST(
                           COALESCE(legacy."MaxValue", 0),
                           COALESCE(counts."RequisitionCount", 0)
                       )
                FROM (
                    SELECT "SectorCode" FROM "PurchaseRequisitions"
                    UNION
                    SELECT "SectorCode" FROM "RequisitionSequencesLegacy"
                ) AS sectors
                LEFT JOIN (
                    SELECT "SectorCode", MAX("CurrentValue") AS "MaxValue"
                    FROM "RequisitionSequencesLegacy"
                    GROUP BY "SectorCode"
                ) AS legacy ON legacy."SectorCode" = sectors."SectorCode"
                LEFT JOIN (
                    SELECT "SectorCode", COUNT(*)::integer AS "RequisitionCount"
                    FROM "PurchaseRequisitions"
                    GROUP BY "SectorCode"
                ) AS counts ON counts."SectorCode" = sectors."SectorCode";
                """);

            migrationBuilder.DropTable(name: "RequisitionSequencesLegacy");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql(
                """
                WITH numbered AS (
                    SELECT r."Id",
                           p."Code" AS "PlantCode",
                           r."SectorCode",
                           ROW_NUMBER() OVER (
                               PARTITION BY p."Code", r."SectorCode"
                               ORDER BY r."CreatedAt", r."Id"
                           ) AS "Sequence"
                    FROM "PurchaseRequisitions" AS r
                    INNER JOIN "Plants" AS p ON p."Id" = r."PlantId"
                )
                UPDATE "PurchaseRequisitions" AS r
                SET "Identifier" = numbered."PlantCode" || '-' || numbered."SectorCode" || '-'
                    || LPAD(UPPER(TO_HEX(numbered."Sequence")), 4, '0')
                FROM numbered
                WHERE r."Id" = numbered."Id";
                """);

            migrationBuilder.Sql(
                """
                ALTER TABLE "RequisitionSequences" RENAME TO "RequisitionSequencesLegacy";
                ALTER TABLE "RequisitionSequencesLegacy" DROP CONSTRAINT "PK_RequisitionSequences";
                DROP INDEX "IX_RequisitionSequences_SectorCode";
                """);

            migrationBuilder.CreateTable(
                name: "RequisitionSequences",
                columns: table => new
                {
                    Id = table.Column<int>(type: "integer", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                    PlantShortCode = table.Column<string>(type: "text", nullable: false),
                    SectorCode = table.Column<string>(type: "text", nullable: false),
                    CurrentValue = table.Column<int>(type: "integer", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_RequisitionSequences", x => x.Id);
                });

            migrationBuilder.CreateIndex(
                name: "IX_RequisitionSequences_PlantShortCode_SectorCode",
                table: "RequisitionSequences",
                columns: new[] { "PlantShortCode", "SectorCode" },
                unique: true);

            migrationBuilder.Sql(
                """
                INSERT INTO "RequisitionSequences" ("PlantShortCode", "SectorCode", "CurrentValue")
                SELECT p."Code", r."SectorCode", COUNT(*)::integer
                FROM "PurchaseRequisitions" AS r
                INNER JOIN "Plants" AS p ON p."Id" = r."PlantId"
                GROUP BY p."Code", r."SectorCode";
                """);

            migrationBuilder.DropTable(name: "RequisitionSequencesLegacy");
        }
    }
}
