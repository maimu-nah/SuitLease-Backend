const { z } = require("zod");
const id = z.string().regex(/^[a-f0-9]{24}$/i);
const text = (max) => z.string().trim().min(1).max(max);
const integer = (min, max) => z.number().int().min(min).max(max);
const body = (fields) => z.object({ body: z.object(fields).strict() });
exports.building = body({ name: text(80), address: text(160) });
exports.unit = body({
  id: id.optional(),
  revision: z.uuid().optional(),
  buildingId: id,
  number: z
    .string()
    .trim()
    .regex(/^[a-zA-Z0-9-]{1,15}$/)
    .toUpperCase(),
  name: text(100),
  description: text(2500),
  rent: integer(1, 1000000),
  bedrooms: integer(0, 30),
  bathrooms: integer(1, 30),
  area: integer(1, 100000),
  floor: integer(0, 300),
  lease: text(60),
  amenities: z.array(text(45)).max(20),
  viewingsEnabled: z.boolean(),
  images: z
    .array(
      z
        .string()
        .max(1800000)
        .regex(/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+=*$/),
    )
    .min(1)
    .max(5)
    .optional(),
});
exports.assign = body({ id, reference: z.uuid() });
exports.pause = body({ id, revision: z.uuid() });
exports.review = body({
  id,
  revision: z.uuid(),
  approve: z.boolean(),
  note: z.string().trim().max(400),
});
exports.image = z.object({
  params: z.object({ id, index: z.string().regex(/^[0-4]$/) }),
});
