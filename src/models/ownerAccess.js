const { randomUUID } = require("node:crypto");

function pending() {
  return { status: "pending", reference: randomUUID(), requestedAt: new Date() };
}

module.exports = function ownerAccess(db) {
  const users = db.collection("users");
  const renters = { $in: ["user", "member"] };
  return {
    request({ email, uid }) {
      return users.updateOne(
        { email, uid, role: renters, "ownership.status": { $in: [null, "rejected"] } },
        { $set: { ownership: pending() } },
      );
    },
    list() {
      return users.find(
        { role: renters, "ownership.status": { $in: ["pending", "approved", "revoked"] } },
        { projection: { _id: 0, name: 1, email: 1, ownership: 1 } },
      ).sort({ "ownership.requestedAt": 1 }).toArray();
    },
    decide({ reference, decision }, reviewer) {
      const from = { approved: ["pending", "revoked"], rejected: ["pending"], revoked: ["approved"] };
      return users.updateOne(
        { role: renters, uid: { $ne: reviewer }, "ownership.reference": reference,
          "ownership.status": { $in: from[decision] } },
        { $set: { "ownership.status": decision, "ownership.reviewedAt": new Date(),
          "ownership.reviewedBy": reviewer, "ownership.reference": randomUUID() } },
      );
    },
    properties(ownerUid) {
      return db.collection("apartments").find({ ownerUid }, {
        projection: { apartmentNo: 1, name: 1, block: 1, rent: 1 },
      }).toArray();
    },
  };
};
module.exports.pending = pending;
