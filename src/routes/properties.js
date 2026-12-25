const express = require("express");
const validate = require("../middleware/validate");
const s = require("../schemas/properties");
const { detail } = require("../schemas/catalog");
module.exports = (ctx, { login, admin, propertyOwner }) => {
  const router = express.Router();
  const small = express.json({ limit: "32kb" });
  const model = require("../models/properties")(ctx);
  const owner = [login, propertyOwner];
  const team = [login, admin];
  router.get(
    "/property-images/:id/:index",
    validate(s.image),
    async (req, res) => {
      const photo = await model.image(req.validated.params);
      res
        .set("Cross-Origin-Resource-Policy", "cross-origin")
        .type("image/webp")
        .send(photo);
    },
  );
  router.get("/portfolio", owner, async (req, res) =>
    res.json(await model.portfolio(req.user.uid)),
  );
  router.get("/portfolio/:id", owner, validate(detail), async (req, res) =>
    res.json(await model.detail(req.validated.params.id, req.user.uid)),
  );
  router.get("/property-review", team, async (req, res) =>
    res.json(await model.team()),
  );
  router.get("/property-review/:id", team, validate(detail), async (req, res) =>
    res.json(await model.detail(req.validated.params.id)),
  );
  const save = (fn) => async (req, res) => {
    await fn(req.user.uid, req.validated.body);
    res.sendStatus(204);
  };
  router.post(
    "/portfolio/buildings",
    owner,
    small,
    validate(s.building),
    save(model.createBuilding),
  );
  router.post(
    "/portfolio/units",
    owner,
    express.json({ limit: "9mb" }),
    validate(s.unit),
    save(model.submit),
  );
  router.post(
    "/portfolio/pause",
    owner,
    small,
    validate(s.pause),
    save(model.pause),
  );
  router.post(
    "/property-review/assign",
    team,
    small,
    validate(s.assign),
    save((_, data) => model.assign(data)),
  );
  router.post(
    "/property-review/decide",
    team,
    small,
    validate(s.review),
    save((uid, data) => model.review(data, uid)),
  );
  return router;
};
