const { ObjectId } = require("mongodb");
module.exports = (db) => {
  const agreements = db.collection("agreements");
  return {
    submit: (data) =>
      agreements.insertOne({
        ...data,
        status: "pending",
        createdAt: new Date(),
      }),
    leased: async (apartmentNo) => Boolean(await agreements.findOne(
      { apartmentNo, accepted: true }, { projection: { _id: 1 } },
    )),
    application: (email, apartmentNo) => agreements.findOne(
      { email, apartmentNo }, { projection: { accepted: 1, status: 1 } },
    ),
    current: (email) =>
      agreements.findOne({ email }, { sort: { accepted: -1, _id: -1 } }),
    approved: (email) =>
      agreements.findOne(
        { email, accepted: true },
        { sort: { processedAt: -1 } },
      ),
    pending: () => agreements.find({ status: "pending" }).toArray(),
    decide: (id, accepted, session) =>
      agreements.findOneAndUpdate(
        { _id: new ObjectId(id), status: "pending" },
        { $set: { accepted, status: "checked", processedAt: new Date() } },
        { session, returnDocument: "after" },
      ),
    setRent: (id, rent, session) =>
      agreements.updateOne(
        { _id: new ObjectId(id) },
        { $set: { rent } },
        { session },
      ),
  };
};
