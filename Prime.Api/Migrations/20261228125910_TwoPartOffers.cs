using System;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql.EntityFrameworkCore.PostgreSQL.Metadata;

#nullable disable

namespace Prime.Api.Migrations
{
    /// <inheritdoc />
    public partial class TwoPartOffers : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            // Destructive test-data reset: requisitions and their dependents cannot be
            // backfilled into the two-part offer model. Users, clients, permissions,
            // settings and backup history are preserved.
            migrationBuilder.Sql(
                "TRUNCATE TABLE \"Notifications\", \"ClientResponseRounds\", " +
                "\"RequisitionAttachments\", \"RequisitionAuditLogs\", " +
                "\"PurchaseRequisitions\", \"RequisitionSequences\" " +
                "RESTART IDENTITY CASCADE;");

            migrationBuilder.DropForeignKey(
                name: "FK_ClientResponseRounds_Users_RecordedById",
                table: "ClientResponseRounds");

            migrationBuilder.DropForeignKey(
                name: "FK_PurchaseRequisitions_Users_ApprovedById",
                table: "PurchaseRequisitions");

            migrationBuilder.DropForeignKey(
                name: "FK_PurchaseRequisitions_Users_DeclinedById",
                table: "PurchaseRequisitions");

            migrationBuilder.DropForeignKey(
                name: "FK_PurchaseRequisitions_Users_OutcomeRecordedById",
                table: "PurchaseRequisitions");

            migrationBuilder.DropForeignKey(
                name: "FK_PurchaseRequisitions_Users_ProcessedById",
                table: "PurchaseRequisitions");

            migrationBuilder.DropForeignKey(
                name: "FK_PurchaseRequisitions_Users_RevisedById",
                table: "PurchaseRequisitions");

            migrationBuilder.DropForeignKey(
                name: "FK_PurchaseRequisitions_Users_SubmittedById",
                table: "PurchaseRequisitions");

            migrationBuilder.DropForeignKey(
                name: "FK_RequisitionAttachments_ClientResponseRounds_ClientResponseR~",
                table: "RequisitionAttachments");

            migrationBuilder.DropIndex(
                name: "IX_PurchaseRequisitions_ApprovedById",
                table: "PurchaseRequisitions");

            migrationBuilder.DropIndex(
                name: "IX_PurchaseRequisitions_DeclinedById",
                table: "PurchaseRequisitions");

            migrationBuilder.DropIndex(
                name: "IX_PurchaseRequisitions_OutcomeRecordedById",
                table: "PurchaseRequisitions");

            migrationBuilder.DropIndex(
                name: "IX_PurchaseRequisitions_ProcessedById",
                table: "PurchaseRequisitions");

            migrationBuilder.DropIndex(
                name: "IX_PurchaseRequisitions_RequestStatus_Status",
                table: "PurchaseRequisitions");

            migrationBuilder.DropIndex(
                name: "IX_PurchaseRequisitions_RevisedById",
                table: "PurchaseRequisitions");

            migrationBuilder.DropIndex(
                name: "IX_ClientResponseRounds_RecordedById",
                table: "ClientResponseRounds");

            migrationBuilder.DropColumn(
                name: "ApprovedById",
                table: "PurchaseRequisitions");

            migrationBuilder.DropColumn(
                name: "CancelledAt",
                table: "PurchaseRequisitions");

            migrationBuilder.DropColumn(
                name: "CompletedAt",
                table: "PurchaseRequisitions");

            migrationBuilder.DropColumn(
                name: "DeclinedAt",
                table: "PurchaseRequisitions");

            migrationBuilder.DropColumn(
                name: "DeclinedById",
                table: "PurchaseRequisitions");

            migrationBuilder.DropColumn(
                name: "InternalApprovedAt",
                table: "PurchaseRequisitions");

            migrationBuilder.DropColumn(
                name: "IsInternallyApproved",
                table: "PurchaseRequisitions");

            migrationBuilder.DropColumn(
                name: "OutcomeRecordedAt",
                table: "PurchaseRequisitions");

            migrationBuilder.DropColumn(
                name: "OutcomeRecordedById",
                table: "PurchaseRequisitions");

            migrationBuilder.DropColumn(
                name: "ProcessedAt",
                table: "PurchaseRequisitions");

            migrationBuilder.DropColumn(
                name: "ProcessedById",
                table: "PurchaseRequisitions");

            migrationBuilder.DropColumn(
                name: "ReviewType",
                table: "PurchaseRequisitions");

            migrationBuilder.DropColumn(
                name: "RevisedAt",
                table: "PurchaseRequisitions");

            migrationBuilder.DropColumn(
                name: "RevisedById",
                table: "PurchaseRequisitions");

            migrationBuilder.DropColumn(
                name: "RevisionNotes",
                table: "PurchaseRequisitions");

            migrationBuilder.DropColumn(
                name: "Status",
                table: "PurchaseRequisitions");

            migrationBuilder.DropColumn(
                name: "RecordedById",
                table: "ClientResponseRounds");

            migrationBuilder.DropColumn(
                name: "ResponseDate",
                table: "ClientResponseRounds");

            migrationBuilder.DropColumn(
                name: "Status",
                table: "ClientResponseRounds");

            migrationBuilder.RenameColumn(
                name: "ClientResponseRoundId",
                table: "RequisitionAttachments",
                newName: "ClientPartResponseId");

            migrationBuilder.RenameIndex(
                name: "IX_RequisitionAttachments_ClientResponseRoundId",
                table: "RequisitionAttachments",
                newName: "IX_RequisitionAttachments_ClientPartResponseId");

            migrationBuilder.RenameColumn(
                name: "SubmittedById",
                table: "PurchaseRequisitions",
                newName: "EndedById");

            migrationBuilder.RenameColumn(
                name: "SubmittedAt",
                table: "PurchaseRequisitions",
                newName: "EndedAt");

            migrationBuilder.RenameIndex(
                name: "IX_PurchaseRequisitions_SubmittedById",
                table: "PurchaseRequisitions",
                newName: "IX_PurchaseRequisitions_EndedById");

            migrationBuilder.RenameColumn(
                name: "Comments",
                table: "ClientResponseRounds",
                newName: "Notes");

            migrationBuilder.AddColumn<int>(
                name: "OfferPartVersionId",
                table: "RequisitionAttachments",
                type: "integer",
                nullable: false,
                defaultValue: 0);

            migrationBuilder.AddColumn<string>(
                name: "EndReason",
                table: "PurchaseRequisitions",
                type: "character varying(30)",
                maxLength: 30,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "OfferMode",
                table: "PurchaseRequisitions",
                type: "character varying(20)",
                maxLength: 20,
                nullable: true);

            migrationBuilder.CreateTable(
                name: "OfferParts",
                columns: table => new
                {
                    Id = table.Column<int>(type: "integer", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                    RequisitionId = table.Column<int>(type: "integer", nullable: false),
                    PartType = table.Column<string>(type: "character varying(20)", maxLength: 20, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_OfferParts", x => x.Id);
                    table.ForeignKey(
                        name: "FK_OfferParts_PurchaseRequisitions_RequisitionId",
                        column: x => x.RequisitionId,
                        principalTable: "PurchaseRequisitions",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "OfferPartVersions",
                columns: table => new
                {
                    Id = table.Column<int>(type: "integer", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                    OfferPartId = table.Column<int>(type: "integer", nullable: false),
                    VersionNumber = table.Column<int>(type: "integer", nullable: false),
                    ChangeNote = table.Column<string>(type: "text", nullable: true),
                    WorkflowStatus = table.Column<string>(type: "text", nullable: false, defaultValue: "Draft"),
                    ReviewReason = table.Column<string>(type: "character varying(40)", maxLength: 40, nullable: true),
                    SubmittedAt = table.Column<DateTime>(type: "timestamp with time zone", nullable: true),
                    SubmittedById = table.Column<int>(type: "integer", nullable: true),
                    SubmittedNotes = table.Column<string>(type: "text", nullable: true),
                    ReviewedAt = table.Column<DateTime>(type: "timestamp with time zone", nullable: true),
                    ReviewedById = table.Column<int>(type: "integer", nullable: true),
                    ReviewNotes = table.Column<string>(type: "text", nullable: true),
                    NeedsReviewAt = table.Column<DateTime>(type: "timestamp with time zone", nullable: true),
                    CreatedAt = table.Column<DateTime>(type: "timestamp with time zone", nullable: false, defaultValueSql: "CURRENT_TIMESTAMP"),
                    UpdatedAt = table.Column<DateTime>(type: "timestamp with time zone", nullable: false, defaultValueSql: "CURRENT_TIMESTAMP")
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_OfferPartVersions", x => x.Id);
                    table.ForeignKey(
                        name: "FK_OfferPartVersions_OfferParts_OfferPartId",
                        column: x => x.OfferPartId,
                        principalTable: "OfferParts",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "FK_OfferPartVersions_Users_ReviewedById",
                        column: x => x.ReviewedById,
                        principalTable: "Users",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.SetNull);
                    table.ForeignKey(
                        name: "FK_OfferPartVersions_Users_SubmittedById",
                        column: x => x.SubmittedById,
                        principalTable: "Users",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.SetNull);
                });

            migrationBuilder.CreateTable(
                name: "ClientPartResponses",
                columns: table => new
                {
                    Id = table.Column<int>(type: "integer", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                    ClientResponseRoundId = table.Column<int>(type: "integer", nullable: false),
                    OfferPartVersionId = table.Column<int>(type: "integer", nullable: false),
                    Status = table.Column<string>(type: "text", nullable: false, defaultValue: "Pending"),
                    PreviousWorkflowStatus = table.Column<string>(type: "text", nullable: true),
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
                        name: "FK_ClientPartResponses_OfferPartVersions_OfferPartVersionId",
                        column: x => x.OfferPartVersionId,
                        principalTable: "OfferPartVersions",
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
                name: "IX_RequisitionAttachments_OfferPartVersionId",
                table: "RequisitionAttachments",
                column: "OfferPartVersionId");

            migrationBuilder.CreateIndex(
                name: "IX_PurchaseRequisitions_RequestStatus_OfferMode",
                table: "PurchaseRequisitions",
                columns: new[] { "RequestStatus", "OfferMode" });

            migrationBuilder.CreateIndex(
                name: "IX_ClientPartResponses_ClientResponseRoundId",
                table: "ClientPartResponses",
                column: "ClientResponseRoundId");

            migrationBuilder.CreateIndex(
                name: "IX_ClientPartResponses_OfferPartVersionId",
                table: "ClientPartResponses",
                column: "OfferPartVersionId");

            migrationBuilder.CreateIndex(
                name: "IX_ClientPartResponses_RecordedById",
                table: "ClientPartResponses",
                column: "RecordedById");

            migrationBuilder.CreateIndex(
                name: "IX_ClientPartResponses_Status",
                table: "ClientPartResponses",
                column: "Status");

            migrationBuilder.CreateIndex(
                name: "IX_OfferParts_RequisitionId_PartType",
                table: "OfferParts",
                columns: new[] { "RequisitionId", "PartType" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_OfferPartVersions_OfferPartId_VersionNumber",
                table: "OfferPartVersions",
                columns: new[] { "OfferPartId", "VersionNumber" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_OfferPartVersions_ReviewedById",
                table: "OfferPartVersions",
                column: "ReviewedById");

            migrationBuilder.CreateIndex(
                name: "IX_OfferPartVersions_SubmittedById",
                table: "OfferPartVersions",
                column: "SubmittedById");

            migrationBuilder.CreateIndex(
                name: "IX_OfferPartVersions_WorkflowStatus",
                table: "OfferPartVersions",
                column: "WorkflowStatus");

            migrationBuilder.AddForeignKey(
                name: "FK_PurchaseRequisitions_Users_EndedById",
                table: "PurchaseRequisitions",
                column: "EndedById",
                principalTable: "Users",
                principalColumn: "Id",
                onDelete: ReferentialAction.SetNull);

            migrationBuilder.AddForeignKey(
                name: "FK_RequisitionAttachments_ClientPartResponses_ClientPartRespon~",
                table: "RequisitionAttachments",
                column: "ClientPartResponseId",
                principalTable: "ClientPartResponses",
                principalColumn: "Id",
                onDelete: ReferentialAction.SetNull);

            migrationBuilder.AddForeignKey(
                name: "FK_RequisitionAttachments_OfferPartVersions_OfferPartVersionId",
                table: "RequisitionAttachments",
                column: "OfferPartVersionId",
                principalTable: "OfferPartVersions",
                principalColumn: "Id",
                onDelete: ReferentialAction.Cascade);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_PurchaseRequisitions_Users_EndedById",
                table: "PurchaseRequisitions");

            migrationBuilder.DropForeignKey(
                name: "FK_RequisitionAttachments_ClientPartResponses_ClientPartRespon~",
                table: "RequisitionAttachments");

            migrationBuilder.DropForeignKey(
                name: "FK_RequisitionAttachments_OfferPartVersions_OfferPartVersionId",
                table: "RequisitionAttachments");

            migrationBuilder.DropTable(
                name: "ClientPartResponses");

            migrationBuilder.DropTable(
                name: "OfferPartVersions");

            migrationBuilder.DropTable(
                name: "OfferParts");

            migrationBuilder.DropIndex(
                name: "IX_RequisitionAttachments_OfferPartVersionId",
                table: "RequisitionAttachments");

            migrationBuilder.DropIndex(
                name: "IX_PurchaseRequisitions_RequestStatus_OfferMode",
                table: "PurchaseRequisitions");

            migrationBuilder.DropColumn(
                name: "OfferPartVersionId",
                table: "RequisitionAttachments");

            migrationBuilder.DropColumn(
                name: "EndReason",
                table: "PurchaseRequisitions");

            migrationBuilder.DropColumn(
                name: "OfferMode",
                table: "PurchaseRequisitions");

            migrationBuilder.RenameColumn(
                name: "ClientPartResponseId",
                table: "RequisitionAttachments",
                newName: "ClientResponseRoundId");

            migrationBuilder.RenameIndex(
                name: "IX_RequisitionAttachments_ClientPartResponseId",
                table: "RequisitionAttachments",
                newName: "IX_RequisitionAttachments_ClientResponseRoundId");

            migrationBuilder.RenameColumn(
                name: "EndedById",
                table: "PurchaseRequisitions",
                newName: "SubmittedById");

            migrationBuilder.RenameColumn(
                name: "EndedAt",
                table: "PurchaseRequisitions",
                newName: "SubmittedAt");

            migrationBuilder.RenameIndex(
                name: "IX_PurchaseRequisitions_EndedById",
                table: "PurchaseRequisitions",
                newName: "IX_PurchaseRequisitions_SubmittedById");

            migrationBuilder.RenameColumn(
                name: "Notes",
                table: "ClientResponseRounds",
                newName: "Comments");

            migrationBuilder.AddColumn<int>(
                name: "ApprovedById",
                table: "PurchaseRequisitions",
                type: "integer",
                nullable: true);

            migrationBuilder.AddColumn<DateTime>(
                name: "CancelledAt",
                table: "PurchaseRequisitions",
                type: "timestamp with time zone",
                nullable: true);

            migrationBuilder.AddColumn<DateTime>(
                name: "CompletedAt",
                table: "PurchaseRequisitions",
                type: "timestamp with time zone",
                nullable: true);

            migrationBuilder.AddColumn<DateTime>(
                name: "DeclinedAt",
                table: "PurchaseRequisitions",
                type: "timestamp with time zone",
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "DeclinedById",
                table: "PurchaseRequisitions",
                type: "integer",
                nullable: true);

            migrationBuilder.AddColumn<DateTime>(
                name: "InternalApprovedAt",
                table: "PurchaseRequisitions",
                type: "timestamp with time zone",
                nullable: true);

            migrationBuilder.AddColumn<bool>(
                name: "IsInternallyApproved",
                table: "PurchaseRequisitions",
                type: "boolean",
                nullable: false,
                defaultValue: false);

            migrationBuilder.AddColumn<DateTime>(
                name: "OutcomeRecordedAt",
                table: "PurchaseRequisitions",
                type: "timestamp with time zone",
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "OutcomeRecordedById",
                table: "PurchaseRequisitions",
                type: "integer",
                nullable: true);

            migrationBuilder.AddColumn<DateTime>(
                name: "ProcessedAt",
                table: "PurchaseRequisitions",
                type: "timestamp with time zone",
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "ProcessedById",
                table: "PurchaseRequisitions",
                type: "integer",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "ReviewType",
                table: "PurchaseRequisitions",
                type: "character varying(40)",
                maxLength: 40,
                nullable: true);

            migrationBuilder.AddColumn<DateTime>(
                name: "RevisedAt",
                table: "PurchaseRequisitions",
                type: "timestamp with time zone",
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "RevisedById",
                table: "PurchaseRequisitions",
                type: "integer",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "RevisionNotes",
                table: "PurchaseRequisitions",
                type: "text",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "Status",
                table: "PurchaseRequisitions",
                type: "text",
                nullable: false,
                defaultValue: "Draft");

            migrationBuilder.AddColumn<int>(
                name: "RecordedById",
                table: "ClientResponseRounds",
                type: "integer",
                nullable: true);

            migrationBuilder.AddColumn<DateTime>(
                name: "ResponseDate",
                table: "ClientResponseRounds",
                type: "timestamp with time zone",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "Status",
                table: "ClientResponseRounds",
                type: "text",
                nullable: false,
                defaultValue: "");

            migrationBuilder.CreateIndex(
                name: "IX_PurchaseRequisitions_ApprovedById",
                table: "PurchaseRequisitions",
                column: "ApprovedById");

            migrationBuilder.CreateIndex(
                name: "IX_PurchaseRequisitions_DeclinedById",
                table: "PurchaseRequisitions",
                column: "DeclinedById");

            migrationBuilder.CreateIndex(
                name: "IX_PurchaseRequisitions_OutcomeRecordedById",
                table: "PurchaseRequisitions",
                column: "OutcomeRecordedById");

            migrationBuilder.CreateIndex(
                name: "IX_PurchaseRequisitions_ProcessedById",
                table: "PurchaseRequisitions",
                column: "ProcessedById");

            migrationBuilder.CreateIndex(
                name: "IX_PurchaseRequisitions_RequestStatus_Status",
                table: "PurchaseRequisitions",
                columns: new[] { "RequestStatus", "Status" });

            migrationBuilder.CreateIndex(
                name: "IX_PurchaseRequisitions_RevisedById",
                table: "PurchaseRequisitions",
                column: "RevisedById");

            migrationBuilder.CreateIndex(
                name: "IX_ClientResponseRounds_RecordedById",
                table: "ClientResponseRounds",
                column: "RecordedById");

            migrationBuilder.AddForeignKey(
                name: "FK_ClientResponseRounds_Users_RecordedById",
                table: "ClientResponseRounds",
                column: "RecordedById",
                principalTable: "Users",
                principalColumn: "Id",
                onDelete: ReferentialAction.SetNull);

            migrationBuilder.AddForeignKey(
                name: "FK_PurchaseRequisitions_Users_ApprovedById",
                table: "PurchaseRequisitions",
                column: "ApprovedById",
                principalTable: "Users",
                principalColumn: "Id",
                onDelete: ReferentialAction.SetNull);

            migrationBuilder.AddForeignKey(
                name: "FK_PurchaseRequisitions_Users_DeclinedById",
                table: "PurchaseRequisitions",
                column: "DeclinedById",
                principalTable: "Users",
                principalColumn: "Id",
                onDelete: ReferentialAction.SetNull);

            migrationBuilder.AddForeignKey(
                name: "FK_PurchaseRequisitions_Users_OutcomeRecordedById",
                table: "PurchaseRequisitions",
                column: "OutcomeRecordedById",
                principalTable: "Users",
                principalColumn: "Id",
                onDelete: ReferentialAction.SetNull);

            migrationBuilder.AddForeignKey(
                name: "FK_PurchaseRequisitions_Users_ProcessedById",
                table: "PurchaseRequisitions",
                column: "ProcessedById",
                principalTable: "Users",
                principalColumn: "Id",
                onDelete: ReferentialAction.SetNull);

            migrationBuilder.AddForeignKey(
                name: "FK_PurchaseRequisitions_Users_RevisedById",
                table: "PurchaseRequisitions",
                column: "RevisedById",
                principalTable: "Users",
                principalColumn: "Id",
                onDelete: ReferentialAction.SetNull);

            migrationBuilder.AddForeignKey(
                name: "FK_PurchaseRequisitions_Users_SubmittedById",
                table: "PurchaseRequisitions",
                column: "SubmittedById",
                principalTable: "Users",
                principalColumn: "Id",
                onDelete: ReferentialAction.SetNull);

            migrationBuilder.AddForeignKey(
                name: "FK_RequisitionAttachments_ClientResponseRounds_ClientResponseR~",
                table: "RequisitionAttachments",
                column: "ClientResponseRoundId",
                principalTable: "ClientResponseRounds",
                principalColumn: "Id",
                onDelete: ReferentialAction.SetNull);
        }
    }
}
