const express = require("express");
const validate = require("../middleware/validate");
const s = require("../schemas/users");
const common = require("../schemas/common");
module.exports = (ctx, { login, admin, owner }) => {
  const router = express.Router();
  const c = require("../controllers/users")(ctx);
  router.post("/admin-login", login, admin, c.adminLogin);
  router.post("/users", login, validate(s.register), c.register);
  router.get("/users/role", login, validate(common.owner), owner, c.role);
  router.get("/users/:email", login, validate(common.emailParams), c.profile);
  router.get("/users", login, admin, validate(s.list), c.list);
  router.patch(
    "/users/downgrade/:email",
    login,
    admin,
    validate(common.emailParams),
    c.downgrade,
  );
  return router;
};
