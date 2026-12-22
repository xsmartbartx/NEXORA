import { getTableColumns, getTableName, is } from "drizzle-orm";
import { PgTable } from "drizzle-orm/pg-core";
import { describe, expect, it } from "vitest";
import { schema } from "@nexora/database";
import { ORGANIZATION_TABLES } from "./account-deletion";

describe("ORGANIZATION_TABLES", () => {
  it("lists every table that has an org_id column", () => {
    const withOrg = (Object.values(schema) as unknown[])
      .filter((value): value is PgTable => is(value, PgTable))
      .filter((table) => Object.values(getTableColumns(table)).some((c) => c.name === "org_id"))
      .map((table) => getTableName(table));

    expect(withOrg.length).toBeGreaterThan(20);
    expect(ORGANIZATION_TABLES.map((table) => getTableName(table)).sort()).toEqual(withOrg.sort());
  });
});
