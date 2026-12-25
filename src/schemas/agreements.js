const { z } = require("zod");
const { text } = require("./common");
const apartmentNo = z.union([text, z.number().int()]);
exports.apartmentNo = apartmentNo;
exports.submit = z.object({ body: z.object({ apartmentNo }) });
exports.byId = z.object({
  params: z.object({ id: z.string().regex(/^[a-f0-9]{24}$/i) }),
});
exports.respond = exports.byId.extend({
  body: z.object({ accepted: z.boolean() }),
});
