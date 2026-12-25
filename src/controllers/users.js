const { check } = require("../http");
module.exports = ({ users }) => ({
  adminLogin: (req, res) => res.json({ success: true }),
  async register(req, res) {
    const { requestOwnership, ...profile } = req.validated.body;
    if (requestOwnership) profile.ownership = require("../models/ownerAccess").pending();
    const result = await users.register(req.user, profile);
    res.json({ ...result, insertedId: result.upsertedId });
  },
  async role(req, res) {
    const account = await users.byEmail(req.user.email);
    check(!account || account.uid === req.user.uid, 403, "Account mismatch");
    res.json({ role: account?.role || "user", ownerStatus: account?.ownership?.status });
  },
  async profile(req, res) {
    check(req.validated.params.email === req.user.email, 403, "Forbidden");
    const account = await users.byEmail(req.user.email);
    check(account, 404, "User not found");
    check(account.uid === req.user.uid, 403, "Account mismatch");
    res.json({ ...account, ownership: undefined, ownerStatus: account.ownership?.status });
  },
  async list(req, res) {
    res.json(await users.list(req.validated.query.role));
  },
  async downgrade(req, res) {
    res.json(await users.downgrade(req.validated.params.email));
  },
});
