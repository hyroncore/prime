using System;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql.EntityFrameworkCore.PostgreSQL.Metadata;

#nullable disable

namespace Prime.Api.Migrations
{
    /// <inheritdoc />
    public partial class AddOfferTypesAndPartResponses : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "PartType",
                table: "RequisitionAttachments",
                type: "character varying(20)",
                maxLength: 20,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "OfferType",
                table: "PurchaseRequisitions",
                type: "character varying(20)",
                maxLength: 20,
                nullable: true);

            migrationBuilder.CreateTable(
                name: "ClientPartResponses",
                columns: table => new
                {
                    Id = table.Column<int>(type: "integer", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                    ClientResponseRoundId = table.Column<int>(type: "integer", nullable: false),
                    PartType = table.Column<string>(type: "character varying(20)", maxLength: 20, nullable: false),
                    Status = table.Column<string>(type: "text", nullable: false, defaultValue: "Pending"),
                    SubmissionNotes = table.Column<string>(type: "text", nullable: true),
                    ResponseDate = table.Column<DateTime>(type: "timestamp with time zone", nullable: true),
                    Comments = table.Column<string>(type: "text", nullable: true),
                    RecordedById = table.Column<int>(type: "integer", nullable: true),
                    RecordedAt = table.Column<DateTime>(type: "timestamp with time zone", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_ClientPartResponses", x => x.Id);
                    table.ForeignKey(
                        name: "FK_ClientPartResponses_ClientResponseRounds_ClientResponseRoun~",
                        column: x => x.ClientResponseRoundId,
                        principalTable: "ClientResponseRounds",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "FK_ClientPartResponses_Users_RecordedById",
                        column: x => x.RecordedById,
                        principalTable: "Users",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.SetNull);
                });

            migrationBuilder.CreateIndex(
                name: "IX_ClientPartResponses_ClientResponseRoundId_PartType",
                table: "ClientPartResponses",
                columns: new[] { "ClientResponseRoundId", "PartType" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_ClientPartResponses_RecordedById",
                table: "ClientPartResponses",
                column: "RecordedById");

            migrationBuilder.CreateIndex(
                name: "IX_ClientPartResponses_Status",
                table: "ClientPartResponses",
                column: "Status");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "ClientPartResponses");

            migrationBuilder.DropColumn(
                name: "PartType",
                table: "RequisitionAttachments");

            migrationBuilder.DropColumn(
                name: "OfferType",
                table: "PurchaseRequisitions");
        }
    }
}
