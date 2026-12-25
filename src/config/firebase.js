const { cert, applicationDefault } = require("firebase-admin/app");

module.exports = function firebaseCredential(env) {
  const {
    FIREBASE_PROJECT_ID: projectId,
    FIREBASE_CLIENT_EMAIL: clientEmail,
    FIREBASE_PRIVATE_KEY: key,
  } = env;
  if (clientEmail || key) {
    if (!projectId || !clientEmail || !key) {
      throw new Error(
        "Set FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL and FIREBASE_PRIVATE_KEY together",
      );
    }
    return cert({
      projectId,
      clientEmail,
      privateKey: key.replace(/\\n/g, "\n"),
    });
  }
  if (env.FIREBASE_SERVICE_ACCOUNT) {
    return cert(JSON.parse(env.FIREBASE_SERVICE_ACCOUNT));
  }
  return applicationDefault();
};
