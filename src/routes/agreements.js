const express = require("express");
const validate = require("../middleware/validate");
const s = require("../schemas/agreements");
const common = require("../schemas/common");
module.exports = (ctx, { login, admin, owner, propertyOwner }) => {
  const router = express.Router();
  const c = require("../controllers/agreements")(ctx);
  router.get("/owner/dashboard", login, propertyOwner, async (req, res) => {
    res
      .set("Cache-Control", "private, no-store")
      .json(await ctx.ownerDashboard.load(req.user.uid));
  });
  router.post(
    "/owner/agreements/:id",
    login,
    propertyOwner,
    validate(s.respond),
    c.ownerRespond,
  );
  router.post("/agreements", login, validate(s.submit), c.submit);
  router.get(
    "/api/agreements",
    login,
    validate(common.owner),
    owner,
    c.current,
  );
  router.get("/api/agreements/pending", login, admin, c.pending);
  router.patch(
    "/agreements/respond/:id",
    login,
    admin,
    validate(s.respond),
    c.respond,
  );
  router.put(
    "/agreements/accept/:id",
    login,
    admin,
    validate(s.byId),
    c.accept,
  );
  router.put(
    "/agreements/reject/:id",
    login,
    admin,
    validate(s.byId),
    c.reject,
  );
  return router;
};
