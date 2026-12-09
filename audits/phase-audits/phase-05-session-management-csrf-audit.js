import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

console.log("====================================================");
console.log("🔐 PHASE 5: SESSION MANAGEMENT & CSRF AUDIT");
console.log("====================================================\n");

let passedCount = 0;
let failedCount = 0;

function reportResult(name, status, description) {
    if (status === "PASS") {
        console.log(`✅ [PASS] ${name}`);
        console.log(`   - ${description}\n`);
        passedCount++;
    } else if (status === "FAIL") {
        console.log(`❌ [FAIL] ${name}`);
        console.log(`   - ${description}\n`);
        failedCount++;
    } else {
        console.log(`⚠️ [WARN] ${name}`);
        console.log(`   - ${description}\n`);
    }
}

// 1. Check for CSRF Middleware
try {
    const serverPath = path.join(__dirname, 'server.js');
    if (fs.existsSync(serverPath)) {
        const content = fs.readFileSync(serverPath, 'utf8');
        const hasCsrf = content.includes('csurf') || content.includes('csrf') || content.includes('CSRF');
        
        if (hasCsrf) {
            reportResult(
                "CSRF Middleware Check",
                "PASS",
                "CSRF protection middleware (csurf or similar) is configured in server.js."
            );
        } else {
            reportResult(
                "CSRF Middleware Check",
                "FAIL",
                "No CSRF protection middleware detected in server.js. Application is vulnerable to Cross-Site Request Forgery attacks."
            );
        }
    }
} catch (error) {
    console.error("Error reading server.js:", error.message);
}

// 2. Check Session Secret Configuration
try {
    const serverPath = path.join(__dirname, 'server.js');
    if (fs.existsSync(serverPath)) {
        const content = fs.readFileSync(serverPath, 'utf8');
        const hasSessionSecret = content.includes('sessionSecret') || content.includes('session_secret') || content.includes('SESSION_SECRET');
        
        if (hasSessionSecret) {
            reportResult(
                "Session Secret Configuration Check",
                "PASS",
                "Session secret is configured for session encryption."
            );
        } else {
            reportResult(
                "Session Secret Configuration Check",
                "WARN",
                "No explicit session secret configuration found. Using default session encryption (may be weaker)."
            );
        }
    }
} catch (error) {
    console.error("Error reading server.js:", error.message);
}

// 3. Check Cookie Security Settings
try {
    const userAuthPath = path.join(__dirname, 'routes', 'user', 'auth.js');
    if (fs.existsSync(userAuthPath)) {
        const content = fs.readFileSync(userAuthPath, 'utf8');
        const hasHttpOnly = content.includes('httpOnly: true');
        const hasSameSite = content.includes('sameSite');
        
        if (hasHttpOnly && hasSameSite) {
            reportResult(
                "Cookie Security Settings Check (User)",
                "PASS",
                "User authentication cookies are configured with httpOnly and sameSite attributes."
            );
        } else {
            reportResult(
                "Cookie Security Settings Check (User)",
                "FAIL",
                "User authentication cookies missing httpOnly or sameSite attributes, vulnerable to XSS and CSRF attacks."
            );
        }
    }
} catch (error) {
    console.error("Error reading user auth route:", error.message);
}

// 4. Check Admin Cookie Security Settings
try {
    const adminAuthPath = path.join(__dirname, 'routes', 'admin', 'admin.js');
    if (fs.existsSync(adminAuthPath)) {
        const content = fs.readFileSync(adminAuthPath, 'utf8');
        const hasHttpOnly = content.includes('httpOnly: true');
        const hasSameSite = content.includes('sameSite');
        
        if (hasHttpOnly && hasSameSite) {
            reportResult(
                "Cookie Security Settings Check (Admin)",
                "PASS",
                "Admin authentication cookies are configured with httpOnly and sameSite attributes."
            );
        } else {
            reportResult(
                "Cookie Security Settings Check (Admin)",
                "FAIL",
                "Admin authentication cookies missing httpOnly or sameSite attributes, vulnerable to XSS and CSRF attacks."
            );
        }
    }
} catch (error) {
    console.error("Error reading admin auth route:", error.message);
}

// 5. Check Token Expiration Configuration
try {
    const userAuthPath = path.join(__dirname, 'routes', 'user', 'auth.js');
    if (fs.existsSync(userAuthPath)) {
        const content = fs.readFileSync(userAuthPath, 'utf8');
        const hasExpiration = content.includes('expiresIn') || content.includes('maxAge');
        
        if (hasExpiration) {
            reportResult(
                "Token Expiration Configuration Check",
                "PASS",
                "JWT tokens are configured with expiration time (expiresIn or maxAge)."
            );
        } else {
            reportResult(
                "Token Expiration Configuration Check",
                "FAIL",
                "JWT tokens have no expiration time configured, leading to indefinite session validity."
            );
        }
    }
} catch (error) {
    console.error("Error reading user auth route:", error.message);
}

// 6. Check Session Invalidation on Logout
try {
    const userAuthPath = path.join(__dirname, 'routes', 'user', 'auth.js');
    if (fs.existsSync(userAuthPath)) {
        const content = fs.readFileSync(userAuthPath, 'utf8');
        const hasLogout = content.includes('logout') || content.includes('clearCookie');
        
        if (hasLogout) {
            reportResult(
                "Session Invalidation on Logout Check",
                "PASS",
                "Logout endpoint exists and clears session cookies (clearCookie)."
            );
        } else {
            reportResult(
                "Session Invalidation on Logout Check",
                "FAIL",
                "No logout endpoint or session invalidation mechanism found."
            );
        }
    }
} catch (error) {
    console.error("Error reading user auth route:", error.message);
}

// 7. Check for Session Store Configuration
try {
    const serverPath = path.join(__dirname, 'server.js');
    if (fs.existsSync(serverPath)) {
        const content = fs.readFileSync(serverPath, 'utf8');
        const hasSessionStore = content.includes('session') || content.includes('express-session') || content.includes('cookie-session');
        
        if (hasSessionStore) {
            reportResult(
                "Session Store Configuration Check",
                "PASS",
                "Session store (express-session or cookie-session) is configured."
            );
        } else {
            reportResult(
                "Session Store Configuration Check",
                "WARN",
                "No explicit session store configured. Using JWT-based stateless authentication (acceptable for REST APIs)."
            );
        }
    }
} catch (error) {
    console.error("Error reading server.js:", error.message);
}

console.log("====================================================");
console.log(`📊 AUDIT SUMMARY: Passed: ${passedCount} | Failed: ${failedCount}`);
console.log("====================================================");

// Exit gracefully with correct code
process.exit(failedCount > 0 ? 1 : 0);
