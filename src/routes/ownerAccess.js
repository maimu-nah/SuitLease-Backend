const express = require("express");
const { z } = require("zod");
const validate = require("../middleware/validate");
const { check } = require("../http");

module.exports = ({ db }, { login, admin, propertyOwner }) => {
  const router = express.Router();
  const access = require("../models/ownerAccess")(db);
  router.post("/owner-access", login, async (req, res) => {
    const result = await access.request(req.user);
    check(result.matchedCount, 409, "Cannot request owner access");
    res.sendStatus(201);
  });
  router.get("/owner-access/team", login, admin, async (req, res) => {
    res.json(await access.list());
  });
  router.post("/owner-access/review", login, admin, validate(z.object({
    body: z.object({
      reference: z.string().uuid(),
      decision: z.enum(["approved", "rejected", "revoked"]),
    }).strict(),
  })), async (req, res) => {
    const result = await access.decide(req.validated.body, req.user.uid);
    check(result.matchedCount, 409, "This request changed. Refresh and try again.");
    res.sendStatus(204);
  });
  router.get("/owner/properties", login, propertyOwner, async (req, res) => {
    res.json(await access.properties(req.user.uid));
  });
  return router;
};
