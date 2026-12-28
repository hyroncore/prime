START TRANSACTION;

ALTER TABLE "Clients" ADD "CompanyName" text NOT NULL DEFAULT '';

ALTER TABLE "Clients" ADD "Email" text;

ALTER TABLE "Clients" ADD "IsActive" boolean NOT NULL DEFAULT TRUE;

ALTER TABLE "PurchaseRequisitions" DROP CONSTRAINT "FK_PurchaseRequisitions_Plants_PlantId";

DROP INDEX "IX_Clients_Code";

ALTER TABLE "Clients" DROP COLUMN "Code";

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

DROP TABLE "Plants";

ALTER TABLE "Clients" DROP COLUMN "Type";

ALTER TABLE "PurchaseRequisitions" RENAME COLUMN "PlantId" TO "ClientId";

ALTER INDEX "IX_PurchaseRequisitions_PlantId" RENAME TO "IX_PurchaseRequisitions_ClientId";

CREATE UNIQUE INDEX "IX_Clients_Name_CompanyName" ON "Clients" ("Name", "CompanyName");

ALTER TABLE "PurchaseRequisitions" ADD CONSTRAINT "FK_PurchaseRequisitions_Clients_ClientId" FOREIGN KEY ("ClientId") REFERENCES "Clients" ("Id") ON DELETE RESTRICT;

INSERT INTO "__EFMigrationsHistory" ("MigrationId", "ProductVersion")
VALUES ('20261228041902_ConsolidateClientFactory', '8.0.11');

COMMIT;

