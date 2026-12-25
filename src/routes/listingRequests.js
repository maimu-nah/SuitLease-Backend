const express = require("express");
const { randomUUID } = require("node:crypto");
const { z } = require("zod");
const validate = require("../middleware/validate");
const { check } = require("../http");

const listing = z.object({
  body: z.object({
    property: z.string().trim().min(2).max(100),
    area: z.string().trim().min(2).max(100),
    units: z.number().int().min(1).max(10000),
  }).strict(),
});

module.exports = ({ db }, { login, admin }) => {
  const router = express.Router();
  const requests = db.collection("listingRequests");
  router.get("/listing-requests", login, async (req, res) => {
    res.json(await requests.findOne({ _id: req.user.uid }));
  });
  router.post("/listing-requests", login, validate(listing), async (req, res) => {
    const entry = { ...req.validated.body, email: req.user.email,
      reference: randomUUID(), pending: true, created: new Date() };
    // Keep the latest request per account. The unique _id prevents concurrent submissions.
    try {
      await requests.updateOne({ _id: req.user.uid, pending: false },
        { $set: entry }, { upsert: true });
    } catch (error) {
      check(error.code !== 11000, 409, "Request already pending");
      throw error;
    }
    res.status(201).json(entry);
  });
  router.get("/listing-requests/team", login, admin, async (req, res) => {
    res.json(await requests.find({ pending: true }).sort({ created: 1 }).limit(50).toArray());
  });
  router.post("/listing-requests/review", login, admin,
    validate(z.object({ body: z.object({ reference: z.string().uuid() }) })),
    async (req, res) => {
      const result = await requests.updateOne({ reference: req.validated.body.reference, pending: true },
        { $set: { pending: false, reviewed: new Date() } });
      check(result.matchedCount, 409, "Request no longer pending");
      res.sendStatus(204);
    });
  return router;
};
