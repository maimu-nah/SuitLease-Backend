const express = require("express");
const { handleError } = require("./http");
module.exports = function createApp(services) {
  const app = express();
  app.use(require("helmet")());
  app.use(require("cors")({ origin: services.origins, credentials: true }));
  app.get("/", (req, res) => res.send("Suitlease Server is Running"));
  app.use(async (req, res, next) => {
    try {
      await services.ready();
    } catch (error) {
      console.error("MongoDB initialization failed", error.name, error.code);
      return res.status(503).json({ message: "Database unavailable" });
    }
    next();
  });
  app.get("/ready", async (req, res) => {
    await services.db.command({ ping: 1 });
    res.sendStatus(200);
  });
  const ctx = {
    ...services,
    ownerDashboard: require("./models/ownerDashboard")(services.db),
    users: require("./models/users")(services.db),
    agreements: require("./models/agreements")(services.db),
    catalog: require("./models/catalog")(services.db),
    payments: require("./models/payments")(services.db),
  };
  const auth = require("./middleware/auth")(ctx);
  // Stripe signature verification requires raw bytes before JSON parsing.
  app.use(require("./routes/payments")(ctx, auth));
  app.use(require("./routes/properties")(ctx, auth));
  app.use(express.json({ limit: "32kb" }));
  app.use(
    require("./routes/catalog")(ctx, auth),
    require("./routes/listingRequests")(ctx, auth),
    require("./routes/visits")(ctx, auth),
    require("./routes/ownerAccess")(ctx, auth),
    require("./routes/users")(ctx, auth),
    require("./routes/agreements")(ctx, auth),
  );
  app.use((req, res) => res.sendStatus(404));
  app.use(handleError);
  return app;
};
