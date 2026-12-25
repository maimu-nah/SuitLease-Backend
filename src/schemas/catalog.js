const { z } = require("zod");
const { text } = require("./common");
const numeric = z.union([
  z.number(),
  z
    .string()
    .trim()
    .regex(/^\d+(\.\d+)?$/)
    .transform(Number),
]);
const rent = numeric.pipe(z.number().nonnegative()).optional();
exports.detail = z.object({
  params: z.object({ id: z.string().regex(/^[a-f0-9]{24}$/i) }),
});
exports.apartments = z.object({
  query: z
    .object({
      page: numeric.pipe(z.number().int().positive().max(100000)).default(1),
      limit: numeric.pipe(z.number().int().positive().max(100)).default(6),
      block: z.string().trim().min(1).max(40).optional(),
      floor: numeric.pipe(z.number().int().nonnegative()).optional(),
      q: z.string().trim().min(1).max(60).optional(),
      sort: z.enum(["rent-asc", "rent-desc"]).optional(),
      minRent: rent,
      maxRent: rent,
    })
    .refine((v) => (v.minRent ?? 0) <= (v.maxRent ?? Infinity), {
      path: ["maxRent"],
      message: "Maximum rent must be at least minimum rent",
    }),
});
exports.announcements = z.object({
  body: z.object({
    title: text,
    description: z.string().trim().min(1).max(5000),
  }),
});
exports.coupons = z.object({
  body: z.object({
    code: text,
    discount: numeric.pipe(z.number().positive().max(100)),
    description: text.optional(),
  }),
});
