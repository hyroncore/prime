using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Prime.Api.Migrations
{
    /// <inheritdoc />
    public partial class PostClientApprovalWorkflow : Migration
    {
        public const string UpSql = """
            UPDATE "PurchaseRequisitions" AS p
            SET "RequestStatus" = 'Archived',
                "ArchivedAt" = COALESCE(p."ArchivedAt", p."UpdatedAt"),
                "Status" = CASE
                    WHEN (
                        SELECT cpr."Status"
                        FROM "ClientPartResponses" AS cpr
                        INNER JOIN "ClientResponseRounds" AS crr ON crr."Id" = cpr."ClientResponseRoundId"
                        WHERE crr."RequisitionId" = p."Id" AND cpr."PartType" = 'Technical'
                        ORDER BY crr."SubmittedAt" DESC, crr."Id" DESC, cpr."Id" DESC
                        LIMIT 1
                    ) = 'Approved'
                    AND (
                        SELECT cpr."Status"
                        FROM "ClientPartResponses" AS cpr
                        INNER JOIN "ClientResponseRounds" AS crr ON crr."Id" = cpr."ClientResponseRoundId"
                        WHERE crr."RequisitionId" = p."Id" AND cpr."PartType" = 'Financial'
                        ORDER BY crr."SubmittedAt" DESC, crr."Id" DESC, cpr."Id" DESC
                        LIMIT 1
                    ) = 'Approved'
                    THEN 'Supplied'
                    ELSE 'SentToClient'
                END
            WHERE p."Status" = 'Archived';

            UPDATE "PurchaseRequisitions" AS p
            SET "Status" = 'Supplied'
            WHERE p."RequestStatus" = 'Completed'
              AND p."Status" = 'SentToClient'
              AND (
                  SELECT cpr."Status"
                  FROM "ClientPartResponses" AS cpr
                  INNER JOIN "ClientResponseRounds" AS crr ON crr."Id" = cpr."ClientResponseRoundId"
                  WHERE crr."RequisitionId" = p."Id" AND cpr."PartType" = 'Technical'
                  ORDER BY crr."SubmittedAt" DESC, crr."Id" DESC, cpr."Id" DESC
                  LIMIT 1
              ) = 'Approved'
              AND (
                  SELECT cpr."Status"
                  FROM "ClientPartResponses" AS cpr
                  INNER JOIN "ClientResponseRounds" AS crr ON crr."Id" = cpr."ClientResponseRoundId"
                  WHERE crr."RequisitionId" = p."Id" AND cpr."PartType" = 'Financial'
                  ORDER BY crr."SubmittedAt" DESC, crr."Id" DESC, cpr."Id" DESC
                  LIMIT 1
              ) = 'Approved';
            """;

        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql(UpSql);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            // Data-only migration: lifecycle/stage inference is intentionally not reversed.
        }
    }
}
