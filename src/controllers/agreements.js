const { check } = require("../http");
const schema = require("../schemas/agreements");
module.exports = ({
  agreements,
  users,
  catalog,
  transaction,
  ownerDashboard,
}) => {
  const decide =
    (fixed, scoped = false) =>
    async (req, res) => {
      const accepted = fixed ?? req.validated.body.accepted;
      const { id } = req.validated.params;
      await transaction(async (session) => {
        const pending = await ownerDashboard.pending(
          id,
          scoped ? req.user.uid : null,
          session,
        );
        if (accepted) {
          check(
            !scoped || pending.email !== req.user.email,
            403,
            "Cannot approve yourself.",
          );
          await ownerDashboard.reserve(pending, session);
        }
        const agreement = await agreements.decide(id, accepted, session);
        check(agreement, 409, "Pending agreement required");
        if (!accepted) return;
        const unit = await catalog.unit(
          schema.apartmentNo.parse(agreement.apartmentNo),
          session,
        );
        check(
          unit && Number(unit.rent) > 0,
          409,
          "Valid apartment rent required",
        );
        check(
          agreement.rent == null ||
            Number(agreement.rent) === Number(unit.rent),
          409,
          "Rent changed. A new application is required.",
        );
        await agreements.setRent(id, unit.rent, session);
        const result = await users.promote(agreement.email, session);
        check(result.matchedCount, 409, "User is ineligible");
      });
      res.json({ success: true, message: accepted ? "Accepted" : "Rejected" });
    };
  return {
    ownerRespond: decide(undefined, true),
    respond: decide(),
    accept: decide(true),
    reject: decide(false),
    async submit(req, res) {
      const { email } = req.user,
        { apartmentNo } = req.validated.body;
      const unit = await catalog.unit(apartmentNo);
      check(unit, 404, "Apartment not found");
      check(
        unit.ownerUid !== req.user.uid,
        403,
        "You cannot rent your own apartment.",
      );
      const user = await users.byEmail(email);
      check(user?.role === "user", 409, "Registered user required");
      check(
        !(await agreements.leased(apartmentNo)),
        409,
        "This apartment is already leased.",
      );
      check(
        Number(unit.rent) > 0,
        409,
        "Rent is unavailable for this apartment.",
      );
      const { rent, floor, block } = unit;
      const result = await agreements.submit({
        email,
        name: user.name,
        apartmentNo,
        rent,
        floor,
        block,
      });
      res.status(201).json({
        message: "Agreement submitted",
        insertedId: result.insertedId,
      });
    },
    async current(req, res) {
      res.json((await agreements.current(req.user.email)) || {});
    },
    async pending(req, res) {
      res.json(await agreements.pending());
    },
  };
};
