const { check } = require("../http");
module.exports = ({ auth, users, allowUnverifiedEmail = false }) => {
  async function login(req, res, next) {
    const token = /^Bearer ([^\s]+)$/i.exec(
      req.get("authorization") || "",
    )?.[1];
    check(token, 401, "Sign in required");
    try {
      req.user = await auth.verifyIdToken(token, true);
    } catch {
      return res.sendStatus(401);
    }
    const { email, uid, email_verified } = req.user;
    check(email && uid, 403, "Account identity required");
    if (!email_verified) {
      check(allowUnverifiedEmail, 403, "Verified email required");
      // Email alone cannot establish ownership of an existing profile.
      const account = await users.byEmail(email);
      const registering = req.method === "POST" && req.path === "/users";
      check(account ? account.uid === uid : registering, 403, "Account mismatch");
    }
    next();
  }
  async function admin(req, res, next) {
    const account = await users.byEmail(req.user.email);
    check(
      account?.role === "admin" && account.uid === req.user.uid,
      403,
      "Admin only",
    );
    next();
  }
  function owner(req, res, next) {
    const { email } = req.validated.query;
    check(!email || email === req.user.email, 403, "Forbidden");
    next();
  }
  async function propertyOwner(req, res, next) {
    const account = await users.byEmail(req.user.email);
    check(account?.uid === req.user.uid && ["user", "member"].includes(account.role)
      && account.ownership?.status === "approved", 403, "Owner approval required");
    next();
  }
  return { login, admin, owner, propertyOwner };
};
