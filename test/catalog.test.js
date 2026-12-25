const { test } = require("node:test");
const assert = require("node:assert/strict");
const schema = require("../src/schemas/catalog").apartments;
const catalog = require("../src/models/catalog");

test("catalog treats search text literally and sorts before pagination", async () => {
  const calls = [];
  let criteria;
  const collection = {
    find(filter) { criteria = filter; return this; },
    sort(order) { calls.push(order); return this; },
    skip(offset) { calls.push(offset); return this; },
    limit(size) { calls.push(size); return this; },
    async toArray() { return []; },
    async countDocuments(filter) { assert.deepEqual(filter, criteria); return 12; },
  };
  const { query } = schema.parse({ query: {
    q: "a.1", block: "A", sort: "rent-desc", page: "2", minRent: "300",
  } });
  const result = await catalog({ collection: () => collection }).search(query);
  assert.equal(result.total, 12);
  assert.deepEqual(calls, [{ rent: -1, _id: 1 }, 6, 6]);
  assert.equal(criteria.block, "A");
  assert.equal(criteria.rent.$gte, 300);
  assert.equal(criteria.$or[0].apartmentNo.test("A.101"), true);
  assert.equal(criteria.$or[0].apartmentNo.test("A-101"), false);
});

test("rejects unsupported sort orders and excessive search text", () => {
  for (const query of [{ sort: "unknown" }, { q: "x".repeat(61) }]) {
    assert.equal(schema.safeParse({ query }).success, false);
  }
});