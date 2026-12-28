using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql.EntityFrameworkCore.PostgreSQL.Metadata;

#nullable disable

namespace Prime.Api.Migrations
{
    /// <inheritdoc />
    public partial class ConsolidateClientFactory : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "CompanyName",
                table: "Clients",
                type: "text",
                nullable: false,
                defaultValue: "");

            migrationBuilder.AddColumn<string>(
                name: "Email",
                table: "Clients",
                type: "text",
                nullable: true);

            migrationBuilder.AddColumn<bool>(
                name: "IsActive",
                table: "Clients",
                type: "boolean",
                nullable: false,
                defaultValue: true);

            migrationBuilder.DropForeignKey(
                name: "FK_PurchaseRequisitions_Plants_PlantId",
                table: "PurchaseRequisitions");

            migrationBuilder.DropIndex(
                name: "IX_Clients_Code",
                table: "Clients");

            migrationBuilder.DropColumn(
                name: "Code",
                table: "Clients");

            // Convert each plant into a client (factory) owned by its old company.
            // Old companies that have plants are removed after their plants are copied.
            // Old companies without plants are kept as clients so no data is lost.
            migrationBuilder.Sql(
                """
                ALTER TABLE "Clients" ALTER COLUMN "CompanyName" DROP DEFAULT;

                CREATE TEMP TABLE "_PlantClientMap" (
                    "PlantId" integer PRIMARY KEY,
                    "ClientId" integer NOT NULL
                );
                CREATE TEMP TABLE "_ConvertedCompanies" (
                    "CompanyId" integer PRIMARY KEY
                );

                INSERT INTO "_ConvertedCompanies" ("CompanyId")
                SELECT DISTINCT "ClientId" FROM "Plants";

                DO $$
                DECLARE
                    plant_rec RECORD;
                    company_rec RECORD;
                    candidate text;
                    suffix integer;
                    new_id integer;
                BEGIN
                    FOR plant_rec IN
                        SELECT
                            p."Id" AS "PlantId",
                            p."Name" AS "PlantName",
                            c."Name" AS "CompanyName",
                            c."PrimaryContactName",
                            c."PrimaryContactPhone",
                            c."Email" AS "CompanyEmail",
                            c."CreatedAt",
                            c."CreatedByUserId"
                        FROM "Plants" p
                        INNER JOIN "Clients" c ON c."Id" = p."ClientId"
                        ORDER BY p."Id"
                    LOOP
                        candidate := plant_rec."PlantName";
                        suffix := 1;
                        WHILE EXISTS (
                            SELECT 1 FROM "Clients"
                            WHERE "Name" = candidate
                              AND "CompanyName" = plant_rec."CompanyName"
                        )
                        LOOP
                            candidate := plant_rec."PlantName" || ' (' || suffix::text || ')';
                            suffix := suffix + 1;
                        END LOOP;

                        INSERT INTO "Clients" (
                            "Name",
                            "CompanyName",
                            "IsActive",
                            "PrimaryContactName",
                            "PrimaryContactPhone",
                            "Email",
                            "CreatedAt",
                            "CreatedByUserId"
                        )
                        VALUES (
                            candidate,
                            plant_rec."CompanyName",
                            TRUE,
                            plant_rec."PrimaryContactName",
                            plant_rec."PrimaryContactPhone",
                            plant_rec."CompanyEmail",
                            plant_rec."CreatedAt",
                            plant_rec."CreatedByUserId"
                        )
                        RETURNING "Id" INTO new_id;

                        INSERT INTO "_PlantClientMap" ("PlantId", "ClientId")
                        VALUES (plant_rec."PlantId", new_id);
                    END LOOP;

                    FOR company_rec IN
                        SELECT c."Id", c."Name"
                        FROM "Clients" c
                        WHERE NOT EXISTS (
                            SELECT 1 FROM "Plants" p WHERE p."ClientId" = c."Id"
                        )
                        AND NOT EXISTS (
                            SELECT 1 FROM "_PlantClientMap" m WHERE m."ClientId" = c."Id"
                        )
                        ORDER BY c."Id"
                    LOOP
                        candidate := company_rec."Name";
                        suffix := 1;
                        WHILE EXISTS (
                            SELECT 1 FROM "Clients"
                            WHERE "Name" = candidate
                              AND "CompanyName" = company_rec."Name"
                              AND "Id" <> company_rec."Id"
                        )
                        LOOP
                            candidate := company_rec."Name" || ' (' || suffix::text || ')';
                            suffix := suffix + 1;
                        END LOOP;

                        UPDATE "Clients"
                        SET "Name" = candidate,
                            "CompanyName" = company_rec."Name",
                            "IsActive" = TRUE
                        WHERE "Id" = company_rec."Id";
                    END LOOP;
                END $$;

                UPDATE "PurchaseRequisitions" r
                SET "PlantId" = m."ClientId"
                FROM "_PlantClientMap" m
                WHERE r."PlantId" = m."PlantId";

                DELETE FROM "Clients" c
                WHERE c."Id" IN (SELECT "CompanyId" FROM "_ConvertedCompanies")
                  AND NOT EXISTS (
                      SELECT 1 FROM "PurchaseRequisitions" r WHERE r."PlantId" = c."Id"
                  );

                DROP TABLE "_PlantClientMap";
                DROP TABLE "_ConvertedCompanies";
                """);

            migrationBuilder.DropTable(
                name: "Plants");

            migrationBuilder.DropColumn(
                name: "Type",
                table: "Clients");

            migrationBuilder.RenameColumn(
                name: "PlantId",
                table: "PurchaseRequisitions",
                newName: "ClientId");

            migrationBuilder.RenameIndex(
                name: "IX_PurchaseRequisitions_PlantId",
                table: "PurchaseRequisitions",
                newName: "IX_PurchaseRequisitions_ClientId");

            migrationBuilder.CreateIndex(
                name: "IX_Clients_Name_CompanyName",
                table: "Clients",
                columns: new[] { "Name", "CompanyName" },
                unique: true);

            migrationBuilder.AddForeignKey(
                name: "FK_PurchaseRequisitions_Clients_ClientId",
                table: "PurchaseRequisitions",
                column: "ClientId",
                principalTable: "Clients",
                principalColumn: "Id",
                onDelete: ReferentialAction.Restrict);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_PurchaseRequisitions_Clients_ClientId",
                table: "PurchaseRequisitions");

            migrationBuilder.DropIndex(
                name: "IX_Clients_Name_CompanyName",
                table: "Clients");

            migrationBuilder.AddColumn<string>(
                name: "Code",
                table: "Clients",
                type: "character varying(50)",
                maxLength: 50,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "Type",
                table: "Clients",
                type: "character varying(100)",
                maxLength: 100,
                nullable: true);

            migrationBuilder.CreateTable(
                name: "Plants",
                columns: table => new
                {
                    Id = table.Column<int>(type: "integer", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                    ClientId = table.Column<int>(type: "integer", nullable: false),
                    Code = table.Column<string>(type: "text", nullable: false),
                    Name = table.Column<string>(type: "text", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_Plants", x => x.Id);
                    table.ForeignKey(
                        name: "FK_Plants_Clients_ClientId",
                        column: x => x.ClientId,
                        principalTable: "Clients",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "IX_Plants_ClientId",
                table: "Plants",
                column: "ClientId");

            migrationBuilder.CreateIndex(
                name: "IX_Plants_Code",
                table: "Plants",
                column: "Code",
                unique: true);

            // Best-effort reversal: merge factories back into legacy companies
            // (grouped by CompanyName) and create one plant per current client.
            migrationBuilder.Sql(
                """
                CREATE TEMP TABLE "_DownClients" AS
                SELECT "Id", "Name", "CompanyName", "PrimaryContactName", "PrimaryContactPhone", "Email", "IsActive", "CreatedAt", "CreatedByUserId"
                FROM "Clients";

                CREATE TEMP TABLE "_DownCompanyMap" (
                    "CompanyName" text PRIMARY KEY,
                    "CompanyId" integer NOT NULL
                );
                CREATE TEMP TABLE "_DownPlantMap" (
                    "ClientId" integer PRIMARY KEY,
                    "PlantId" integer NOT NULL
                );

                DO $$
                DECLARE
                    company_rec RECORD;
                    client_rec RECORD;
                    new_company_id integer;
                    new_plant_id integer;
                BEGIN
                    FOR company_rec IN
                        SELECT DISTINCT ON ("CompanyName")
                            "CompanyName",
                            "PrimaryContactName",
                            "PrimaryContactPhone",
                            "Email",
                            "CreatedAt"
                        FROM "_DownClients"
                        ORDER BY "CompanyName", "Id"
                    LOOP
                        INSERT INTO "Clients" (
                            "Name",
                            "CompanyName",
                            "IsActive",
                            "PrimaryContactName",
                            "PrimaryContactPhone",
                            "Email",
                            "CreatedAt",
                            "CreatedByUserId",
                            "Code",
                            "Type"
                        )
                        VALUES (
                            company_rec."CompanyName",
                            '',
                            TRUE,
                            company_rec."PrimaryContactName",
                            company_rec."PrimaryContactPhone",
                            company_rec."Email",
                            company_rec."CreatedAt",
                            NULL,
                            'C' || substr(md5(company_rec."CompanyName" || clock_timestamp()::text || random()::text), 1, 16),
                            NULL
                        )
                        RETURNING "Id" INTO new_company_id;

                        INSERT INTO "_DownCompanyMap" ("CompanyName", "CompanyId")
                        VALUES (company_rec."CompanyName", new_company_id);
                    END LOOP;

                    FOR client_rec IN
                        SELECT * FROM "_DownClients" ORDER BY "Id"
                    LOOP
                        INSERT INTO "Plants" ("ClientId", "Code", "Name")
                        VALUES (
                            (SELECT "CompanyId" FROM "_DownCompanyMap" WHERE "CompanyName" = client_rec."CompanyName"),
                            'P' || substr(md5(client_rec."Id"::text || clock_timestamp()::text || random()::text), 1, 16),
                            client_rec."Name"
                        )
                        RETURNING "Id" INTO new_plant_id;

                        INSERT INTO "_DownPlantMap" ("ClientId", "PlantId")
                        VALUES (client_rec."Id", new_plant_id);
                    END LOOP;
                END $$;

                UPDATE "PurchaseRequisitions" r
                SET "ClientId" = m."PlantId"
                FROM "_DownPlantMap" m
                WHERE r."ClientId" = m."ClientId";

                DELETE FROM "Clients" c
                WHERE c."Id" IN (SELECT "Id" FROM "_DownClients");

                DROP TABLE "_DownPlantMap";
                DROP TABLE "_DownCompanyMap";
                DROP TABLE "_DownClients";
                """);

            migrationBuilder.RenameColumn(
                name: "ClientId",
                table: "PurchaseRequisitions",
                newName: "PlantId");

            migrationBuilder.RenameIndex(
                name: "IX_PurchaseRequisitions_ClientId",
                table: "PurchaseRequisitions",
                newName: "IX_PurchaseRequisitions_PlantId");

            migrationBuilder.AlterColumn<string>(
                name: "Code",
                table: "Clients",
                type: "character varying(50)",
                maxLength: 50,
                nullable: false,
                defaultValue: "");

            migrationBuilder.CreateIndex(
                name: "IX_Clients_Code",
                table: "Clients",
                column: "Code",
                unique: true);

            migrationBuilder.DropColumn(
                name: "CompanyName",
                table: "Clients");

            migrationBuilder.DropColumn(
                name: "Email",
                table: "Clients");

            migrationBuilder.DropColumn(
                name: "IsActive",
                table: "Clients");

            migrationBuilder.AddForeignKey(
                name: "FK_PurchaseRequisitions_Plants_PlantId",
                table: "PurchaseRequisitions",
                column: "PlantId",
                principalTable: "Plants",
                principalColumn: "Id",
                onDelete: ReferentialAction.Restrict);
        }
    }
}
