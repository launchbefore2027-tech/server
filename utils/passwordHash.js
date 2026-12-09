// Admin password hashing with Node's built-in scrypt (no extra dependency).
// Stored format: "scrypt$<saltHex>$<hashHex>".
//
// Backward compatible: admin records created before hashing still hold the
// plaintext password. verifyPassword() accepts those (constant-time compare) and
// reports `needsRehash` so the login route can transparently upgrade them.

import crypto from "crypto";

const PREFIX = "scrypt";
const KEY_LEN = 64;

const scrypt = (password, salt) =>
    new Promise((resolve, reject) => {
        crypto.scrypt(String(password), salt, KEY_LEN, (err, key) => (err ? reject(err) : resolve(key)));
    });

export const isHashed = (stored) => typeof stored === "string" && stored.startsWith(`${PREFIX}$`);

export const hashPassword = async (password) => {
    const salt = crypto.randomBytes(16).toString("hex");
    const key = await scrypt(password, salt);
    return `${PREFIX}$${salt}$${key.toString("hex")}`;
};

const safeEqual = (a, b) => {
    const bufA = Buffer.from(String(a));
    const bufB = Buffer.from(String(b));
    if (bufA.length !== bufB.length) {
        // Still spend comparable time so length differences are not observable.
        crypto.timingSafeEqual(bufA, bufA);
        return false;
    }
    return crypto.timingSafeEqual(bufA, bufB);
};

export const verifyPassword = async (password, stored) => {
    if (typeof password !== "string" || typeof stored !== "string" || !stored) {
        return { valid: false, needsRehash: false };
    }
    if (isHashed(stored)) {
        const [, salt, hashHex] = stored.split("$");
        if (!salt || !hashHex) return { valid: false, needsRehash: false };
        const key = await scrypt(password, salt);
        const expected = Buffer.from(hashHex, "hex");
        const valid = expected.length === key.length && crypto.timingSafeEqual(expected, key);
        return { valid, needsRehash: false };
    }
    // Legacy plaintext record.
    const valid = safeEqual(password, stored);
    return { valid, needsRehash: valid };
};
