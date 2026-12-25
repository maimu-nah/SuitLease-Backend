module.exports = (schema) => (req, res, next) => {
  const result = schema.safeParse({
    body: req.body,
    params: req.params,
    query: req.query,
    headers: req.headers,
  });
  if (!result.success)
    return res
      .status(400)
      .json({
        message: "Invalid request",
        issues: result.error.issues.map(({ path, message }) => ({
          field: path.join("."),
          message,
        })),
      });
  req.validated = result.data;
  next();
};
