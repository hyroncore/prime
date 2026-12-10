using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql.EntityFrameworkCore.PostgreSQL.Metadata;
using Prime.Api.Data;

#nullable disable

namespace Prime.Api.Migrations;

[DbContext(typeof(PrimeDbContext))]
[Migration("20261210100000_SeparateRequestWorkflowAndClientResponses")]
public class SeparateRequestWorkflowAndClientResponses : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.AddColumn<string>(
            name: "RequestStatus",
            table: "PurchaseRequisitions",
            type: "text",
            nullable: false,
            defaultValue: "Active");
        migrationBuilder.AddColumn<string>(
            name: "ReviewType",
            table: "PurchaseRequisitions",
            type: "character varying(40)",
            maxLength: 40,
            nullable: true);
        migrationBuilder.AddColumn<DateTime>(
            name: "CompletedAt",
            table: "PurchaseRequisitions",
            type: "timestamp with time zone",
            nullable: true);
        migrationBuilder.AddColumn<DateTime>(
            name: "CancelledAt",
            table: "PurchaseRequisitions",
            type: "timestamp with time zone",
            nullable: true);
        migrationBuilder.AlterColumn<string>(
            name: "Status",
            table: "PurchaseRequisitions",
            type: "text",
            nullable: false,
            defaultValue: "Draft",
            oldClrType: typeof(string),
            oldType: "text",
            oldDefaultValue: "NEW");

        migrationBuilder.AddColumn<string>(
            name: "ReviewType",
            table: "RequisitionAuditLogs",
            type: "text",
            nullable: true);
        migrationBuilder.AddColumn<int>(
            name: "ActorUserId",
            table: "RequisitionAuditLogs",
            type: "integer",
            nullable: true);

        migrationBuilder.AddColumn<int>(
            name: "ClientResponseRoundId",
            table: "RequisitionAttachments",
            type: "integer",
            nullable: true);

        migrationBuilder.AddColumn<int>(
            name: "RecipientUserId",
            table: "Notifications",
            type: "integer",
            nullable: true);

        migrationBuilder.CreateTable(
            name: "ClientResponseRounds",
            columns: table => new
            {
                Id = table.Column<int>(type: "integer", nullable: false)
                    .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                RequisitionId = table.Column<int>(type: "integer", nullable: false),
                Status = table.Column<string>(type: "text", nullable: false, defaultValue: "Pending"),
                SubmittedAt = table.Column<DateTime>(
                    type: "timestamp with time zone",
                    nullable: false,
                    defaultValueSql: "CURRENT_TIMESTAMP"),
                SubmittedById = table.Column<int>(type: "integer", nullable: true),
                ResponseDate = table.Column<DateTime>(type: "timestamp with time zone", nullable: true),
                Comments = table.Column<string>(type: "text", nullable: true),
                RecordedById = table.Column<int>(type: "integer", nullable: true)
            },
            constraints: table =>
            {
                table.PrimaryKey("PK_ClientResponseRounds", x => x.Id);
                table.ForeignKey(
                    name: "FK_ClientResponseRounds_PurchaseRequisitions_RequisitionId",
                    column: x => x.RequisitionId,
                    principalTable: "PurchaseRequisitions",
                    principalColumn: "Id",
                    onDelete: ReferentialAction.Cascade);
                table.ForeignKey(
                    name: "FK_ClientResponseRounds_Users_RecordedById",
                    column: x => x.RecordedById,
                    principalTable: "Users",
                    principalColumn: "Id",
                    onDelete: ReferentialAction.SetNull);
                table.ForeignKey(
                    name: "FK_ClientResponseRounds_Users_SubmittedById",
                    column: x => x.SubmittedById,
                    principalTable: "Users",
                    principalColumn: "Id",
                    onDelete: ReferentialAction.SetNull);
            });

        migrationBuilder.CreateIndex(
            name: "IX_PurchaseRequisitions_RequestStatus_Status",
            table: "PurchaseRequisitions",
            columns: new[] { "RequestStatus", "Status" });
        migrationBuilder.CreateIndex(
            name: "IX_RequisitionAuditLogs_ActorUserId",
            table: "RequisitionAuditLogs",
            column: "ActorUserId");
        migrationBuilder.CreateIndex(
            name: "IX_RequisitionAttachments_ClientResponseRoundId",
            table: "RequisitionAttachments",
            column: "ClientResponseRoundId");
        migrationBuilder.CreateIndex(
            name: "IX_Notifications_RecipientUserId",
            table: "Notifications",
            column: "RecipientUserId");
        migrationBuilder.CreateIndex(
            name: "IX_ClientResponseRounds_RequisitionId_SubmittedAt",
            table: "ClientResponseRounds",
            columns: new[] { "RequisitionId", "SubmittedAt" });
        migrationBuilder.CreateIndex(
            name: "IX_ClientResponseRounds_RecordedById",
            table: "ClientResponseRounds",
            column: "RecordedById");
        migrationBuilder.CreateIndex(
            name: "IX_ClientResponseRounds_SubmittedById",
            table: "ClientResponseRounds",
            column: "SubmittedById");

        migrationBuilder.AddForeignKey(
            name: "FK_RequisitionAuditLogs_Users_ActorUserId",
            table: "RequisitionAuditLogs",
            column: "ActorUserId",
            principalTable: "Users",
            principalColumn: "Id",
            onDelete: ReferentialAction.SetNull);
        migrationBuilder.AddForeignKey(
            name: "FK_RequisitionAttachments_ClientResponseRounds_ClientResponseRoundId",
            table: "RequisitionAttachments",
            column: "ClientResponseRoundId",
            principalTable: "ClientResponseRounds",
            principalColumn: "Id",
            onDelete: ReferentialAction.SetNull);
        migrationBuilder.AddForeignKey(
            name: "FK_Notifications_Users_RecipientUserId",
            table: "Notifications",
            column: "RecipientUserId",
            principalTable: "Users",
            principalColumn: "Id",
            onDelete: ReferentialAction.SetNull);

        migrationBuilder.Sql(
            """
            INSERT INTO "ClientResponseRounds"
                ("RequisitionId", "Status", "SubmittedAt", "SubmittedById", "ResponseDate", "RecordedById", "Comments")
            SELECT r."Id", 'Pending', COALESCE(r."SubmittedAt", r."UpdatedAt"), r."SubmittedById", NULL, NULL, NULL
            FROM "PurchaseRequisitions" r
            WHERE r."Status" = 'SUBMITTED';
            """);

        migrationBuilder.Sql(
            """
            INSERT INTO "ClientResponseRounds"
                ("RequisitionId", "Status", "SubmittedAt", "SubmittedById", "ResponseDate", "RecordedById", "Comments")
            SELECT r."Id",
                   CASE r."Status" WHEN 'WON' THEN 'Approved' ELSE 'Rejected' END,
                   COALESCE(r."SubmittedAt", r."CreatedAt"),
                   r."SubmittedById",
                   COALESCE(r."OutcomeRecordedAt", r."UpdatedAt"),
                   r."OutcomeRecordedById",
                   (
                       SELECT a."Notes"
                       FROM "RequisitionAuditLogs" a
                       WHERE a."RequisitionId" = r."Id" AND a."Action" = 'OutcomeRecorded'
                       ORDER BY a."CreatedAt" DESC
                       LIMIT 1
                   )
            FROM "PurchaseRequisitions" r
            WHERE r."Status" IN ('WON', 'LOST');
            """);

        migrationBuilder.Sql(
            """
            INSERT INTO "ClientResponseRounds"
                ("RequisitionId", "Status", "SubmittedAt", "SubmittedById", "ResponseDate", "RecordedById", "Comments")
            SELECT r."Id",
                   CASE outcome."StatusTo" WHEN 'WON' THEN 'Approved' ELSE 'Rejected' END,
                   COALESCE(r."SubmittedAt", r."CreatedAt"),
                   r."SubmittedById",
                   COALESCE(outcome."CreatedAt", r."OutcomeRecordedAt", r."UpdatedAt"),
                   r."OutcomeRecordedById",
                   outcome."Notes"
            FROM "PurchaseRequisitions" r
            JOIN LATERAL (
                SELECT a."StatusTo", a."CreatedAt", a."Notes"
                FROM "RequisitionAuditLogs" a
                WHERE a."RequisitionId" = r."Id"
                  AND a."StatusTo" IN ('WON', 'LOST')
                ORDER BY a."CreatedAt" DESC
                LIMIT 1
            ) outcome ON TRUE
            WHERE r."Status" = 'ARCHIVE';
            """);

        migrationBuilder.Sql(
            """
            UPDATE "PurchaseRequisitions"
            SET "RequestStatus" = CASE
                    WHEN "Status" IN ('WON', 'LOST') THEN 'Completed'
                    WHEN "Status" = 'DECLINED' THEN 'Cancelled'
                    WHEN "Status" = 'ARCHIVE' AND "DeclinedAt" IS NOT NULL AND NOT EXISTS (
                        SELECT 1 FROM "RequisitionAuditLogs" a
                        WHERE a."RequisitionId" = "PurchaseRequisitions"."Id"
                          AND a."StatusTo" IN ('WON', 'LOST')) THEN 'Cancelled'
                    WHEN "Status" = 'ARCHIVE' THEN 'Completed'
                    ELSE 'Active'
                END,
                "CompletedAt" = CASE
                    WHEN "Status" IN ('WON', 'LOST') THEN COALESCE("OutcomeRecordedAt", "UpdatedAt")
                    WHEN "Status" = 'ARCHIVE' AND EXISTS (
                        SELECT 1 FROM "RequisitionAuditLogs" a
                        WHERE a."RequisitionId" = "PurchaseRequisitions"."Id"
                          AND a."StatusTo" IN ('WON', 'LOST')) THEN COALESCE("OutcomeRecordedAt", "UpdatedAt")
                    ELSE NULL
                END,
                "CancelledAt" = CASE
                    WHEN "Status" = 'DECLINED' THEN COALESCE("DeclinedAt", "UpdatedAt")
                    WHEN "Status" = 'ARCHIVE' AND "DeclinedAt" IS NOT NULL AND NOT EXISTS (
                        SELECT 1 FROM "RequisitionAuditLogs" a
                        WHERE a."RequisitionId" = "PurchaseRequisitions"."Id"
                          AND a."StatusTo" IN ('WON', 'LOST')) THEN COALESCE("DeclinedAt", "UpdatedAt")
                    ELSE NULL
                END,
                "ReviewType" = CASE
                    WHEN "Status" = 'REVIEW' THEN 'InitialReview'
                    WHEN "Status" = 'MANAGER_REVIEW' THEN 'RevisedWorkReview'
                    ELSE NULL
                END,
                "Status" = CASE
                    WHEN "Status" = 'NEW' THEN 'Draft'
                    WHEN "Status" = 'REVIEW' THEN 'InReview'
                    WHEN "Status" = 'MANAGER_REVIEW' THEN 'InReview'
                    WHEN "Status" = 'SUBMITTED' THEN 'SentToClient'
                    WHEN "Status" IN ('WON', 'LOST') THEN 'SentToClient'
                    WHEN "Status" = 'ARCHIVE' THEN 'Archived'
                    WHEN "Status" = 'DECLINED' THEN 'InReview'
                    ELSE 'InProgress'
                END;
            """);
    }

    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.Sql(
            """
            UPDATE "PurchaseRequisitions"
            SET "Status" = CASE
                WHEN "Status" = 'Draft' THEN 'NEW'
                WHEN "Status" = 'InReview' AND "RequestStatus" = 'Cancelled' THEN 'DECLINED'
                WHEN "Status" = 'InReview' THEN 'REVIEW'
                WHEN "Status" = 'InProgress' THEN 'PROCESSING'
                WHEN "Status" = 'SentToClient' AND "RequestStatus" = 'Completed' THEN
                    CASE (SELECT c."Status" FROM "ClientResponseRounds" c WHERE c."RequisitionId" = "PurchaseRequisitions"."Id" ORDER BY c."SubmittedAt" DESC LIMIT 1)
                        WHEN 'Approved' THEN 'WON'
                        WHEN 'Rejected' THEN 'LOST'
                        ELSE 'SUBMITTED'
                    END
                WHEN "Status" = 'SentToClient' THEN 'SUBMITTED'
                WHEN "Status" = 'Archived' THEN 'ARCHIVE'
                ELSE 'PROCESSING'
            END;
            """);

        migrationBuilder.DropForeignKey("FK_RequisitionAuditLogs_Users_ActorUserId", "RequisitionAuditLogs");
        migrationBuilder.DropForeignKey("FK_RequisitionAttachments_ClientResponseRounds_ClientResponseRoundId", "RequisitionAttachments");
        migrationBuilder.DropForeignKey("FK_Notifications_Users_RecipientUserId", "Notifications");
        migrationBuilder.DropTable(name: "ClientResponseRounds");
        migrationBuilder.DropIndex("IX_PurchaseRequisitions_RequestStatus_Status", "PurchaseRequisitions");
        migrationBuilder.DropIndex("IX_RequisitionAuditLogs_ActorUserId", "RequisitionAuditLogs");
        migrationBuilder.DropIndex("IX_RequisitionAttachments_ClientResponseRoundId", "RequisitionAttachments");
        migrationBuilder.DropIndex("IX_Notifications_RecipientUserId", "Notifications");
        migrationBuilder.DropColumn("RequestStatus", "PurchaseRequisitions");
        migrationBuilder.DropColumn("ReviewType", "PurchaseRequisitions");
        migrationBuilder.DropColumn("CompletedAt", "PurchaseRequisitions");
        migrationBuilder.DropColumn("CancelledAt", "PurchaseRequisitions");
        migrationBuilder.DropColumn("ReviewType", "RequisitionAuditLogs");
        migrationBuilder.DropColumn("ActorUserId", "RequisitionAuditLogs");
        migrationBuilder.DropColumn("ClientResponseRoundId", "RequisitionAttachments");
        migrationBuilder.DropColumn("RecipientUserId", "Notifications");
        migrationBuilder.AlterColumn<string>(
            name: "Status",
            table: "PurchaseRequisitions",
            type: "text",
            nullable: false,
            defaultValue: "NEW",
            oldClrType: typeof(string),
            oldType: "text",
            oldDefaultValue: "Draft");
    }
}
