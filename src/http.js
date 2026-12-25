const { z } = require("zod");
class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
function check(condition, status, message) {
  if (!condition) throw new HttpError(status, message);
}
function handleError(err, req, res, next) {
  if (res.headersSent) return next(err);
  if (err instanceof HttpError)
    return res.status(err.status).json({ message: err.message });
  if (err instanceof z.ZodError || err.type === "entity.parse.failed")
    return res.status(400).json({ message: "Invalid request" });
  if (err.status === 413) return res.sendStatus(413);
  if (err.code === 11000)
    return res.status(409).json({ message: "Duplicate record" });
  console.error(req.method, req.route?.path, err.name, err.code);
  res.sendStatus(500);
}
module.exports = {
  check,
  handleError,
};
