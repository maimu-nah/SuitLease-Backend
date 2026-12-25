const { z } = require("zod");
exports.text = z.string().trim().min(1).max(200);
exports.owner = z.object({ query: z.object({ email: z.email().optional() }) });
exports.emailParams = z.object({ params: z.object({ email: z.email() }) });
