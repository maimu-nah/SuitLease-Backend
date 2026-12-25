module.exports = (db) => {
  const users = db.collection("users");
  return {
    byEmail: (email) => users.findOne({ email }),
    member: (email) => users.findOne({ email, role: "member" }),
    register: ({ email, uid }, profile) =>
      users.updateOne(
        { email },
        { $setOnInsert: { ...profile, email, uid, role: "user" } },
        { upsert: true },
      ),
    list: (role) => users.find(role ? { role } : {}).toArray(),
    downgrade: (email) =>
      users.updateOne({ email, role: "member" }, { $set: { role: "user" } }),
    promote: (email, session) =>
      users.updateOne(
        { email, role: "user" },
        { $set: { role: "member" } },
        { session },
      ),
  };
};
