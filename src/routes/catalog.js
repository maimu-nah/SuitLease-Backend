const express = require("express");
const validate = require("../middleware/validate");
const s = require("../schemas/catalog");

module.exports = (ctx, { login, admin }) => {
  const router = express.Router();
  const c = require("../controllers/catalog")(ctx);
  router.get("/apartment-options", async (req,res) => res.json(await ctx.catalog.options()));
  router.get("/apartments", validate(s.apartments), c.apartments);
  router.get("/apartments/:id", validate(s.detail), c.detail);
  router.get("/apartments/:id/application", login, validate(s.detail), c.application);
  for (const name of ["announcements", "coupons"]) {
    router.get("/" + name, c[name].list);
    router.post("/" + name, login, admin, validate(s[name]), c[name].create);
  }
  return router;
};
