const express = require("express");
const { z } = require("zod");
const { check } = require("../http");
const { detail } = require("../schemas/catalog");
const validate = require("../middleware/validate");

// Dhaka is UTC+6. Offer tomorrow through the following two weeks.
function slots(now = Date.now()) {
  const localDay = Math.floor((now + 6 * 3600000) / 86400000);
  const result = [];
  for (let day = localDay + 1; day <= localDay + 14; day++) {
    const midnight = day * 86400000;
    if (new Date(midnight).getUTCDay() > 4) continue;
    for (const hour of [10, 12, 14, 16]) {
      result.push(new Date(midnight + (hour - 6) * 3600000).toISOString());
    }
  }
  return result;
}

module.exports = ({ db, catalog, agreements }, { login, admin }) => {
  const router = express.Router();
  const visits = db.collection("viewings");
  const questions = db.collection("listingQuestions");
  const base = "/apartments/:id/visits";
  async function listing(req) {
    const unit = await catalog.byId(req.validated.params.id);
    check(unit, 404, "Apartment not found");
    return unit;
  }
  async function bookable(req) {
    const unit = await listing(req);
    check(unit.sampleSet === "suitlease-demo-30-v1" || unit.viewingsEnabled === true, 409, "Viewings are not enabled.");
    check(!(await agreements.leased(unit.apartmentNo)), 409, "This apartment has been leased.");
    return unit;
  }
  router.get(base, login, validate(detail), async (req, res) => {
    const unit = await bookable(req);
    const available = slots();
    const taken = await visits.distinct("start", {
      unitId: String(unit._id), start: { $in: available },
    });
    res.set("Cache-Control", "private, no-store").json(available.filter(s => !taken.includes(s)));
  });
  router.post(base, login, validate(detail.extend({
    body: z.object({ start: z.string().datetime() }),
  })), async (req, res) => {
    const unit = await bookable(req);
    const { start } = req.validated.body;
    check(slots().includes(start), 400, "Choose a valid viewing time.");
    const unitId = String(unit._id);
    const uid = req.user.uid;
    const existing = await visits.findOne({ uid, unitId, start: { $gte: new Date().toISOString() } });
    check(!existing, 409, "You already have a viewing here. Check My visits.");
    try {
      // MongoDB enforces the slot even if two requests arrive together.
      await visits.insertOne({ _id: unitId + ":" + start, unitId, start, uid,
        email: req.user.email, apartmentNo: unit.apartmentNo, demo: !!unit.sampleSet });
    } catch (error) {
      if (error.code === 11000) check(false, 409, "This time has just been taken. Choose another.");
      throw error;
    }
    res.status(201).json({ start });
  });
  router.delete(base, login, validate(detail.extend({
    body: z.object({ start: z.string().datetime() }),
  })), async (req, res) => {
    const { start } = req.validated.body;
    check(Date.parse(start) > Date.now(), 400, "This viewing has already started.");
    const result = await visits.deleteOne({
      _id: req.validated.params.id.toLowerCase() + ":" + start, uid: req.user.uid,
    });
    check(result.deletedCount, 404, "Viewing not found.");
    res.sendStatus(204);
  });
  router.post("/apartments/:id/questions", login, validate(detail.extend({
    body: z.object({ message: z.string().trim().min(5).max(600) }),
  })), async (req, res) => {
    const unit = await listing(req);
    const unitId = String(unit._id);
    const uid = req.user.uid;
    await questions.updateOne({ _id: unitId + ":" + uid }, { $set: {
      uid, unitId, email: req.user.email, apartmentNo: unit.apartmentNo,
      message: req.validated.body.message, updated: new Date(), demo: !!unit.sampleSet,
    } }, { upsert: true });
    res.json({ saved: true });
  });
  function inbox(team) {
    return async (req, res) => {
      const filter = team ? {} : { uid: req.user.uid };
      const [upcoming, messages] = await Promise.all([
        visits.find({ ...filter, start: { $gte: new Date().toISOString() } }).sort({ start: 1 }).toArray(),
        questions.find(filter).sort({ updated: -1 }).limit(100).toArray(),
      ]);
      res.set("Cache-Control", "private, no-store").json({ upcoming, messages });
    };
  }
  router.get("/visits", login, inbox(false));
  router.get("/visits/team", login, admin, inbox(true));
  return router;
};