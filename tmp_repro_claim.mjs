import mongoose from "mongoose";
const API = "https://lucky-scratch-server-5s73.onrender.com/api";
const MONGO = "mongodb+srv://launchbefore2027_db_user:ID934C5opMYCcj3Z@lucky.ydblpdn.mongodb.net/Golden-Scratch";
const post = async (p, b, t) => {
  const r = await fetch(API + p, { method: "POST", headers: { "Content-Type": "application/json", ...(t ? { Authorization: "Bearer " + t } : {}) }, body: JSON.stringify(b) });
  return { status: r.status, json: await r.json().catch(() => ({})) };
};
await mongoose.connect(MONGO);
await post("/user/login", { identifier: "9876501234" });
await new Promise(r => setTimeout(r, 1500));
const u2 = await mongoose.connection.collection("users").findOne({ mobile_number: "9876501234" });
const v = await post("/user/verify-otp", { identifier: "9876501234", otp: u2.otp });
const jwt = v.json?.data?.userData?.token;
const uid = "TEST-0001-CC71";
console.log("wallet before:", u2.amount_wallet);

// tournament from earlier seed
const tour = await mongoose.connection.collection("tournaments").findOne({ status: "ACTIVE", name: /^E2E-/ });
console.log("tournament:", tour._id.toString(), "@ ₹" + tour.ticket_price);

// buy 1 ticket
const buy = await post("/ticket/buy", { ticketCount: 1, user_id: uid, tournamentId: tour._id.toString(), ticketPrice: tour.ticket_price }, jwt);
console.log("buy:", buy.status, JSON.stringify(buy.json).slice(0, 200));
const t = buy.json?.data?.[0];
console.log("ticket:", t?._id, "| result:", t?.result, "| amount_points:", t?.amount_points);

// claim (scratch) it
const claim = await post("/ticket/claim", { ticketId: t._id, user_id: uid }, jwt);
console.log("claim:", claim.status, JSON.stringify(claim.json).slice(0, 250));

// double-claim replay safety
const claim2 = await post("/ticket/claim", { ticketId: t._id, user_id: uid }, jwt);
console.log("replay claim:", claim2.status, JSON.stringify(claim2.json).slice(0, 150));

// wallet after: -10 ticket + 50 prize = before +40
const u3 = await mongoose.connection.collection("users").findOne({ mobile_number: "9876501234" });
console.log("wallet after:", u3.amount_wallet, "(expected", u2.amount_wallet + 40, ")");
process.exit(0);
