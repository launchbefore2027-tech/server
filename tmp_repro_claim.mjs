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
console.log("jwt:", jwt ? "ok" : "FAIL", v.status);
const t = await mongoose.connection.collection("tickets").findOne({ user: "TEST-0001-CC71", claim_status: "PURCHASED" });
console.log("ticket:", t?._id?.toString(), "| result:", JSON.stringify(t?.result));
const claim = await post("/ticket/claim", { ticketId: t._id.toString(), user_id: "TEST-0001-CC71" }, jwt);
console.log("claim response:", claim.status, JSON.stringify(claim.json).slice(0, 300));
process.exit(0);
