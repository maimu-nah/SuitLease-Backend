const { test } = require("node:test");
const assert = require("node:assert/strict");
const createApp = require("../src/app");
const Stripe = require("stripe");
const { once } = require("node:events");
const email = "me@example.org";
async function api(t, collections = {}, intents, allowUnverifiedEmail = false) {
  const stripe = new Stripe("sk_test_fake");
  const app = createApp({
    origins: [],
    allowUnverifiedEmail,
    ready: async () => {},
    db: { collection: (name) => collections[name] },
    transaction: (fn) => fn({}),
    auth: {
      verifyIdToken: async (token) => {
        if (token === "unverified") return { email, uid: "uid", email_verified: false };
        if (token !== "valid") throw Error();
        return { email, email_verified: true, uid: "uid" };
      },
    },
    stripe: intents ? { paymentIntents: intents } : stripe,
    webhookSecret: "secret",
  });
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => server.close());
  return (path, body, token = "valid", headers = {}) =>
    fetch("http://127.0.0.1:" + server.address().port + path, {
      method: body ? "POST" : "GET",
      headers: {
        authorization: "Bearer " + token,
        "content-type": "application/json",
        ...headers,
      },
      body: JSON.stringify(body),
    });
}
test("rejects invalid authentication, missing admins and cross-account reads", async (t) => {
  const request = await api(t, { users: { findOne: () => null } });
  assert.equal((await request("/users", undefined, "invalid")).status, 401);
  assert.equal((await request("/users")).status, 403);
  for (const route of ["/api/payments", "/api/agreements"])
    assert.equal(
      (await request(route + "?email=other@example.org")).status,
      403,
    );
});
test("Zod rejects invalid query fields and rent ranges", async (t) => {
  const request = await api(t);
  for (const path of [
    "/api/payments?email=other",
    "/apartments?limit=101",
    "/apartments?floor=1.5",
    "/apartments?block=%20",
    "/apartments?minRent=500&maxRent=100",
    "/apartments?page=0",
    "/users/bad-email",
  ]) {
    const response = await request(path);
    assert.equal(response.status, 400, path);
    assert.ok((await response.json()).issues[0].field);
  }
});
test("Zod validates write payloads before persistence", async (t) => {
  const request = await api(t, {
    users: { findOne: () => ({ role: "admin", uid: "uid" }) },
  });
  for (const [path, body] of [
    ["/agreements", { apartmentNo: {} }],
    ["/users", { photoURL: "invalid" }],
    ["/announcements", { title: " ", description: "news" }],
    ["/coupons", { code: "SAVE", discount: 101 }],
    ["/create-payment-intent", []],
  ]) {
    const response = await request(path, body);
    assert.equal(response.status, 400, path);
    assert.ok((await response.json()).issues[0].field.startsWith("body"));
  }
});
test("agreement decision requires a valid id and boolean", async (t) => {
  const request = await api(t, {
    users: { findOne: () => ({ role: "admin", uid: "uid" }) },
  });
  const base = (await request("/")).url;
  for (const [id, accepted] of [
    ["bad", true],
    ["0123456789abcdef01234567", "false"],
  ]) {
    const response = await fetch(new URL("/agreements/respond/" + id, base), {
      method: "PATCH",
      headers: {
        authorization: "Bearer valid",
        "content-type": "application/json",
      },
      body: JSON.stringify({ accepted }),
    });
    assert.equal(response.status, 400);
  }
});
test("registration uses verified identity and server role", async (t) => {
  let profile;
  const request = await api(t, {
    users: {
      updateOne: (filter, update) => {
        profile = update.$setOnInsert;
        return {};
      },
    },
  });
  assert.equal(
    (await request("/users", { role: "admin", email: "other" })).status,
    200,
  );
  assert.deepEqual(profile, { email, uid: "uid", role: "user" });
});
test("ordinary users cannot create announcements", async (t) => {
  const request = await api(t, {
    users: { findOne: () => ({ role: "user" }) },
  });
  assert.equal((await request("/announcements", {})).status, 403);
});
test("approval uses stored applicant", async (t) => {
  let promoted;
  const request = await api(t, {
    users: {
      findOne: () => ({ role: "admin", uid: "uid" }),
      updateOne: (filter) => {
        promoted = filter.email;
        return { matchedCount: 1 };
      },
    },
    apartments: { findOne: () => ({ rent: 500 }), updateOne:()=>({matchedCount:1}) },
    agreements: {
      findOne: filter => filter.status==="pending"?{email:"applicant",apartmentNo:1}:null,
      findOneAndUpdate: () => ({ email: "applicant", apartmentNo: 1 }),
      updateOne: () => ({}),
    },
  });
  const response = await fetch(
    new URL(
      "/agreements/accept/0123456789abcdef01234567",
      (await request("/")).url,
    ),
    {
      method: "PUT",
      headers: {
        authorization: "Bearer valid",
        "content-type": "application/json",
      },
      body: JSON.stringify({ email: "other" }),
    },
  );
  assert.equal(response.status, 200);
  assert.equal(promoted, "applicant");
});
test("rent comes from approved agreement", async (t) => {
  let invoice, amount;
  const request = await api(
    t,
    {
      users: { findOne: () => ({ role: "member" }) },
      agreements: { findOne: () => ({ _id: "a", rent: 500 }) },
      invoices: {
        findOne: () => invoice,
        updateOne: (_, update) => (invoice = update.$setOnInsert),
      },
    },
    {
      create: (params) => {
        amount = params.amount;
        return { id: "pi" };
      },
      retrieve: () => ({ status: "requires_payment_method" }),
    },
  );
  assert.equal(
    (await request("/create-payment-intent", { amount: 1 })).status,
    200,
  );
  assert.equal(amount, 50000);
});
test("Stripe signature required and repeated deliveries use same payment key", async (t) => {
  const keys = [];
  const request = await api(t, {
    invoices: { findOne: () => ({ email, amount: 500 }) },
    payments: { updateOne: (filter) => keys.push(filter._id) },
  });
  const event = {
    type: "payment_intent.succeeded",
    created: 123,
    data: { object: { id: "pi", currency: "usd", amount_received: 500 } },
  };
  const path = "/stripe/webhook";
  assert.equal((await request(path, event)).status, 400);
  const signature = new Stripe(
    "sk_test_fake",
  ).webhooks.generateTestHeaderString({
    payload: JSON.stringify(event),
    secret: "secret",
  });
  for (let i = 0; i < 2; i++)
    assert.equal(
      (await request(path, event, "", { "stripe-signature": signature }))
        .status,
      200,
    );
  assert.deepEqual(keys, ["pi", "pi"]);
});

test("unverified sign-in is development-only and bound to Firebase UID", async (t) => {
  const protectedApi = await api(t);
  assert.equal((await protectedApi("/users", {}, "unverified")).status, 403);
  let account;
  const dev = await api(t, { users: {
    findOne: () => account,
    updateOne: (_, update) => { account = update.$setOnInsert; return {}; },
  } }, undefined, true);
  assert.equal((await dev("/users", { name: "Tester" }, "unverified")).status, 200);
  const role = () => dev("/users/role", undefined, "unverified");
  assert.deepEqual(await (await role()).json(), { role: "user" });
  assert.equal((await dev("/users", undefined, "unverified")).status, 403);
  account = { uid: "other", role: "admin" };
  assert.equal((await role()).status, 403);
  assert.equal((await dev("/users", {}, "unverified")).status, 403);
});

test("apartment links validate IDs and expose only public lease status", async (t) => {
  const id = "0123456789abcdef01234567";
  const request = await api(t, {
    apartments: { findOne: ({ _id }) => String(_id) === id ? { apartmentNo: "A-101" } : null },
    agreements: { findOne: (filter) => {
      assert.deepEqual(filter, { apartmentNo: "A-101", accepted: true });
      return { email, accepted: true };
    } },
  });
  assert.equal((await request("/apartments/bad-id")).status, 400);
  assert.equal((await request("/apartments/000000000000000000000000")).status, 404);
  const res = await request("/apartments/" + id, undefined, "invalid");
  assert.deepEqual(await res.json(), { apartmentNo: "A-101", leased: true });
});

test("application status is private and scoped to the signed-in user and listing", async (t) => {
  const path = "/apartments/0123456789abcdef01234567/application";
  const request = await api(t, {
    apartments: { findOne: () => ({ apartmentNo: "A-101" }) },
    agreements: { findOne: (filter) => {
      assert.deepEqual(filter, { email, apartmentNo: "A-101" });
      return { email, status: "pending" };
    } },
  });
  assert.equal((await request(path, undefined, "invalid")).status, 401);
  const res = await request(path);
  assert.equal(res.headers.get("cache-control"), "private, no-store");
  assert.deepEqual(await res.json(), { status: "pending" });
});

test("applications are blocked on leased units", async (t) => {
  const request = await api(t, {
    users: { findOne: () => ({ role: "user" }) },
    apartments: { findOne: () => ({ apartmentNo: "A-101", rent: 850 }) },
    agreements: { findOne: () => ({ accepted: true }) },
  });
  assert.equal((await request("/agreements", { apartmentNo: "A-101" })).status, 409);
});
test("visit slots, conflicts, identity and cancellation use simulated records", async (t) => {
  const path = "/apartments/0123456789abcdef01234567/visits";
  const rows = [];
  const request = await api(t, {
    apartments: { findOne: () => ({ _id: "0123456789abcdef01234567", apartmentNo: "A-101", viewingsEnabled: true }) },
    agreements: { findOne: () => null },
    viewings: {
      distinct: () => rows.map(r => r.start),
      findOne: () => null,
      insertOne: (row) => {
        if (rows.some(r => r._id === row._id)) throw { code: 11000 };
        rows.push(row);
      },
      deleteOne: (filter) => {
        const i = rows.findIndex(r => r._id === filter._id && r.uid === filter.uid);
        if (i < 0) return { deletedCount: 0 };
        rows.splice(i, 1);
        return { deletedCount: 1 };
      },
    },
  });
  assert.equal((await request(path, undefined, "invalid")).status, 401);
  const response = await request(path);
  const slots = await response.json();
  assert.equal(slots.length, 40);
  assert.ok(slots.every(s => new Date(s).getUTCDay() < 5));
  const start = slots[0];
  assert.equal((await request(path, { start: "2020-01-01T00:00:00Z" })).status, 400);
  assert.equal((await request(path, { start, uid: "spoof" })).status, 201);
  assert.equal(rows[0].uid, "uid");
  assert.equal((await request(path, { start })).status, 409);
  assert.equal((await (await request(path)).json()).includes(start), false);
  const cancel = () => fetch(response.url, {
    method: "DELETE", body: JSON.stringify({ start }),
    headers: { authorization: "Bearer valid", "content-type": "application/json" },
  });
  rows[0].uid = "another";
  assert.equal((await cancel()).status, 404);
  rows[0].uid = "uid";
  assert.equal((await cancel()).status, 204);
  assert.equal(rows.length, 0);
});

test("questions are scoped to the authenticated user and team access is restricted", async (t) => {
  let message;
  const request = await api(t, {
    users: { findOne: () => ({ uid: "uid", role: "user" }) },
    apartments: { findOne: () => ({ _id: "123", apartmentNo: "A-101" }) },
    listingQuestions: { updateOne: (_, update) => { message = update.$set; } },
  });
  const path = "/apartments/0123456789abcdef01234567/questions";
  assert.equal((await request(path, { message: "  " })).status, 400);
  assert.equal((await request(path, { message: "Is there parking?", email: "other" })).status, 200);
  assert.equal(message.email, email);
  assert.equal(message.message, "Is there parking?");
  assert.equal((await request("/visits/team")).status, 403);
});
test("listing requests use the authenticated identity and restrict review", async t => {
  let filter;
  const request = await api(t, {
    users: { findOne: async () => ({ uid: "uid", role: "user" }) },
    listingRequests: { updateOne: async query => { filter = query; } },
  });
  const body = { property: "Oak House", area: "Central", units: 2 };
  assert.equal((await request("/listing-requests", { ...body, units: 0 })).status, 400);
  assert.equal((await request("/listing-requests", { ...body, email })).status, 400);
  const response = await request("/listing-requests", body);
  assert.equal(response.status, 201);
  assert.equal((await response.json()).email, email);
  assert.deepEqual(filter, { _id: "uid", pending: false });
  assert.equal((await request("/listing-requests/team")).status, 403);
  assert.equal((await request("/listing-requests/review", body)).status, 403);
});

test("owner signup is pending and cannot self-approve", async t => {
  let inserted;
  const request = await api(t, { users: {
    updateOne: async (_, change) => { inserted = change.$setOnInsert; return {}; },
    findOne: async () => inserted,
  }});
  assert.equal((await request("/users", { requestOwnership: true, role: "admin", ownership: { status: "approved" } })).status, 200);
  assert.equal(inserted.role, "user");
  assert.equal(inserted.ownership.status, "pending");
  assert.equal((await request("/owner-access/team")).status, 403);
  assert.equal((await request("/owner-access/review", { reference: inserted.ownership.reference, decision: "approved" })).status, 403);
});

test("owner reads require current approval, correct UID and scoped properties", async t => {
  const account = { uid: "uid", role: "member", ownership: { status: "pending" } };
  let scope;
  const request = await api(t, { users: { findOne: async () => account },
    apartments: { find: query => { scope = query; return { toArray: async () => [] }; } } });
  assert.equal((await request("/owner/properties")).status, 403);
  account.ownership.status = "approved";
  assert.equal((await request("/owner/properties?ownerUid=other")).status, 200);
  assert.deepEqual(scope, { ownerUid: "uid" });
  assert.deepEqual(await (await request("/users/role")).json(), { role: "member", ownerStatus: "approved" });
  account.uid = "other";
  assert.equal((await request("/owner/properties")).status, 403);
  assert.equal((await request("/users/role")).status, 403);
  account.uid = "uid";
  account.ownership.status = "revoked";
  assert.equal((await request("/owner/properties")).status, 403);
});

test("admin decisions are conditional and stale reviews fail", async t => {
  let status = "pending";
  const request = await api(t, { users: {
    findOne: async () => ({ uid: "uid", role: "admin" }),
    updateOne: async (query, change) => {
      assert.equal(query.uid.$ne, "uid");
      if (!query["ownership.status"].$in.includes(status)) return { matchedCount: 0 };
      status = change.$set["ownership.status"];
      return { matchedCount: 1 };
    },
  }});
  const decide = decision => request("/owner-access/review", { reference: require("node:crypto").randomUUID(), decision });
  assert.equal((await decide("approved")).status, 204);
  assert.equal((await decide("rejected")).status, 409);
  assert.equal((await decide("revoked")).status, 204);
  assert.equal(status, "revoked");
});

test("property routes require approval or admin and never accept owner spoofing", async t => {
  const account = { uid:"uid", role:"user" };
  const request = await api(t,{users:{findOne:async()=>account}});
  assert.equal((await request("/portfolio")).status,403);
  assert.equal((await request("/portfolio/units",{})).status,403);
  account.ownership={status:"approved"};
  assert.equal((await request("/property-review")).status,403);
  assert.equal((await request("/property-review/assign",{})).status,403);
  assert.equal((await request("/property-review/decide",{})).status,403);
  assert.equal((await request("/portfolio/buildings",{name:"North",address:"Dhaka",ownerUid:"other"})).status,400);
});

test("building, upload, review, revision, pause and owner isolation",async t=>{
  const { ObjectId } = require("mongodb");
  const account={role:"user",uid:"uid",ownership:{status:"approved"}};
  let building, unit;
  const request=await api(t,{
    users:{findOne:async query=>query.uid ? {uid:"uid"}:account},
    buildings:{insertOne:async data=>{building=data},findOne:async query=>query.ownerUid===building.ownerUid?building:null},
    agreements:{findOne:async()=>null},
    apartments:{
      insertOne:async data=>{unit={...data,_id:new ObjectId()}},
      findOne:async query=>{
        if(!unit || (query.ownerUid && query.ownerUid!==unit.ownerUid))return null;
        if(query.published && !unit.published)return null;
        if(query["management.revision"] && query["management.revision"]!==unit.management.revision)return null;
        return unit;
      },
      updateOne:async(query,change)=>{
        assert.equal(query["management.revision"],unit.management.revision);
        for(const [key,value] of Object.entries(change.$set)){
          if(key.startsWith("management."))unit.management[key.split(".")[1]]=value;
          else unit[key]=value;
        }
        if(change.$unset)delete unit.management.draft;
        return {matchedCount:1};
      }
    }
  });
  assert.equal((await request("/portfolio/buildings",{name:"North",address:"Dhaka"})).status,204);
  const image=await require("sharp")({create:{width:32,height:32,channels:3,background:"blue"}}).png().toBuffer();
  const data={buildingId:String(building._id),number:"4b",name:"Oak House",rent:1200,
    description:"Bright home",bedrooms:1,bathrooms:1,floor:4,area:700,lease:"1 year",
    amenities:["Lift"],viewingsEnabled:true,images:["data:image/png;base64,"+image.toString("base64")]};
  assert.equal((await request("/portfolio/units",{...data,images:["data:image/png;base64,YQ=="]})).status,400);
  assert.equal((await request("/portfolio/units",data)).status,204);
  const id=String(unit._id);
  assert.equal(unit.published,false);
  assert.equal((await request("/apartments/"+id)).status,404);
  unit.ownerUid="other";
  assert.equal((await request("/portfolio/"+id)).status,404);
  unit.ownerUid="uid";
  const decision={id,revision:unit.management.revision,approve:true,note:""};
  account.role="admin";
  assert.equal((await request("/property-review/decide",decision)).status,204);
  assert.equal(unit.published,true);
  assert.equal(unit.rent,1200);
  assert.equal((await request(unit.apartmentImage)).headers.get("content-type"),"image/webp");
  assert.equal((await request("/property-review/decide",decision)).status,409);
  account.role="user";
  const edit={...data,images:undefined,id,revision:unit.management.revision,rent:1400};
  assert.equal((await request("/portfolio/units",edit)).status,204);
  assert.equal(unit.rent,1200);
  assert.equal(unit.management.draft.rent,1400);
  account.role="admin";
  assert.equal((await request("/property-review/decide",{id,revision:unit.management.revision,approve:false,note:"Confirm rent"})).status,204);
  assert.equal(unit.rent,1200);
  account.role="user";
  assert.equal((await request("/portfolio/pause",{id,revision:unit.management.revision})).status,204);
  assert.equal(unit.published,false);
  assert.equal((await request(unit.apartmentImage)).status,404);
});

test("only an admin can assign an unclaimed real unit to an approved owner", async t=>{
  const reference = require("node:crypto").randomUUID();
  let assigned;
  const request = await api(t,{
    users:{findOne:async filter=>{
      if(filter.email) return {uid:"uid",role:"admin"};
      assert.equal(filter["ownership.status"],"approved");
      return filter["ownership.reference"]===reference ? {uid:"newOwner"} : null;
    }},
    apartments:{updateOne:async (filter,update)=>{
      assert.equal(filter.ownerUid,null);
      assert.equal(filter.sampleSet,null);
      assigned=update.$set.ownerUid;
      return {matchedCount:1};
    }}
  });
  const path="/property-review/assign",id="123456789012345678901234";
  assert.equal((await request(path,{id,reference:require("node:crypto").randomUUID()})).status,409);
  assert.equal((await request(path,{id,reference})).status,204);
  assert.equal(assigned,"newOwner");
});

test("owner report scopes tenants and six invoice months to unambiguous owned units",async t=>{
 const cursor=rows=>({sort(){return this},toArray:async()=>rows});
 const owned=[{apartmentNo:"A",ownerUid:"uid"},{apartmentNo:"B",ownerUid:"uid"}];
 const request=await api(t,{
  users:{findOne:()=>({uid:"uid",role:"member",ownership:{status:"approved"}})},
  apartments:{find:query=>query.ownerUid==="uid"?cursor(owned):cursor([...owned,{apartmentNo:"B",ownerUid:"another"}])},
  agreements:{find:query=>{
   assert.deepEqual(query.apartmentNo.$in,["A"]);
   return cursor([{_id:"lease",accepted:true},{_id:"pending",status:"pending"}])
  }},
  payments:{find:query=>{
   assert.equal(query.invoiceId.$in.length,6);
   assert.ok(query.invoiceId.$in.every(key=>key.startsWith("lease-")));
   return cursor([{invoiceId:query.invoiceId.$in[5],amount:900}])
  }}
 });
 const response=await request("/owner/dashboard?ownerUid=another");
 assert.equal(response.status,200);
 const result=await response.json();
 assert.equal(result.months.length,6);
 assert.equal(result.receipts[0].invoiceId,"lease-"+result.months[5]);
});

test("owner decisions reject foreign and occupied units before changing membership",async t=>{
 const id="0123456789abcdef01234567";
 const pending={_id:id,apartmentNo:"B",rent:800,email:"tenant@example.org"};
 let ownerUid="other", leased=true, processed=0;
 const account={uid:"uid",role:"user",ownership:{status:"pending"}};
 const request=await api(t,{
   users:{findOne:()=>account,updateOne:filter=>{ assert.equal(filter.email,pending.email);return {matchedCount:1} }},
   apartments:{
     find:()=>({limit:()=>({toArray:async()=>[{ownerUid}]})}),
     findOne:()=>({rent:800}),updateOne:()=>({matchedCount:1})
   },
   agreements:{
     findOne:filter=>filter.accepted?(leased?{}:null):pending,
     findOneAndUpdate:()=>{processed++;return pending}, updateOne:()=>({})
   }
 });
 const decide=accepted=>request("/owner/agreements/"+id,{accepted});
 assert.equal((await request("/owner/dashboard")).status,403);
 assert.equal((await decide(true)).status,403);
 account.ownership.status="approved";
 assert.equal((await decide(false)).status,403);
 assert.equal((await decide(true)).status,403);
 ownerUid="uid";
 assert.equal((await decide(true)).status,409);
 assert.equal(processed,0);
 leased=false;
 assert.equal((await decide(true)).status,200);
 assert.equal(processed,1);
});
