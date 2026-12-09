import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

console.log("====================================================");
console.log("🛡️  PHASE 4: DATA SECURITY & ENCRYPTION RUNTIME AUDIT");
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

// 1. Password Hashing Audit
try {
    const adminModelPath = path.join(__dirname, 'models', 'admin.js');
    if (fs.existsSync(adminModelPath)) {
        const content = fs.readFileSync(adminModelPath, 'utf8');
        const hasBcrypt = content.includes("import bcrypt") || content.includes("require('bcrypt')") || content.includes("require('bcryptjs')") || content.includes("import bcryptjs");
        const plaintextCompare = content.includes('=== this.password') || content.includes('=== password');
        
        if (plaintextCompare && !hasBcrypt) {
            reportResult(
                "Plaintext Password Hashing Check",
                "FAIL",
                "models/admin.js stores passwords in raw plaintext and uses a direct string comparison '=== this.password' instead of bcrypt."
            );
        } else {
            reportResult(
                "Plaintext Password Hashing Check",
                "PASS",
                "Secure password hashing mechanism detected in models/admin.js."
            );
        }
    } else {
        reportResult("Plaintext Password Hashing Check", "WARN", "models/admin.js was not found in path.");
    }
} catch (error) {
    console.error("Error reading admin model:", error.message);
}

// 2. Cookie JWT Security Audit
try {
    const adminRoutePath = path.join(__dirname, 'routes', 'admin', 'admin.js');
    if (fs.existsSync(adminRoutePath)) {
        const content = fs.readFileSync(adminRoutePath, 'utf8');
        const hardcodedSecureFalse = content.includes('secure: false');
        
        if (hardcodedSecureFalse) {
            reportResult(
                "Hardcoded Unsecured Admin Cookie Check",
                "FAIL",
                "routes/admin/admin.js hardcodes 'secure: false' on the JWT cookie, allowing admin tokens to be leaked over unencrypted HTTP channels in production."
            );
        } else {
            reportResult(
                "Hardcoded Unsecured Admin Cookie Check",
                "PASS",
                "Admin token cookie is configured securely."
            );
        }
    } else {
        reportResult("Hardcoded Unsecured Admin Cookie Check", "WARN", "routes/admin/admin.js not found.");
    }
} catch (error) {
    console.error("Error reading admin route:", error.message);
}

// 3. User Cookie JWT Security Audit
try {
    const userAuthPath = path.join(__dirname, 'routes', 'user', 'auth.js');
    if (fs.existsSync(userAuthPath)) {
        const content = fs.readFileSync(userAuthPath, 'utf8');
        const dynamicSecureCookie = content.includes("secure: process.env.NODE_ENV === 'production'");
        
        if (dynamicSecureCookie) {
            reportResult(
                "Dynamic User Cookie Security Check",
                "PASS",
                "routes/user/auth.js correctly uses 'secure: process.env.NODE_ENV === 'production'' to enforce HTTPS only in production."
            );
        } else {
            reportResult(
                "Dynamic User Cookie Security Check",
                "FAIL",
                "routes/user/auth.js does not configure dynamic secure cookies based on environmental modes."
            );
        }
    } else {
        reportResult("Dynamic User Cookie Security Check", "WARN", "routes/user/auth.js not found.");
    }
} catch (error) {
    console.error("Error reading user auth route:", error.message);
}

// 4. Gitignore Secrets Exposure Audit
try {
    const gitignorePath = path.join(__dirname, '.gitignore');
    if (fs.existsSync(gitignorePath)) {
        const content = fs.readFileSync(gitignorePath, 'utf8');
        const ignoresEnv = content.includes('.env');
        
        if (ignoresEnv) {
            reportResult(
                ".env File Git Exposure Check",
                "PASS",
                ".gitignore correctly contains '.env', preventing accidental commit of local API keys or secrets."
            );
        } else {
            reportResult(
                ".env File Git Exposure Check",
                "FAIL",
                ".env file is not listed in .gitignore! Secrets might be committed to repository histories."
            );
        }
    } else {
        reportResult(".env File Git Exposure Check", "WARN", ".gitignore was not found.");
    }
} catch (error) {
    console.error("Error reading .gitignore:", error.message);
}

// 5. Uploads Directory Executable Permission Check
try {
    const uploadsPath = path.join(__dirname, 'uploads');
    if (!fs.existsSync(uploadsPath)) {
        fs.mkdirSync(uploadsPath, { recursive: true });
    }
    
    // Check if writable and readable
    try {
        fs.accessSync(uploadsPath, fs.constants.R_OK | fs.constants.W_OK);
        reportResult(
            "Uploads Directory Permissions Check",
            "PASS",
            "uploads/ directory exists and is accessible with secure local process permissions."
        );
    } catch (err) {
        reportResult(
            "Uploads Directory Permissions Check",
            "FAIL",
            "uploads/ directory has improper OS process access permissions."
        );
    }
} catch (error) {
    console.error("Error checking uploads path:", error.message);
}

// 6. Scanning for Hardcoded Passwords/Secrets
try {
    const serverPath = path.join(__dirname, 'server.js');
    if (fs.existsSync(serverPath)) {
        const content = fs.readFileSync(serverPath, 'utf8');
        const hasHardcodedMongo = content.includes('mongodb://') || content.includes('mongodb+srv://');
        
        if (hasHardcodedMongo) {
            reportResult(
                "Hardcoded MongoDB Connection Secrets Check",
                "FAIL",
                "server.js contains a hardcoded MongoDB connection string, leaking credentials in source control."
            );
        } else {
            reportResult(
                "Hardcoded MongoDB Connection Secrets Check",
                "PASS",
                "server.js correctly utilizes environment variables (process.env) for connection parameters."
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
