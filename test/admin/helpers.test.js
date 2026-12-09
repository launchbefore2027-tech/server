// Unit tests for pure helpers (no database needed).
import { test } from "node:test";
import assert from "node:assert/strict";

import { isValidObjectId, pick, parsePagination, parseSort, escapeRegex, sanitizeUser } from "../../utils/adminHelpers.js";
import { hashPassword, verifyPassword } from "../../utils/passwordHash.js";
import { bucketKeyForDay, foldIntoBuckets, granularityFor, parseRange } from "../../utils/dashboardStats.js";

test("isValidObjectId only accepts 24-hex ids", () => {
    assert.equal(isValidObjectId("507f1f77bcf86cd799439011"), true);
    assert.equal(isValidObjectId("aaaaaaaaaaaa"), false, "12-char strings are not ids");
    assert.equal(isValidObjectId({ $gt: "" }), false);
    assert.equal(isValidObjectId(undefined), false);
});

test("pick copies only whitelisted, defined keys", () => {
    assert.deepEqual(pick({ a: 1, b: 2, c: undefined, __proto__: { x: 1 } }, ["a", "c", "x"]), { a: 1 });
    assert.deepEqual(pick(null, ["a"]), {});
});

test("pagination is clamped", () => {
    assert.deepEqual(parsePagination({ page: "0", limit: "100000" }), { page: 1, limit: 100, skip: 0 });
    assert.deepEqual(parsePagination({ page: "3", limit: "20" }), { page: 3, limit: 20, skip: 40 });
    assert.deepEqual(parsePagination({ page: "x" }), { page: 1, limit: 10, skip: 0 });
});

test("sort is whitelisted with a stable tie-breaker", () => {
    assert.deepEqual(parseSort({ sortBy: "name", sortDir: "asc" }, ["name"]), { name: 1, _id: 1 });
    assert.deepEqual(parseSort({ sortBy: "$where" }, ["name"], "createdAt"), { createdAt: -1, _id: -1 });
});

test("escapeRegex neutralises metacharacters", () => {
    assert.equal(new RegExp(escapeRegex(".*")).test("abc"), false);
    assert.equal(new RegExp(escapeRegex("a+b")).test("a+b"), true);
});

test("sanitizeUser strips private fields", () => {
    const out = sanitizeUser({ user_name: "x", otp: "1", aadhar_card: "a", pan_card: "p", cart: {} });
    assert.deepEqual(out, { user_name: "x" });
});

test("password hashing round-trips and supports legacy plaintext", async () => {
    const stored = await hashPassword("s3cret-pass");
    assert.match(stored, /^scrypt\$/);
    assert.deepEqual(await verifyPassword("s3cret-pass", stored), { valid: true, needsRehash: false });
    assert.equal((await verifyPassword("wrong", stored)).valid, false);
    assert.deepEqual(await verifyPassword("legacy", "legacy"), { valid: true, needsRehash: true });
    assert.equal((await verifyPassword("legacy", "legacy2")).valid, false);
});

test("dashboard ranges and buckets", () => {
    assert.equal(parseRange("90"), 90);
    assert.equal(parseRange("13"), 30);
    assert.equal(granularityFor(7), "day");
    assert.equal(granularityFor(90), "week");
    assert.equal(granularityFor(365), "month");
    // 2026-10-07 is a Wednesday -> week bucket starts Monday 2026-10-05
    assert.equal(bucketKeyForDay("2026-10-07", "week"), "2026-10-05");
    assert.equal(bucketKeyForDay("2026-10-07", "month"), "2026-10");
    const rows = foldIntoBuckets(
        [{ _id: "2026-10-05", n: 2 }, { _id: "2026-10-07", n: 3 }, { _id: "2025-01-01", n: 99 }],
        ["2026-10-05", "2026-10-06", "2026-10-07"],
        "day",
        ["n"]
    );
    assert.deepEqual(rows, [{ period: "2026-10-05", n: 2 }, { period: "2026-10-06", n: 0 }, { period: "2026-10-07", n: 3 }]);
});
