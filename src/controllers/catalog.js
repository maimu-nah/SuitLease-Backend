const { check } = require("../http");
module.exports = ({ catalog, agreements }) => {
  function publication(model) {
    return {
      async list(req, res) {
        res.json(await model.list());
      },
      async create(req, res) {
        const result = await model.create(req.validated.body);
        res.status(201).json({ result, insertedId: result.insertedId });
      },
    };
  }
  return {
    async detail(req, res) {
      const unit = await catalog.byId(req.validated.params.id);
      check(unit, 404, "Apartment not found");
      res.json({ ...unit, leased: await agreements.leased(unit.apartmentNo) });
    },
    async application(req, res) {
      const unit = await catalog.byId(req.validated.params.id);
      check(unit, 404, "Apartment not found");
      const record = await agreements.application(req.user.email, unit.apartmentNo);
      const status = !record ? null : record.accepted == null ? "pending"
        : record.accepted ? "approved" : "declined";
      res.set("Cache-Control", "private, no-store").json({ status });
    },
    async apartments(req, res) {
      res.json(await catalog.search(req.validated.query));
    },
    announcements: publication(catalog.announcements),
    coupons: publication(catalog.coupons),
  };
};
