const { z } = require("zod");
// Ignore legacy client amounts. Only the approved agreement determines rent.
exports.intent = z.object({ body: z.object({}).optional() });
exports.webhook = z.object({
  headers: z.object({ "stripe-signature": z.string().min(1) }),
  body: z.instanceof(Buffer),
});
