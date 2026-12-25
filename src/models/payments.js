module.exports = (db) => {
  const payments = db.collection("payments"),
    invoices = db.collection("invoices");
  return {
    history: (email) => payments.find({ email }).sort({ date: -1 }).toArray(),
    invoice: (key) => invoices.findOne({ _id: key }),
    byIntent: (intentId) => invoices.findOne({ intentId }),
    saveInvoice: (key, data) =>
      invoices.updateOne(
        { _id: key },
        { $setOnInsert: data },
        { upsert: true },
      ),
    record: (intentId, invoice, created) =>
      payments.updateOne(
        { _id: intentId },
        {
          $setOnInsert: {
            email: invoice.email,
            invoiceId: invoice._id,
            amount: invoice.amount / 100,
            date: new Date(created * 1000),
          },
        },
        { upsert: true },
      ),
  };
};
