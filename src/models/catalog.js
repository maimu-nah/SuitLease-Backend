const { ObjectId } = require("mongodb");
module.exports = (db) => {
  const apartments = db.collection("apartments");
  function publication(name) {
    const collection = db.collection(name);
    return {
      list: () => collection.find().sort({ _id: -1 }).toArray(),
      create: (data) => collection.insertOne({ ...data, date: new Date() }),
    };
  }
  return {
    announcements: publication("announcements"),
    coupons: publication("coupons"),
    byId: (id) => apartments.findOne({ _id: new ObjectId(id), published: { $ne:false } }, {
      projection: {
        apartmentNo: 1, apartmentImage: 1, rent: 1, block: 1, blockName: 1,
        floor: 1, floorNo: 1, sampleSet: 1, description: 1, name: 1,
        bedrooms: 1, bathrooms: 1, area: 1, lease: 1, viewingsEnabled: 1, photos: 1, amenities:1, buildingName:1, address:1,
      },
    }),
    unit: (apartmentNo, session) =>
      apartments.findOne({ apartmentNo, published: { $ne:false } }, { session, projection:{ management:0 } }),
    async options() {
      const visible = { published: { $ne: false } };
      const [blocks, floors] = await Promise.all(["block", "floor"].map(key => apartments.distinct(key, visible)));
      return { blocks: blocks.filter(v=>typeof v==="string").sort(), floors: floors.filter(Number.isInteger).sort((a,b)=>a-b) };
    },
    async search({ page, limit, block, floor, minRent, maxRent, q, sort }) {
      const filter = { published: { $ne:false } };
      if (q) {
        const match = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
        filter.$or = [{ apartmentNo: match }, { description: match }, { name: match }, { amenities: match }, { address: match }, { buildingName: match }];
        if (/^\d+$/.test(q)) filter.$or.push({ apartmentNo: Number(q) });
      }
      if (block) filter.block = block;
      if (floor != null) filter.floor = floor;
      if (minRent != null || maxRent != null) {
        filter.rent = { $gte: minRent ?? 0 };
        if (maxRent != null) filter.rent.$lte = maxRent;
      }
      const items = await apartments
        .find(filter, { projection: { leaseDecisionAt:0, leaseDecisionId:0, ownerUid: 0, management:0, buildingId:0 } })
        .sort(sort ? { rent: sort === "rent-asc" ? 1 : -1, _id: 1 } : { _id: 1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .toArray();
      return {
        apartments: items,
        total: await apartments.countDocuments(filter),
      };
    },
  };
};
