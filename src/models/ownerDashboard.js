const { ObjectId } = require("mongodb");
const { check } = require("../http");

// Older agreements only identify the apartment by number. Never expose
// records for an ambiguous number across multiple properties.
module.exports = function dashboard(db) {
  const units = db.collection("apartments");
  const agreements = db.collection("agreements");
  const payments = db.collection("payments");
  async function uniqueNumbers(ownerUid, session) {
    const owned = await units
      .find({ ownerUid }, { session, projection: { apartmentNo: 1 } })
      .toArray();
    const numbers = owned
      .map((u) => u.apartmentNo)
      .filter((n) => typeof n === "string" || Number.isInteger(n));
    if (!numbers.length) return [];
    const all = await units
      .find(
        { apartmentNo: { $in: numbers } },
        { session, projection: { apartmentNo: 1, ownerUid: 1 } },
      )
      .toArray();
    const seen = new Set(),
      safe = new Set();
    for (const u of all) {
      if (seen.has(u.apartmentNo) || u.ownerUid !== ownerUid)
        safe.delete(u.apartmentNo);
      else safe.add(u.apartmentNo);
      seen.add(u.apartmentNo);
    }
    return [...safe];
  }
  return {
    async load(ownerUid, now = new Date()) {
      const numbers = await uniqueNumbers(ownerUid);
      const months = Array.from({ length: 6 }, (_, i) =>
        new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 5 + i, 1))
          .toISOString()
          .slice(0, 7),
      );
      const records = numbers.length
        ? await agreements
            .find(
              {
                apartmentNo: { $in: numbers },
                $or: [{ accepted: true }, { status: "pending" }],
              },
              {
                projection: {
                  name: 1,
                  email: 1,
                  apartmentNo: 1,
                  rent: 1,
                  createdAt: 1,
                  processedAt: 1,
                  accepted: 1,
                },
              },
            )
            .sort({ createdAt: -1 })
            .toArray()
        : [];
      const keys = records
        .filter((a) => a.accepted === true)
        .flatMap((a) => months.map((m) => String(a._id) + "-" + m));
      const receipts = keys.length
        ? await payments
            .find(
              { invoiceId: { $in: keys } },
              { projection: { _id: 0, invoiceId: 1, amount: 1, date: 1 } },
            )
            .sort({ date: -1 })
            .toArray()
        : [];
      return { months, records, receipts };
    },
    async pending(id, ownerUid, session) {
      const pending = await agreements.findOne(
        { _id: new ObjectId(id), status: "pending" },
        { session },
      );
      check(pending, 409, "This request is no longer pending.");
      if (ownerUid) {
        const matching = await units
          .find(
            { apartmentNo: pending.apartmentNo },
            { session, projection: { ownerUid: 1 } },
          )
          .limit(2)
          .toArray();
        check(
          matching.length === 1 && matching[0].ownerUid === ownerUid,
          403,
          "This request is not yours.",
        );
      }
      return pending;
    },
    async reserve(pending, session) {
      // Write the same document in all approval transactions so concurrent
      // approvals for different applicants cannot both commit.
      const result = await units.updateOne(
        { apartmentNo: pending.apartmentNo, published: { $ne: false } },
        { $set: { leaseDecisionAt: new Date(), leaseDecisionId: pending._id } },
        { session },
      );
      check(result.matchedCount, 409, "Apartment is unavailable.");
      check(
        !(await agreements.findOne(
          { apartmentNo: pending.apartmentNo, accepted: true },
          { session },
        )),
        409,
        "This apartment is already leased.",
      );
    },
  };
};
