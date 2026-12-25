const { z } = require("zod");
const { text } = require("./common");
exports.register = z.object({
  body: z.object({
    requestOwnership: z.boolean().optional(),
    name: text.optional(),
    photoURL: z.httpUrl().max(2048).optional(),
  }),
});
exports.list = z.object({
  query: z.object({ role: z.enum(["admin", "member", "user"]).optional() }),
});
