/// <reference types="vite/client" />

import { describe, expect, it } from "vitest";
import { convexTest } from "convex-test";
import type { BetterAuthOptions } from "better-auth";
import { api } from "../component/_generated/api.js";
import schema from "../component/testProfiles/schema.profile-plugin-table.js";
import { createClient } from "./index.js";
import { paginate } from "./adapter-utils.js";
import type { DataModel } from "../component/_generated/dataModel.js";

/**
 * Regression tests: Better Auth derives `_id` lookup values from untrusted
 * input (e.g. `identity.subject` / `identity.sessionId` pulled straight from a
 * JWT). A stale token left over across a deploy or from another environment can
 * carry a malformed ID that Convex's `db.get` rejects by throwing. The adapter
 * must treat such an ID as a not-found record (return null / skip it) rather
 * than letting the throw surface to the caller as an opaque "Server Error",
 * which was crashing an authenticated route-gating query in production.
 */
describe("adapter lookups with a malformed _id", () => {
  // The `_id`-eq path uses the single-arg `ctx.db.get`, which convex-test does
  // not reject for malformed IDs (only real Convex does). So drive `paginate`
  // directly with a ctx whose `db.get` throws exactly as production would.
  it("paginate returns an empty page when db.get throws on a malformed _id", async () => {
    const ctx = {
      db: {
        get: () => {
          throw new Error(
            "Invalid argument `id`, expected ID value but got 'not-a-real-convex-id'"
          );
        },
      },
    } as any;

    const result = await paginate(ctx, {} as any, {} as any, {
      model: "user",
      where: [
        { field: "_id", operator: "eq", value: "not-a-real-convex-id" },
      ],
      paginationOpts: { numItems: 1, cursor: null },
    } as any);

    expect(result.page).toEqual([]);
    expect(result.isDone).toBe(true);
  });

  it("findMany skips malformed ids instead of throwing on an `in` clause", async () => {
    const t = convexTest(schema, import.meta.glob("../component/**/*.*s"));
    const ctx = {
      runMutation: t.mutation.bind(t),
      runQuery: t.query.bind(t),
    } as any;
    const adapter = createClient<DataModel>({ adapter: api.adapter } as any, {
      verbose: false,
    }).adapter(ctx)({} as BetterAuthOptions);

    const results = await adapter.findMany({
      model: "user",
      where: [
        {
          field: "id",
          operator: "in",
          value: ["not-a-real-convex-id", "also-bogus"],
        },
      ],
    });
    expect(results).toEqual([]);
  });
});
