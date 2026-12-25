const { check } = require("../http");
module.exports = ({ stripe, webhookSecret, payments, users, agreements }) => ({
  async history(req, res) {
    res.json(await payments.history(req.user.email));
  },
  async createIntent(req, res) {
    const email = req.user.email;
    check(await users.member(email), 403, "Membership required");
    const agreement = await agreements.approved(email);
    check(agreement, 409, "Approved agreement required");
    const amount = Math.round(Number(agreement.rent) * 100);
    check(Number.isSafeInteger(amount) && amount > 0, 409, "Invalid rent");
    const month = new Date().toISOString().slice(0, 7);
    const agreementId = String(agreement._id);
    const key = agreementId + "-" + month;

    let invoice = await payments.invoice(key);
    if (!invoice) {
      const intent = await stripe.paymentIntents.create(
        {
          amount,
          currency: "usd",
          payment_method_types: ["card"],
          metadata: { agreementId, month },
        },
        { idempotencyKey: key },
      );
      await payments.saveInvoice(key, { email, amount, intentId: intent.id });
      invoice = await payments.invoice(key);
    }
    const intent = await stripe.paymentIntents.retrieve(invoice.intentId);
    check(
      intent.status === "requires_payment_method" ||
        intent.status === "requires_action" ||
        intent.status === "requires_confirmation",
      409,
      "Payment unavailable or already processed",
    );
    res.json({ clientSecret: intent.client_secret, amount: intent.amount });
  },
  async webhook(req, res) {
    let event;
    try {
      event = stripe.webhooks.constructEvent(
        req.validated.body,
        req.validated.headers["stripe-signature"],
        webhookSecret,
      );
    } catch {
      return res.sendStatus(400);
    }
    if (event.type === "payment_intent.succeeded") {
      const intent = event.data.object;
      const invoice = await payments.byIntent(intent.id);
      if (
        invoice &&
        invoice.amount === intent.amount_received &&
        intent.currency === "usd"
      )
        await payments.record(intent.id, invoice, event.created);
    }
    res.sendStatus(200);
  },
});
