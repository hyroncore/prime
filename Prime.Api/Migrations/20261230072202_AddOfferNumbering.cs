using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql.EntityFrameworkCore.PostgreSQL.Metadata;

#nullable disable

namespace Prime.Api.Migrations
{
    /// <inheritdoc />
    public partial class AddOfferNumbering : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "OfferReference",
                table: "RequisitionAuditLogs",
                type: "character varying(100)",
                maxLength: 100,
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "OfferSequenceValue",
                table: "PurchaseRequisitions",
                type: "integer",
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "OfferSequenceYear",
                table: "PurchaseRequisitions",
                type: "integer",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "OfferNumber",
                table: "ClientPartResponses",
                type: "character varying(20)",
                maxLength: 20,
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "OfferRevision",
                table: "ClientPartResponses",
                type: "integer",
                nullable: true);

            migrationBuilder.CreateTable(
                name: "OfferSequences",
                columns: table => new
                {
                    Id = table.Column<int>(type: "integer", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                    Year = table.Column<int>(type: "integer", nullable: false),
                    CurrentValue = table.Column<int>(type: "integer", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_OfferSequences", x => x.Id);
                });

            migrationBuilder.CreateIndex(
                name: "IX_PurchaseRequisitions_OfferSequenceYear_OfferSequenceValue",
                table: "PurchaseRequisitions",
                columns: new[] { "OfferSequenceYear", "OfferSequenceValue" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_ClientPartResponses_OfferNumber_OfferRevision",
                table: "ClientPartResponses",
                columns: new[] { "OfferNumber", "OfferRevision" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_OfferSequences_Year",
                table: "OfferSequences",
                column: "Year",
                unique: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "OfferSequences");

            migrationBuilder.DropIndex(
                name: "IX_PurchaseRequisitions_OfferSequenceYear_OfferSequenceValue",
                table: "PurchaseRequisitions");

            migrationBuilder.DropIndex(
                name: "IX_ClientPartResponses_OfferNumber_OfferRevision",
                table: "ClientPartResponses");

            migrationBuilder.DropColumn(
                name: "OfferReference",
                table: "RequisitionAuditLogs");

            migrationBuilder.DropColumn(
                name: "OfferSequenceValue",
                table: "PurchaseRequisitions");

            migrationBuilder.DropColumn(
                name: "OfferSequenceYear",
                table: "PurchaseRequisitions");

            migrationBuilder.DropColumn(
                name: "OfferNumber",
                table: "ClientPartResponses");

            migrationBuilder.DropColumn(
                name: "OfferRevision",
                table: "ClientPartResponses");
        }
    }
}
