const { MongoClient } = require("mongodb");
const { initializeApp } = require("firebase-admin/app");
const firebaseCredential = require("./config/firebase");
const { getAuth } = require("firebase-admin/auth");
const Stripe = require("stripe");
const env = process.env;
const development =
  env.npm_lifecycle_event === "dev" && env.NODE_ENV !== "production";
function required(key) {
  if (!env[key]) throw Error("Missing configuration: " + key);
  return env[key];
}
const stripeEnabled =
  !development || Boolean(env.STRIPE_SECRET_KEY && env.STRIPE_WEBHOOK_SECRET);
if (!stripeEnabled)
  console.warn(
    "Stripe disabled. Set STRIPE_SECRET_KEY and STRIPE_WEBHOOK_SECRET in .env.",
  );
// Optional process-local override for Atlas SRV and TXT lookups.
if (env.DNS_SERVERS) {
  require("node:dns").setServers(
    env.DNS_SERVERS.split(",").map((s) => s.trim()),
  );
}
const client = new MongoClient(required("MONGODB_URI"), {
  serverSelectionTimeoutMS: 5000,
});
const db = client.db(env.DB_NAME || "Suitlease");
const credential = firebaseCredential(env);
const auth = getAuth(initializeApp({ credential }));
let ready;
async function prepare() {
  await db.collection("buildings").createIndex({code:1},{unique:true});
  await db.collection("buildings").createIndex({ownerUid:1});
  await db.collection("apartments").createIndex({ownerUid:1});
  await db.collection("apartments").createIndex({buildingId:1,number:1},{unique:true,partialFilterExpression:{buildingId:{$type:"string"},number:{$type:"string"}}});
  await db.collection("users").createIndex({ email: 1 }, { unique: true });
  await db
    .collection("agreements")
    .createIndex({ email: 1, apartmentNo: 1 }, { unique: true });
}
exports.client = client;
exports.services = {
  allowUnverifiedEmail: development,
  db,
  auth,
  stripe: stripeEnabled ? new Stripe(required("STRIPE_SECRET_KEY")) : null,
  webhookSecret: stripeEnabled ? required("STRIPE_WEBHOOK_SECRET") : null,
  origins: required("CLIENT_ORIGINS")
    .split(",")
    .map((s) => s.trim()),
  transaction: (fn) =>
    client.withSession((session) => session.withTransaction(() => fn(session))),
  ready: () =>
    (ready ??= prepare().catch((err) => {
      ready = null;
      throw err;
    })),
};
