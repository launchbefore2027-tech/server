// Integration tests for the admin API hardening + new admin features.
//
// Runs the real routers against a THROWAWAY database on a local MongoDB
// (default mongodb://127.0.0.1:27017, override with TEST_MONGO_URL). The database
// name is unique per run and is dropped afterwards — it never touches app data.
//
//   npm test
//
import { test, before, after, describe } from "node:test";
import assert from "node:assert/strict";
import express from "express";
import mongoose from "mongoose";
import jwt from "jsonwebtoken";
import mongoSanitize from "express-mongo-sanitize";
import cookieParser from "cookie-parser";

process.env.JWT_SECRET = process.env.JWT_SECRET || "test-secret-for-admin-api";
process.env.NODE_ENV = "test";

const { adminUserRoute } = await import("../../routes/admin/admin.js");
const { gameRoute } = await import("../../routes/admin/game.js");
const { tournamentRoute } = await import("../../routes/admin/tournament.js");
const { productRoute } = await import("../../routes/admin/product.js");
const { ticketRoute } = await import("../../routes/admin/ticket.js");
const { adminRedemptionRoute } = await import("../../routes/admin/redemption.js");
const { adminContactRoute } = await import("../../routes/admin/contact.js");
const { userTicketRoute } = await import("../../routes/user/ticket.js");
const { redemptionRoute } = await import("../../routes/redemptionRoutes.js");
const { userOrderRoute } = await import("../../routes/user/order.js");
const { authRoute } = await import("../../routes/user/auth.js");
const { default: Order } = await import("../../models/order.js");
const { default: Admin } = await import("../../models/admin.js");
const { default: User } = await import("../../models/user.js");
const { default: Game } = await import("../../models/game.js");
const { default: Tournament } = await import("../../models/tournament.js");
const { default: Product } = await import("../../models/product.js");
const { default: Ticket } = await import("../../models/ticket.js");
const { default: Redemption } = await import("../../models/redemption.js");
const { default: Transaction } = await import("../../models/transaction.js");
const { hashPassword } = await import("../../utils/passwordHash.js");

const BASE_MONGO = process.env.TEST_MONGO_URL || "mongodb://127.0.0.1:27017";
const DB_NAME = `lucky_scratch_admin_test_${process.pid}_${Date.now()}`;

let server;
let baseUrl;
const adminToken = jwt.sign({ id: new mongoose.Types.ObjectId(), username: "tester", isAdmin: true }, process.env.JWT_SECRET);

const api = async (method, path, { token = adminToken, body, headers = {} } = {}) => {
    const res = await fetch(`${baseUrl}${path}`, {
        method,
        headers: {
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
            ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
            ...headers,
        },
        body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    let json = null;
    try { json = await res.json(); } catch { /* empty body */ }
    return { status: res.status, body: json };
};

let seq = 0;
const makeUser = (overrides = {}) => {
    seq += 1;
    return User.create({
        user_name: `user${seq}`,
        user_id: `APP-${1000 + seq}`,
        email_id: `user${seq}@example.com`,
        mobile_number: `98765${String(10000 + seq).slice(-5)}`,
        otp: "123456",
        aadhar_card: "/uploads/documents/aadhar.jpg",
        pan_card: "/uploads/documents/pan.jpg",
        verified: true,
        ...overrides,
    });
};
const userToken = (user) => jwt.sign({ id: user._id, emailid: user.email_id }, process.env.JWT_SECRET);

before(async () => {
    await mongoose.connect(`${BASE_MONGO}/${DB_NAME}`, { serverSelectionTimeoutMS: 3000 });
    const app = express();
    app.use(cookieParser());
    app.use(express.json());
    app.use(mongoSanitize());
    app.use("/api/admin/user", adminUserRoute);
    app.use("/api/admin/game", gameRoute);
    app.use("/api/admin/tournament", tournamentRoute);
    app.use("/api/admin/product", productRoute);
    app.use("/api/admin/ticket", ticketRoute);
    app.use("/api/admin/redemptions", adminRedemptionRoute);
    app.use("/api/admin/contact", adminContactRoute);
    app.use("/api/ticket", userTicketRoute);
    app.use("/api/redemptions", redemptionRoute);
    app.use("/api/orders", userOrderRoute);
    app.use("/api/user", authRoute);
    await new Promise((resolve) => {
        server = app.listen(0, "127.0.0.1", resolve);
    });
    baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
    await new Promise((resolve) => server?.close(resolve));
    if (mongoose.connection.readyState === 1) {
        await mongoose.connection.dropDatabase();
        await mongoose.disconnect();
    }
});

describe("admin authentication", () => {
    test("rejects missing, non-admin and cookie-only tokens", async () => {
        const user = await makeUser();
        assert.equal((await api("GET", "/api/admin/game", { token: null })).status, 401);
        assert.equal((await api("GET", "/api/admin/game", { token: userToken(user) })).status, 403);
        const cookieOnly = await api("GET", "/api/admin/game", { token: null, headers: { Cookie: `token=${adminToken}` } });
        assert.equal(cookieOnly.status, 401, "cookie auth must not be accepted (CSRF)");
        assert.equal((await api("GET", "/api/admin/game")).status, 200);
    });

    test("contact messages are admin-only", async () => {
        const user = await makeUser();
        assert.equal((await api("GET", "/api/admin/contact", { token: userToken(user) })).status, 403);
    });

    test("login does not reveal whether the username exists; supports hashed + legacy passwords", async () => {
        await Admin.create({ username: "plainadmin", password: "plaintext-pass-123" });
        await Admin.create({ username: "hashedadmin", password: await hashPassword("hashed-pass-123") });

        const unknown = await api("POST", "/api/admin/user/login", { token: null, body: { username: "nobody", password: "x" } });
        const wrong = await api("POST", "/api/admin/user/login", { token: null, body: { username: "plainadmin", password: "wrong-password" } });
        assert.equal(unknown.status, 401);
        assert.equal(wrong.status, 401);
        assert.equal(unknown.body.message, wrong.body.message);

        const plain = await api("POST", "/api/admin/user/login", { token: null, body: { username: "plainadmin", password: "plaintext-pass-123" } });
        assert.equal(plain.status, 200);
        assert.ok(plain.body.data.token);
        const hashed = await api("POST", "/api/admin/user/login", { token: null, body: { username: "hashedadmin", password: "hashed-pass-123" } });
        assert.equal(hashed.status, 200);

        const injected = await api("POST", "/api/admin/user/login", { token: null, body: { username: { $gt: "" }, password: { $gt: "" } } });
        assert.equal(injected.status, 400);
    });
});

describe("users", () => {
    test("list never exposes OTP or Aadhaar/PAN document paths", async () => {
        await makeUser();
        const res = await api("GET", "/api/admin/user");
        assert.equal(res.status, 200);
        assert.ok(res.body.data.length > 0);
        for (const u of res.body.data) {
            for (const field of ["otp", "otp_expiry", "aadhar_card", "pan_card", "cart"]) {
                assert.equal(u[field], undefined, `${field} must not be returned`);
            }
        }
    });

    test("server-side pagination, search and sorting", async () => {
        await makeUser({ user_name: "zz-searchable-name" });
        const res = await api("GET", "/api/admin/user?page=1&limit=2&search=zz-searchable&sortBy=user_name&sortDir=asc");
        assert.equal(res.status, 200);
        assert.equal(res.body.data.length, 1);
        assert.equal(res.body.data[0].user_name, "zz-searchable-name");
        assert.equal(res.body.pagination.total, 1);

        const page = await api("GET", "/api/admin/user?page=1&limit=2");
        assert.equal(page.body.data.length, 2);
        assert.ok(page.body.pagination.total >= 2);

        const regex = await api("GET", "/api/admin/user?page=1&limit=5&search=" + encodeURIComponent(".*"));
        assert.equal(regex.status, 200);
        assert.equal(regex.body.pagination.total, 0, "search input is escaped, not treated as a regex");
    });

    test("update ignores mass-assigned/sensitive fields and a display-string address", async () => {
        const user = await makeUser({ address: { street: "1 Main", city: "Chennai" } });
        const res = await api("PUT", `/api/admin/user/${user._id}`, {
            body: { user_name: "renamed", address: "1 Main, Chennai", otp: "000000", verified: false, aadhar_card: "x" },
        });
        assert.equal(res.status, 200);
        assert.equal(res.body.data.user_name, "renamed");
        assert.equal(res.body.data.otp, undefined);
        const fresh = await User.findById(user._id).lean();
        assert.equal(fresh.otp, "123456");
        assert.equal(fresh.verified, true);
        assert.equal(fresh.address.street, "1 Main");
        assert.equal((await api("PUT", "/api/admin/user/not-an-id", { body: {} })).status, 400);
    });
});

describe("tournaments", () => {
    test("create returns the tournament (not the game) and links it to the game", async () => {
        const game = await Game.create({ name: "Scratch", description: "d" });
        const res = await api("POST", "/api/admin/tournament/create", {
            body: { name: "Diwali Cup", description: "d", logo: "https://x/y.png", status: "ACTIVE", gameId: String(game._id), tickets: ["evil"] },
        });
        assert.equal(res.status, 201);
        assert.equal(res.body.data.name, "Diwali Cup");
        assert.equal(res.body.data.game.name, "Scratch");
        assert.equal(res.body.data.tournaments, undefined, "must not be a game document");
        const linked = await Game.findById(game._id).lean();
        assert.deepEqual(linked.tournaments.map(String), [String(res.body.data._id)]);

        const list = await api("GET", "/api/admin/tournament");
        const row = list.body.data.find((t) => t._id === res.body.data._id);
        assert.equal(row.game.name, "Scratch");
        assert.equal(row.tickets, undefined, "list does not ship ticket documents");
    });

    test("invalid or unknown game leaves no orphan tournament", async () => {
        const before = await Tournament.countDocuments();
        assert.equal((await api("POST", "/api/admin/tournament/create", { body: { name: "Orphan", gameId: "nope" } })).status, 400);
        assert.equal((await api("POST", "/api/admin/tournament/create", { body: { name: "Orphan", gameId: String(new mongoose.Types.ObjectId()) } })).status, 404);
        assert.equal(await Tournament.countDocuments(), before);
    });

    test("update can move a tournament between games; delete removes the game reference", async () => {
        const g1 = await Game.create({ name: "G1", description: "d" });
        const g2 = await Game.create({ name: "G2", description: "d" });
        const created = await api("POST", "/api/admin/tournament/create", { body: { name: "Mover", gameId: String(g1._id) } });
        const id = created.body.data._id;
        const moved = await api("PUT", `/api/admin/tournament/${id}`, { body: { gameId: String(g2._id), description: "new", total_gold_grams: 999 } });
        assert.equal(moved.status, 200);
        assert.equal(moved.body.data.game.name, "G2");
        assert.equal(moved.body.data.total_gold_grams, 0, "computed fields are not mass-assignable");
        assert.equal((await Game.findById(g1._id).lean()).tournaments.length, 0);

        assert.equal((await api("DELETE", `/api/admin/tournament/${id}`)).status, 200);
        assert.equal((await Game.findById(g2._id).lean()).tournaments.length, 0);
    });
});

describe("products", () => {
    test("list resolves tournament names and flags missing tournaments", async () => {
        const game = await Game.create({ name: "PG", description: "d" });
        const t = await api("POST", "/api/admin/tournament/create", { body: { name: "Gold Rush", gameId: String(game._id) } });
        const created = await api("POST", "/api/admin/product/create", {
            body: { tournamentId: t.body.data._id, name: "1g coin", description: "d", logo: "l", weight: 1, quantity: 2, type: "GOLD" },
        });
        assert.equal(created.status, 201);
        assert.equal(created.body.data.tournamentName, "Gold Rush");
        const orphan = await Product.create({ name: "orphan", description: "d", logo: "l", weight: 1, quantity: 0, type: "SILVER", tournamentName: "Old name" });

        const list = await api("GET", "/api/admin/product");
        const row = list.body.data.find((p) => p._id === created.body.data._id);
        assert.equal(row.tournamentName, "Gold Rush");
        assert.equal(String(row.tournamentId), t.body.data._id);
        const orphanRow = list.body.data.find((p) => p._id === String(orphan._id));
        assert.equal(orphanRow.tournamentMissing, true);
        assert.equal(orphanRow.tournamentName, "Old name");

        assert.equal((await api("POST", "/api/admin/product/create", { body: { tournamentId: t.body.data._id, name: "bad", description: "d", logo: "l", weight: 1, quantity: 1e9, type: "GOLD" } })).status, 400);

        assert.equal((await api("DELETE", `/api/admin/product/${created.body.data._id}`)).status, 200);
        const tournament = await Tournament.findById(t.body.data._id).lean();
        assert.equal(tournament.products.length, 0);
    });
});

describe("tickets", () => {
    const seedTournament = async (name) => {
        const tournament = await Tournament.create({ name });
        const tid = String(tournament._id);
        const docs = [
            ...Array.from({ length: 5 }, (_, i) => ({ number: i + 1, price: 10, tournament_id: tid, user: "", result: "AMOUNT_POINTS" })),
            { number: 6, price: 10, tournament_id: tid, user: "MOCK-NAME", winning_code: `Mock_Gold_Prize_${tid}_0`, result: "GOLD", gold_weight: "1", claim_status: "CLAIMED" },
            { number: 7, price: 10, tournament_id: tid, user: "MOCK-NAME-2", winning_code: `Mock_Silver_Prize_${tid}_0`, result: "SILVER", silver_weight: "5", claim_status: "CLAIMED" },
            { number: 8, price: 10, tournament_id: tid, user: "APP-REAL-1", result: "GOLD_POINTS", claim_status: "PENDING" },
            { number: 9, price: 10, tournament_id: tid, user: "APP-REAL-2", result: "GOLD", gold_weight: "2", winning_code: `GOLD_2_${tid}`, claim_status: "CLAIMED" },
        ];
        const inserted = await Ticket.insertMany(docs);
        await Tournament.updateOne({ _id: tid }, { $set: { tickets: inserted.map((t) => t._id), tickets_count: inserted.length, total_gold_grams: 3, total_silver_grams: 5 } });
        return tid;
    };

    test("summary + bulk delete only removes the selected tournament's unsold/mock tickets", async () => {
        const tid = await seedTournament("Bulk A");
        const otherTid = await seedTournament("Bulk B");

        const summary = await api("GET", `/api/admin/ticket/tournament/${tid}/summary`);
        assert.equal(summary.status, 200);
        assert.equal(summary.body.data.total, 9);
        assert.equal(summary.body.data.deletable, 7);
        assert.equal(summary.body.data.sold, 2);
        assert.equal(summary.body.data.claimed, 1);
        assert.equal(summary.body.data.mock, 2);

        const missingCount = await api("DELETE", `/api/admin/ticket/tournament/${tid}`, { body: {} });
        assert.equal(missingCount.status, 400);
        const stale = await api("DELETE", `/api/admin/ticket/tournament/${tid}`, { body: { expectedCount: 6 } });
        assert.equal(stale.status, 409);
        assert.equal(await Ticket.countDocuments({ tournament_id: tid }), 9, "nothing deleted on a stale confirmation");

        const res = await api("DELETE", `/api/admin/ticket/tournament/${tid}`, { body: { expectedCount: 7 } });
        assert.equal(res.status, 200);
        assert.equal(res.body.data.deletedCount, 7);

        const remaining = await Ticket.find({ tournament_id: tid }).lean();
        assert.deepEqual(remaining.map((t) => t.user).sort(), ["APP-REAL-1", "APP-REAL-2"]);
        assert.equal(await Ticket.countDocuments({ tournament_id: otherTid }), 9, "other tournaments untouched");

        const tournament = await Tournament.findById(tid).lean();
        assert.equal(tournament.tickets.length, 2);
        assert.equal(tournament.tickets_count, 2);
        assert.equal(tournament.total_gold_grams, 2);
        assert.equal(tournament.total_silver_grams, 0);
    });

    test("duplicate concurrent bulk deletes delete exactly once", async () => {
        const tid = await seedTournament("Bulk C");
        const results = await Promise.all([
            api("DELETE", `/api/admin/ticket/tournament/${tid}`, { body: { expectedCount: 7 } }),
            api("DELETE", `/api/admin/ticket/tournament/${tid}`, { body: { expectedCount: 7 } }),
        ]);
        const statuses = results.map((r) => r.status).sort();
        assert.deepEqual(statuses, [200, 409]);
        assert.equal(await Ticket.countDocuments({ tournament_id: tid }), 2);
    });

    test("invalid / unknown tournament ids are rejected", async () => {
        assert.equal((await api("DELETE", "/api/admin/ticket/tournament/abc", { body: { expectedCount: 0 } })).status, 400);
        assert.equal((await api("DELETE", `/api/admin/ticket/tournament/${new mongoose.Types.ObjectId()}`, { body: { expectedCount: 0 } })).status, 404);
        assert.equal((await api("GET", `/api/admin/ticket/tournament/${new mongoose.Types.ObjectId()}/summary`)).status, 404);
    });

    test("paginated list filters by tournament and searches ticket number", async () => {
        const tid = await seedTournament("List T");
        const res = await api("GET", `/api/admin/ticket?page=1&limit=3&tournamentId=${tid}`);
        assert.equal(res.status, 200);
        assert.equal(res.body.data.length, 3);
        assert.equal(res.body.pagination.total, 9);
        assert.equal(res.body.data[0].tournament_name, "List T");
        assert.deepEqual(res.body.data.map((t) => t.number), [1, 2, 3]);

        const search = await api("GET", `/api/admin/ticket?page=1&limit=10&tournamentId=${tid}&search=8`);
        assert.equal(search.body.pagination.total, 1);
        assert.equal(search.body.data[0].user, "APP-REAL-1");

        const sold = await api("GET", `/api/admin/ticket?page=1&limit=10&tournamentId=${tid}&sold=false`);
        assert.equal(sold.body.pagination.total, 5);
    });

    test("ticket update cannot reassign ownership or claim state", async () => {
        const t = await Ticket.create({ number: 1, price: 10, user: "", tournament_id: "x" });
        const res = await api("PUT", `/api/admin/ticket/${t._id}`, { body: { user: "APP-EVIL", claim_status: "APPROVED", price: 20 } });
        assert.equal(res.status, 200);
        const fresh = await Ticket.findById(t._id).lean();
        assert.equal(fresh.user, "");
        assert.equal(fresh.claim_status, "PENDING");
        assert.equal(fresh.price, 20);
    });
});

describe("claims (redemptions)", () => {
    test("list identifies the submitting user by app id + email and survives bad references", async () => {
        const user = await makeUser();
        const address = { street: "s", area: "a", city: "c", state: "st" };
        await Redemption.create({ user_id: String(user._id), metal_type: "gold", amount: 1000, delivery_address: address, created_by: "x", updated_by: "x" });
        await Redemption.create({ user_id: "not-an-object-id", metal_type: "silver", amount: 5000, delivery_address: address, created_by: "x", updated_by: "x" });

        const res = await api("GET", "/api/admin/redemptions");
        assert.equal(res.status, 200, "a malformed user_id must not break the list");
        const good = res.body.data.find((r) => r.user_id === String(user._id));
        assert.equal(good.user_found, true);
        assert.equal(good.user_details.user_id, user.user_id);
        assert.equal(good.user_details.email_id, user.email_id);
        assert.equal(good.user_details.otp, undefined);
        const bad = res.body.data.find((r) => r.user_id === "not-an-object-id");
        assert.equal(bad.user_found, false);

        const detail = await api("GET", `/api/admin/redemptions/${good._id}`);
        assert.equal(detail.status, 200);
        assert.equal(detail.body.data.user_details.user_name, user.user_name);
        assert.equal((await api("GET", "/api/admin/redemptions/garbage")).status, 400);
    });

    test("concurrent cancellations refund the wallet exactly once", async () => {
        const user = await makeUser({ gold_wallet: 0 });
        const address = { street: "s", area: "a", city: "c", state: "st" };
        const r = await Redemption.create({ user_id: String(user._id), metal_type: "gold", amount: 1500, delivery_address: address, created_by: "x", updated_by: "x" });
        const results = await Promise.all([
            api("PUT", `/api/admin/redemptions/${r._id}/status`, { body: { status: "cancelled" } }),
            api("PUT", `/api/admin/redemptions/${r._id}/status`, { body: { status: "failed" } }),
            api("PUT", `/api/admin/redemptions/${r._id}/status`, { body: { status: "cancelled" } }),
        ]);
        assert.ok(results.every((x) => x.status === 200));
        const fresh = await User.findById(user._id).lean();
        assert.equal(fresh.gold_wallet, 1500);
        assert.equal((await Redemption.findById(r._id).lean()).updated_by, "tester");
    });

    test("users cannot read someone else's redemption", async () => {
        const owner = await makeUser();
        const other = await makeUser();
        const address = { street: "s", area: "a", city: "c", state: "st" };
        const r = await Redemption.create({ user_id: String(owner._id), metal_type: "gold", amount: 1000, delivery_address: address, created_by: "x", updated_by: "x" });
        assert.equal((await api("GET", `/api/redemptions/${r._id}`, { token: userToken(other) })).status, 404);
        assert.equal((await api("GET", `/api/redemptions/${r._id}`, { token: userToken(owner) })).status, 200);
    });
});

describe("user profile", () => {
    test("JSON update saves the address and never echoes OTP or KYC fields", async () => {
        const user = await makeUser({ address: { street: "old", area: "old", city: "old", state: "old" } });
        const res = await api("PATCH", `/api/user/update-profile/${user._id}`, {
            token: userToken(user),
            body: { alternate_mobile_number: "", address: { street: " 1 Main St ", area: "Area", city: "City", state: "State", country: "India", evil: "x" } },
        });
        assert.equal(res.status, 200);
        assert.deepEqual(res.body.data.address, { street: "1 Main St", area: "Area", city: "City", state: "State", country: "India" });
        for (const hidden of ["otp", "otp_expiry", "aadhar_card", "pan_card"]) {
            assert.equal(res.body.data[hidden], undefined, hidden);
        }
        const stored = await User.findById(user._id).lean();
        assert.equal(stored.address.street, "1 Main St");
        assert.equal(stored.address.evil, undefined);
        assert.equal(stored.aadhar_card, "/uploads/documents/aadhar.jpg", "existing KYC values are left alone");
    });

    test("multipart update from older app builds still saves the address; KYC files are ignored", async () => {
        const user = await makeUser({ aadhar_card: null });
        const form = new FormData();
        form.append("address", JSON.stringify({ street: "s", area: "a", city: "c", state: "st" }));
        form.append("aadhar_card", new Blob(["fake"], { type: "image/png" }), "a.png");
        const res = await fetch(`${baseUrl}/api/user/update-profile/${user._id}`, {
            method: "PATCH",
            headers: { Authorization: `Bearer ${userToken(user)}` },
            body: form,
        });
        assert.equal(res.status, 200);
        const stored = await User.findById(user._id).lean();
        assert.equal(stored.address.city, "c");
        assert.equal(stored.aadhar_card, null);
    });

    test("malformed addresses are rejected", async () => {
        const user = await makeUser();
        for (const address of ["not json", ["a"], { street: 42 }, { city: "x".repeat(201) }]) {
            const res = await api("PATCH", `/api/user/update-profile/${user._id}`, { token: userToken(user), body: { address } });
            assert.equal(res.status, 400, JSON.stringify(address));
        }
    });

    test("the Authorization header wins over a stale token cookie from another account", async () => {
        const current = await makeUser({ gold_wallet: 5000, address: { street: "s", area: "a", city: "c", state: "st" } });
        const previous = await makeUser();
        const res = await api("POST", "/api/redemptions/create", {
            token: userToken(current),
            headers: { Cookie: `token=${userToken(previous)}` },
            body: { user_id: String(current._id), metal_type: "gold", amount: 1000 },
        });
        assert.equal(res.status, 201);
        const cookieOnly = await api("GET", `/api/user/${previous._id}`, { token: null, headers: { Cookie: `token=${userToken(previous)}` } });
        assert.equal(cookieOnly.status, 200, "cookie-only sessions keep working");
    });

    test("profile reads don't expose Aadhaar/PAN", async () => {
        const user = await makeUser();
        const res = await api("GET", `/api/user/${user._id}`, { token: userToken(user) });
        assert.equal(res.status, 200);
        assert.equal(res.body.data.aadhar_card, undefined);
        assert.equal(res.body.data.pan_card, undefined);
        assert.equal(res.body.data.otp, undefined);
    });
});

describe("ticket purchase", () => {
    const makeTournament = async ({ price = 10, count = 5, status = "ACTIVE" } = {}) => {
        const t = await Tournament.create({ name: `T-${Date.now()}-${Math.random()}`, ticket_price: price, status });
        await Ticket.insertMany(Array.from({ length: count }, (_, i) => ({
            number: i + 1, price, tournament_id: String(t._id), result: "SILVER_POINTS", silver_points: 1,
        })));
        return t;
    };

    test("charges the tournament price and reports the sold count", async () => {
        const t = await makeTournament({ price: 10, count: 5 });
        const user = await makeUser({ amount_wallet: 100 });
        const res = await api("POST", "/api/ticket/buy", {
            token: userToken(user),
            body: { ticketCount: 2, user_id: user.user_id, tournamentId: String(t._id), ticketPrice: 10 },
        });
        assert.equal(res.status, 200);
        assert.equal(res.body.data.length, 2);
        assert.equal((await User.findById(user._id).lean()).amount_wallet, 80);
        assert.equal((await Tournament.findById(t._id).lean()).tickets_sold, 2);
    });

    test("a client-supplied price that differs from the tournament's is refused", async () => {
        const t = await makeTournament({ price: 10, count: 5 });
        const user = await makeUser({ amount_wallet: 100 });
        const res = await api("POST", "/api/ticket/buy", {
            token: userToken(user),
            body: { ticketCount: 1, user_id: user.user_id, tournamentId: String(t._id), ticketPrice: 1 },
        });
        assert.equal(res.status, 409);
        assert.equal(res.body.code, "PRICE_CHANGED");
        assert.equal((await User.findById(user._id).lean()).amount_wallet, 100);
        assert.equal(await Ticket.countDocuments({ tournament_id: String(t._id), user: user.user_id }), 0);
    });

    test("closed tournaments and oversized purchases are refused", async () => {
        const closed = await makeTournament({ status: "INACTIVE" });
        const user = await makeUser({ amount_wallet: 10000 });
        const buy = (body) => api("POST", "/api/ticket/buy", { token: userToken(user), body: { user_id: user.user_id, ticketPrice: 10, ...body } });
        assert.equal((await buy({ ticketCount: 1, tournamentId: String(closed._id) })).status, 400);
        const open = await makeTournament();
        assert.equal((await buy({ ticketCount: 51, tournamentId: String(open._id) })).status, 400);
        assert.equal((await User.findById(user._id).lean()).amount_wallet, 10000);
    });

    test("concurrent buyers never end up holding tickets they didn't pay for", async () => {
        const t = await makeTournament({ price: 10, count: 7 });
        const buyers = await Promise.all(Array.from({ length: 8 }, () => makeUser({ amount_wallet: 100 })));
        await Promise.all(buyers.map((b) => api("POST", "/api/ticket/buy", {
            token: userToken(b),
            body: { ticketCount: 2, user_id: b.user_id, tournamentId: String(t._id), ticketPrice: 10 },
        })));
        for (const b of buyers) {
            const held = await Ticket.countDocuments({ tournament_id: String(t._id), user: b.user_id });
            const spent = 100 - (await User.findById(b._id).lean()).amount_wallet;
            assert.equal(spent, held * 10, `${b.user_id} holds ${held} tickets but paid ${spent}`);
        }
        const unsold = await Ticket.find({ tournament_id: String(t._id), user: "" }).lean();
        assert.ok(unsold.every((tk) => tk.claim_status === "PENDING"), "released tickets return to their unsold state");
    });
});

describe("user ticket routes (IDOR)", () => {
    test("cannot buy tickets or read the dashboard of another account", async () => {
        const victim = await makeUser({ amount_wallet: 1000 });
        const attacker = await makeUser();
        const buy = await api("POST", "/api/ticket/buy", {
            token: userToken(attacker),
            body: { ticketCount: 1, user_id: victim.user_id, tournamentId: String(new mongoose.Types.ObjectId()), ticketPrice: 10 },
        });
        assert.equal(buy.status, 403);
        assert.equal((await User.findById(victim._id).lean()).amount_wallet, 1000);

        const dash = await api("POST", "/api/ticket/user-dashboard", { token: userToken(attacker), body: { user_id: victim.user_id } });
        assert.equal(dash.status, 403);
        const own = await api("POST", "/api/ticket/user-dashboard", { token: userToken(victim), body: { user_id: victim.user_id } });
        assert.equal(own.status, 200);
    });
});

describe("dashboard", () => {
    test("summary and charts are computed from real data", async () => {
        await Transaction.create({ account_holder_name: "a", admin_name: "b", amount: 500, upi_id: "u@x", user_id: "APP-1", upi_transaction_id: `T-${Date.now()}-1`, status: "VERIFIED", type: "DEPOSIT" });
        await Transaction.create({ account_holder_name: "a", admin_name: "b", amount: 700, upi_id: "u@x", user_id: "APP-1", upi_transaction_id: `T-${Date.now()}-2`, status: "REJECTED", type: "DEPOSIT" });

        const summary = await api("GET", "/api/admin/user/dashboard");
        assert.equal(summary.status, 200);
        assert.equal(summary.body.data.verifiedDeposits, 500);
        assert.equal(summary.body.data.totalRevenue, 1200, "legacy KPI unchanged");

        const charts = await api("GET", "/api/admin/user/dashboard/charts?days=7");
        assert.equal(charts.status, 200);
        const d = charts.body.data;
        assert.equal(d.range.days, 7);
        assert.equal(d.range.granularity, "day");
        for (const key of ["userRegistrations", "verifiedDeposits", "claimsByStatus", "metalRedemptions", "ticketSalesByTournament"]) {
            assert.equal(d[key].available, true, `${key} should be available`);
        }
        assert.equal(d.userRegistrations.total, await User.countDocuments());
        assert.equal(d.verifiedDeposits.totalAmount, 500);
        assert.ok(d.userRegistrations.series.length >= 7 && d.userRegistrations.series.length <= 8);
        assert.equal(d.claimsByStatus.total, await Redemption.countDocuments());
        assert.ok(d.ticketSalesByTournament.breakdown.length > 0);

        const fallback = await api("GET", "/api/admin/user/dashboard/charts?days=12345");
        assert.equal(fallback.body.data.range.days, 30);
        assert.equal((await api("GET", "/api/admin/user/dashboard/charts?days=365")).body.data.range.granularity, "month");
    });
});

describe("user endpoints: authentication + ownership boundary", () => {
    const seedTickets = async () => {
        const tournament = await Tournament.create({ name: `Auth T ${Date.now()}-${Math.random()}` });
        const tid = String(tournament._id);
        const alice = await makeUser();
        const bob = await makeUser();
        await Ticket.insertMany([
            { number: 1, price: 10, tournament_id: tid, user: alice.user_id, result: "AMOUNT_POINTS" },
            { number: 2, price: 10, tournament_id: tid, user: bob.user_id, result: "AMOUNT_POINTS" },
            { number: 3, price: 10, tournament_id: tid, user: alice.user_id, result: "GOLD", winning_code: `GOLD_1_${tid}`, gold_weight: "1", claim_status: "CLAIMED" },
        ]);
        // The buy flow writes PURCHASED outside the schema enum; mimic it.
        await Ticket.collection.updateMany({ tournament_id: tid, number: { $in: [1, 2] } }, { $set: { claim_status: "PURCHASED" } });
        return { tid, alice, bob };
    };

    test("winners list requires login and returns only display fields", async () => {
        const { tid, alice } = await seedTickets();
        assert.equal((await api("GET", `/api/ticket/winners-list/${tid}`, { token: null })).status, 401);
        assert.equal((await api("GET", `/api/ticket/winners-list/${tid}`, { token: "garbage" })).status, 403);
        const res = await api("GET", `/api/ticket/winners-list/${tid}`, { token: userToken(alice) });
        assert.equal(res.status, 200);
        assert.equal(res.body.data.length, 1);
        assert.deepEqual(Object.keys(res.body.data[0]).sort(), ["_id", "gold_weight", "result", "user"]);
    });

    test("pending tickets: anonymous rejected, own tickets only, other user's id rejected", async () => {
        const { tid, alice, bob } = await seedTickets();
        assert.equal((await api("GET", `/api/ticket/get-pending-tickets/${tid}/${alice.user_id}`, { token: null })).status, 401);

        const own = await api("GET", `/api/ticket/get-pending-tickets/${tid}/${alice.user_id}`, { token: userToken(alice) });
        assert.equal(own.status, 200);
        assert.deepEqual(own.body.data.pendingTickets.map((t) => t.number), [1]);

        const noParam = await api("GET", `/api/ticket/get-pending-tickets/${tid}`, { token: userToken(bob) });
        assert.deepEqual(noParam.body.data.pendingTickets.map((t) => t.number), [2], "owner comes from the token");

        const stolen = await api("GET", `/api/ticket/get-pending-tickets/${tid}/${bob.user_id}`, { token: userToken(alice) });
        assert.equal(stolen.status, 403);

        const none = await makeUser();
        const empty = await api("GET", `/api/ticket/get-pending-tickets/${tid}`, { token: userToken(none) });
        assert.equal(empty.status, 200);
        assert.deepEqual(empty.body.data.pendingTickets, []);
    });

    test("orders: a user cannot read, pay, cancel or create another user's order", async () => {
        const alice = await makeUser();
        const bob = await makeUser();
        const orderId = `ORD-T-${Date.now()}`;
        await Order.collection.insertOne({ orderId, userId: alice._id, items: [], subtotal: 1, totalAmount: 1, status: "INITIATED", isActive: true });
        assert.equal((await api("GET", `/api/orders/${orderId}`, { token: userToken(bob) })).status, 404);
        assert.equal((await api("PUT", `/api/orders/${orderId}/payment`, { token: userToken(bob), body: { transactionId: "x" } })).status, 404);
        assert.equal((await api("PUT", `/api/orders/${orderId}/cancel`, { token: userToken(bob), body: { userId: String(bob._id) } })).status, 404);
        assert.equal((await api("PUT", `/api/orders/${orderId}/cancel`, { token: userToken(bob), body: { userId: String(alice._id) } })).status, 403);
        assert.equal((await api("POST", "/api/orders/create", { token: userToken(bob), body: { userId: String(alice._id) } })).status, 403);
        assert.notEqual((await api("GET", `/api/orders/${orderId}`, { token: userToken(alice) })).status, 404);
    });

    test("add-transaction records deposits only against the caller's own account", async () => {
        const alice = await makeUser();
        const bob = await makeUser();
        const body = { account_holder_name: "A", upi_id: "a@upi", admin_name: "x", amount: 10, upi_transaction_id: `UTR-${Date.now()}`, user_id: bob.user_id };
        assert.equal((await api("POST", "/api/user/add-transaction", { token: userToken(alice), body })).status, 403);
        assert.equal((await api("POST", "/api/user/add-transaction", { token: userToken(bob), body })).status, 201);
    });

    test("admin endpoints reject app-user tokens", async () => {
        const user = await makeUser();
        for (const path of ["/api/admin/user", "/api/admin/ticket?page=1", "/api/admin/redemptions", "/api/admin/user/dashboard/charts"]) {
            assert.equal((await api("GET", path, { token: userToken(user) })).status, 403, path);
        }
    });
});

describe("claims: submitter resolution", () => {
    const address = { street: "s", area: "a", city: "c", state: "st" };

    test("deleted users fall back to the creation snapshot; status says why", async () => {
        const gone = new mongoose.Types.ObjectId();
        const withSnap = await Redemption.create({ user_id: String(gone), metal_type: "gold", amount: 1000, delivery_address: address, created_by: "x", updated_by: "x", user_snapshot: { user_id: "GONE-1", user_name: "Gone User", email_id: "gone@example.com" } });
        const noSnap = await Redemption.create({ user_id: String(new mongoose.Types.ObjectId()), metal_type: "gold", amount: 1000, delivery_address: address, created_by: "x", updated_by: "x" });
        const byApp = await makeUser();
        const legacy = await Redemption.create({ user_id: byApp.user_id, metal_type: "silver", amount: 5000, delivery_address: address, created_by: "x", updated_by: "x" });

        const res = await api("GET", "/api/admin/redemptions");
        const row = (id) => res.body.data.find((r) => r._id === String(id));
        assert.equal(row(withSnap._id).user_status, "deleted");
        assert.equal(row(withSnap._id).user_details.user_name, "Gone User");
        assert.equal(row(withSnap._id).user_details.source, "snapshot");
        assert.equal(row(noSnap._id).user_status, "deleted");
        assert.equal(row(noSnap._id).user_details, null);
        assert.equal(row(legacy._id).user_status, "found", "app user_id references resolve too");
        assert.equal(row(legacy._id).user_details.email_id, byApp.email_id);
        assert.equal(row(legacy._id).user_snapshot, undefined);
        assert.equal(row(legacy._id).user_details.otp, undefined);
    });

    test("new claims store a submitter snapshot", async () => {
        const user = await makeUser({ gold_wallet: 5000, address });
        const res = await api("POST", "/api/redemptions/create", {
            token: userToken(user),
            body: { user_id: String(user._id), metal_type: "gold", amount: 1000, delivery_address: address },
        });
        assert.equal(res.status, 201);
        const saved = await Redemption.findById(res.body.data._id).lean();
        assert.deepEqual(saved.user_snapshot, { user_id: user.user_id, user_name: user.user_name, email_id: user.email_id });
    });

    test("claims ship to the saved profile address, not the (stale) address the app sends", async () => {
        const saved = { street: "New St", area: "New Area", city: "Chennai", state: "TN" };
        const user = await makeUser({ gold_wallet: 5000, address: saved });
        const res = await api("POST", "/api/redemptions/create", {
            token: userToken(user),
            body: { user_id: String(user._id), metal_type: "gold", amount: 1000, delivery_address: { street: "", area: "", city: "", state: "" } },
        });
        assert.equal(res.status, 201);
        assert.deepEqual(res.body.data.delivery_address, saved);
        assert.equal((await User.findById(user._id).lean()).gold_wallet, 4000);
    });

    test("claims without a complete profile address are rejected and nothing is debited", async () => {
        const user = await makeUser({ gold_wallet: 5000, address: { street: "s", city: "c" } });
        const res = await api("POST", "/api/redemptions/create", {
            token: userToken(user),
            body: { user_id: String(user._id), metal_type: "gold", amount: 1000, delivery_address: address },
        });
        assert.equal(res.status, 400);
        assert.equal(res.body.code, "ADDRESS_INCOMPLETE");
        assert.equal((await User.findById(user._id).lean()).gold_wallet, 5000);
    });

    test("concurrent claims can't redeem the same balance twice", async () => {
        const user = await makeUser({ silver_wallet: 5000, address });
        const body = { user_id: String(user._id), metal_type: "silver", amount: 5000, delivery_address: address };
        const results = await Promise.all(Array.from({ length: 6 }, () => api("POST", "/api/redemptions/create", { token: userToken(user), body })));
        assert.equal(results.filter((r) => r.status === 201).length, 1);
        assert.equal(await Redemption.countDocuments({ user_id: String(user._id) }), 1);
        assert.equal((await User.findById(user._id).lean()).silver_wallet, 0);
    });

    test("invalid metal types are rejected without touching wallets", async () => {
        const user = await makeUser({ silver_wallet: 9000, address });
        const res = await api("POST", "/api/redemptions/create", {
            token: userToken(user),
            body: { user_id: String(user._id), metal_type: "platinum", amount: 5000 },
        });
        assert.equal(res.status, 400);
        assert.equal((await User.findById(user._id).lean()).silver_wallet, 9000);
    });

    test("server-side claim pagination, filter and search", async () => {
        const user = await makeUser({ user_name: "claim-search-target" });
        for (let i = 0; i < 3; i++) {
            await Redemption.create({ user_id: String(user._id), metal_type: "gold", amount: 1000 + i, delivery_address: address, status: "processing", created_by: "x", updated_by: "x" });
        }
        const page = await api("GET", "/api/admin/redemptions?page=1&limit=2&status=processing&search=claim-search-target");
        assert.equal(page.status, 200);
        assert.equal(page.body.pagination.total, 3);
        assert.equal(page.body.data.length, 2);
        assert.ok(page.body.data.every((r) => r.user_details.user_name === "claim-search-target"));
        const unfiltered = await api("GET", "/api/admin/redemptions?page=1&limit=2");
        assert.equal(unfiltered.body.data.length, 2);
        assert.ok(unfiltered.body.pagination.total >= 3);
        assert.ok(unfiltered.body.data.every((r) => "user_status" in r));
    });

    test("admin cannot delete a user who still owns claims", async () => {
        const user = await makeUser();
        await Redemption.create({ user_id: String(user._id), metal_type: "gold", amount: 1000, delivery_address: address, created_by: "x", updated_by: "x" });
        const res = await api("DELETE", `/api/admin/user/${user._id}`);
        assert.equal(res.status, 409);
        assert.equal(res.body.data.claims, 1);
        assert.ok(await User.exists({ _id: user._id }));
        const free = await makeUser();
        assert.equal((await api("DELETE", `/api/admin/user/${free._id}`)).status, 200);
    });
});

describe("indexes back the hot admin/app queries", () => {
    const planUses = (explain) => JSON.stringify(explain.queryPlanner?.winningPlan ?? explain).includes("IXSCAN");

    test("ticket, transaction, tournament, game and claim queries use an index", async () => {
        await Promise.all([Ticket.syncIndexes(), Transaction.syncIndexes(), Tournament.syncIndexes(), Game.syncIndexes(), Redemption.syncIndexes()]);
        const tid = String(new mongoose.Types.ObjectId());
        const checks = {
            adminTicketPage: await Ticket.find({ tournament_id: tid }).sort({ number: 1, _id: 1 }).limit(10).explain(),
            adminTicketAll: await Ticket.find({}).sort({ number: 1, _id: 1 }).limit(10).explain(),
            appBuy: await Ticket.find({ user: "", tournament_id: tid, price: 10 }).explain(),
            appDashboard: await Ticket.find({ user: "APP-1" }).explain(),
            deposits: await Transaction.find({ status: "VERIFIED", type: "DEPOSIT" }).explain(),
            productTournaments: await Tournament.find({ products: { $in: [new mongoose.Types.ObjectId()] } }).explain(),
            tournamentGames: await Game.find({ tournaments: { $in: [new mongoose.Types.ObjectId()] } }).explain(),
            claimsByStatus: await Redemption.find({ status: "pending" }).sort({ created_at: -1 }).explain(),
        };
        for (const [name, explain] of Object.entries(checks)) assert.ok(planUses(explain), `${name} should use an index`);
    });
});
