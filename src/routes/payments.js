const express = require("express");
const validate = require("../middleware/validate");
const s = require("../schemas/payments");
const common = require("../schemas/common");
module.exports = (ctx, { login, owner }) => {
  const router = express.Router();
  const c = require("../controllers/payments")(ctx);
  router.get("/api/payments", login, validate(common.owner), owner, c.history);
  if (ctx.stripe === null) {
    router.post(["/stripe/webhook", "/create-payment-intent"], (req, res) =>
      res.status(503).json({ message: "Stripe is not configured" }),
    );
  } else {
    router.post(
      "/stripe/webhook",
      express.raw({ type: "application/json", limit: "1mb" }),
      validate(s.webhook),
      c.webhook,
    );
    router.post(
      "/create-payment-intent",
      login,
      express.json({ limit: "32kb" }),
      validate(s.intent),
      c.createIntent,
    );
  }
  return router;
};
