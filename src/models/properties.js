const { ObjectId } = require("mongodb");
const { randomUUID } = require("node:crypto");
const { check } = require("../http");
const photos = require("./propertyPhotos");

module.exports = ({ db, agreements }) => {
  const buildings = db.collection("buildings");
  const units = db.collection("apartments");
  const users = db.collection("users");
  const active = {
    "ownership.status": "approved",
    role: { $in: ["member", "user"] },
  };
  const summary = {
    apartmentNo: 1,
    name: 1,
    rent: 1,
    published: 1,
    buildingId: 1,
    "management.status": 1,
    "management.revision": 1,
    "management.note": 1,
    "management.draft.name": 1,
    "management.draft.rent": 1,
  };
  const changed = (result) =>
    check(result.matchedCount, 409, "Listing changed. Refresh and try again.");
  const available = async (unit) =>
    check(
      !(await agreements.leased(unit.apartmentNo)),
      409,
      "This apartment has an active lease.",
    );
  return {
    async createBuilding(ownerUid, data) {
      const _id = new ObjectId();
      await buildings.insertOne({
        ...data,
        _id,
        ownerUid,
        code: _id.toHexString().slice(-10).toUpperCase(),
      });
    },
    async portfolio(ownerUid) {
      return {
        buildings: await buildings
          .find({ ownerUid }, { projection: { ownerUid: 0 } })
          .toArray(),
        units: await units
          .find({ ownerUid }, { projection: summary })
          .toArray(),
      };
    },
    async team() {
      return {
        pending: await units
          .find({ "management.status": "pending" }, { projection: summary })
          .toArray(),
        unassigned: await units
          .find({ ownerUid: null, sampleSet: null }, { projection: summary })
          .toArray(),
        owners: await users
          .find(active, {
            projection: { _id: 0, email: 1, "ownership.reference": 1 },
          })
          .toArray(),
      };
    },
    async assign({ id, reference }) {
      const owner = await users.findOne({
        ...active,
        "ownership.reference": reference,
      });
      check(owner?.uid, 409, "An approved owner is required.");
      changed(
        await units.updateOne(
          { _id: new ObjectId(id), ownerUid: null, sampleSet: null },
          {
            $set: {
              ownerUid: owner.uid,
              "management.revision": randomUUID(),
              "management.status": "approved",
            },
          },
        ),
      );
    },
    async detail(id, ownerUid) {
      const filter = {
        _id: new ObjectId(id),
        ...(ownerUid ? { ownerUid } : { "management.status": "pending" }),
      };
      const unit = await units.findOne(filter);
      check(unit, 404, "Listing unavailable.");
      const { management: m, ownerUid: uid, ...live } = unit;
      const data = m?.draft || live;
      const owner = ownerUid
        ? null
        : await users.findOne({ uid }, { projection: { email: 1 } });
      return {
        ...data,
        apartmentNo: unit.apartmentNo,
        revision: m?.revision,
        ownerEmail: owner?.email,
        images:
          data.images ||
          m?.images ||
          [live.apartmentImage, ...(live.photos || [])].filter(Boolean),
      };
    },
    async submit(
      ownerUid,
      { id, revision, number, buildingId, images, ...fields },
    ) {
      const building = await buildings.findOne({
        _id: new ObjectId(buildingId),
        ownerUid,
      });
      check(building, 404, "Choose one of your buildings.");
      const unit =
        id && (await units.findOne({ _id: new ObjectId(id), ownerUid }));
      if (id) {
        check(unit, 404, "Listing unavailable.");
        check(
          unit.management?.revision === revision &&
            (!unit.buildingId ||
              (unit.buildingId === buildingId && unit.number === number)),
          409,
          "Refresh the listing. Building and unit numbers are permanent.",
        );
        await available(unit);
      }
      const apartmentNo = unit
        ? unit.apartmentNo
        : building.code + "-" + number;
      if (!id)
        check(
          !(await units.findOne({ apartmentNo })),
          409,
          "Apartment number already exists.",
        );
      const draft = {
        ...fields,
        buildingId,
        number,
        block: building.name.slice(0, 40),
        buildingName: building.name,
        address: building.address,
      };
      if (images) draft.images = await photos(images);
      check(
        images || unit?.management?.images?.length || unit?.apartmentImage,
        400,
        "Add at least one photo.",
      );
      const next = {
        "management.draft": draft,
        "management.status": "pending",
        "management.note": "",
        "management.revision": randomUUID(),
      };
      if (unit) {
        changed(
          await units.updateOne(
            {
              _id: unit._id,
              ownerUid,
              "management.revision": revision ?? null,
            },
            { $set: { ...next, buildingId, number } },
          ),
        );
      } else {
        await units.insertOne({
          ownerUid,
          apartmentNo,
          number,
          buildingId,
          published: false,
          management: {
            draft,
            status: "pending",
            revision: next["management.revision"],
          },
        });
      }
    },
    async pause(ownerUid, { id, revision }) {
      changed(
        await units.updateOne(
          {
            _id: new ObjectId(id),
            ownerUid,
            "management.revision": revision,
            published: { $ne: false },
          },
          {
            $set: {
              published: false,
              "management.status": "paused",
              "management.revision": randomUUID(),
            },
          },
        ),
      );
    },
    async review({ id, revision, approve, note }, reviewer) {
      const filter = {
        _id: new ObjectId(id),
        "management.status": "pending",
        "management.revision": revision,
      };
      const unit = await units.findOne(filter);
      check(unit, 409, "This request is no longer pending.");
      const update = {
        $set: {
          "management.status": approve ? "approved" : "rejected",
          "management.note": note,
          "management.revision": randomUUID(),
          "management.reviewer": reviewer,
          "management.reviewedAt": new Date(),
        },
      };
      if (approve) {
        check(
          await users.findOne({ ...active, uid: unit.ownerUid }),
          409,
          "Owner is no longer approved.",
        );
        await available(unit);
        const { images, ...draft } = unit.management.draft;
        Object.assign(update.$set, draft, { published: true });
        if (images) {
          const paths = images.map(
            (_, i) => "/property-images/" + id + "/" + i + "?v=" + revision,
          );
          Object.assign(update.$set, {
            "management.images": images,
            apartmentImage: paths[0],
            photos: paths.slice(1),
          });
        }
        update.$unset = { "management.draft": "" };
      } else check(note, 400, "Please include feedback for the owner.");
      changed(await units.updateOne(filter, update));
    },
    async image({ id, index }) {
      const unit = await units.findOne(
        { _id: new ObjectId(id), published: true },
        { projection: { "management.images": { $slice: [Number(index), 1] } } },
      );
      const data = unit?.management?.images?.[0];
      check(data, 404, "Photo unavailable.");
      return Buffer.from(data.split(",")[1], "base64");
    },
  };
};
