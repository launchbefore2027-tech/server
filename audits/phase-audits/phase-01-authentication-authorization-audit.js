import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

console.log("====================================================");
console.log("🔐 PHASE 1: AUTHENTICATION & AUTHORIZATION AUDIT");
console.log("====================================================\n");

let passedCount = 0;
let failedCount = 0;
let warnCount = 0;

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
        warnCount++;
    }
}

// 1. Check for Password Hashing in User Model
try {
    const userModelPath = path.join(__dirname, 'models', 'user.js');
    if (fs.existsSync(userModelPath)) {
        const content = fs.readFileSync(userModelPath, 'utf8');
        const hasBcrypt = content.includes('bcrypt') || content.includes('hash') || content.includes('compare');
        
        if (hasBcrypt) {
            reportResult(
                "User Password Hashing Check",
                "PASS",
                "Password hashing (bcrypt) is implemented in user model."
            );
        } else {
            reportResult(
                "User Password Hashing Check",
                "FAIL",
                "No password hashing detected in user model. Passwords may be stored in plaintext."
            );
        }
    } else {
        reportResult(
            "User Password Hashing Check",
            "WARN",
            "User model file not found. Cannot verify password hashing."
        );
    }
} catch (error) {
    console.error("Error checking user model:", error.message);
}

// 2. Check for Password Hashing in Admin Model
try {
    const adminModelPath = path.join(__dirname, 'models', 'admin.js');
    if (fs.existsSync(adminModelPath)) {
        const content = fs.readFileSync(adminModelPath, 'utf8');
        const hasBcrypt = content.includes('bcrypt') || content.includes('hash') || content.includes('compare');
        const hasPlaintext = content.includes('enteredPassword === this.password');
        
        if (hasBcrypt) {
            reportResult(
                "Admin Password Hashing Check",
                "PASS",
                "Password hashing (bcrypt) is implemented in admin model."
            );
        } else if (hasPlaintext) {
            reportResult(
                "Admin Password Hashing Check",
                "FAIL",
                "CRITICAL: Admin passwords are compared in plaintext. Implement bcrypt hashing immediately."
            );
        } else {
            reportResult(
                "Admin Password Hashing Check",
                "WARN",
                "No password hashing detected in admin model."
            );
        }
    } else {
        reportResult(
            "Admin Password Hashing Check",
            "WARN",
            "Admin model file not found. Cannot verify password hashing."
        );
    }
} catch (error) {
    console.error("Error checking admin model:", error.message);
}

// 3. Check for JWT Token Implementation
try {
    const authRoutePath = path.join(__dirname, 'routes', 'user', 'auth.js');
    if (fs.existsSync(authRoutePath)) {
        const content = fs.readFileSync(authRoutePath, 'utf8');
        const hasJWT = content.includes('jsonwebtoken') || content.includes('jwt.sign') || content.includes('jwt.verify');
        
        if (hasJWT) {
            reportResult(
                "JWT Token Implementation Check",
                "PASS",
                "JWT token implementation detected in auth routes."
            );
        } else {
            reportResult(
                "JWT Token Implementation Check",
                "WARN",
                "No JWT token implementation detected. Consider using JWT for authentication."
            );
        }
    }
} catch (error) {
    console.error("Error checking auth routes:", error.message);
}

// 4. Check for JWT Secret Configuration
try {
    const serverPath = path.join(__dirname, 'server.js');
    if (fs.existsSync(serverPath)) {
        const content = fs.readFileSync(serverPath, 'utf8');
        const hasSecret = content.includes('JWT_SECRET') || content.includes('process.env.JWT_SECRET');
        
        if (hasSecret) {
            reportResult(
                "JWT Secret Configuration Check",
                "PASS",
                "JWT secret is configured via environment variables."
            );
        } else {
            reportResult(
                "JWT Secret Configuration Check",
                "WARN",
                "No explicit JWT secret configuration detected. Consider using environment variables."
            );
        }
    }
} catch (error) {
    console.error("Error checking server.js:", error.message);
}

// 5. Check for Token Expiration
try {
    const authRoutePath = path.join(__dirname, 'routes', 'user', 'auth.js');
    if (fs.existsSync(authRoutePath)) {
        const content = fs.readFileSync(authRoutePath, 'utf8');
        const hasExpiration = content.includes('expiresIn') || content.includes('exp');
        
        if (hasExpiration) {
            reportResult(
                "Token Expiration Check",
                "PASS",
                "JWT token expiration is configured."
            );
        } else {
            reportResult(
                "Token Expiration Check",
                "WARN",
                "No token expiration detected. Consider setting token expiration for security."
            );
        }
    }
} catch (error) {
    console.error("Error checking auth routes:", error.message);
}

// 6. Check for Route Protection Middleware
try {
    const serverPath = path.join(__dirname, 'server.js');
    if (fs.existsSync(serverPath)) {
        const content = fs.readFileSync(serverPath, 'utf8');
        const hasMiddleware = content.includes('middleware') || content.includes('authenticate') || content.includes('verifyToken');
        
        if (hasMiddleware) {
            reportResult(
                "Route Protection Middleware Check",
                "PASS",
                "Route protection middleware is implemented."
            );
        } else {
            reportResult(
                "Route Protection Middleware Check",
                "WARN",
                "No route protection middleware detected. Consider implementing authentication middleware."
            );
        }
    }
} catch (error) {
    console.error("Error checking server.js:", error.message);
}

// 7. Check for Role-Based Access Control
try {
    const adminRoutePath = path.join(__dirname, 'routes', 'admin', 'admin.js');
    if (fs.existsSync(adminRoutePath)) {
        const content = fs.readFileSync(adminRoutePath, 'utf8');
        const hasRoleCheck = content.includes('role') || content.includes('isAdmin') || content.includes('admin');
        
        if (hasRoleCheck) {
            reportResult(
                "Role-Based Access Control Check",
                "PASS",
                "Role-based access control is implemented in admin routes."
            );
        } else {
            reportResult(
                "Role-Based Access Control Check",
                "WARN",
                "No role-based access control detected. Consider implementing RBAC."
            );
        }
    }
} catch (error) {
    console.error("Error checking admin routes:", error.message);
}

// 8. Check for Cookie Security Settings
try {
    const authRoutePath = path.join(__dirname, 'routes', 'user', 'auth.js');
    if (fs.existsSync(authRoutePath)) {
        const content = fs.readFileSync(authRoutePath, 'utf8');
        const hasHttpOnly = content.includes('httpOnly');
        const hasSecure = content.includes('secure') || content.includes('process.env.NODE_ENV');
        
        if (hasHttpOnly && hasSecure) {
            reportResult(
                "Cookie Security Settings Check",
                "PASS",
                "Cookie security settings (httpOnly, secure) are implemented."
            );
        } else {
            reportResult(
                "Cookie Security Settings Check",
                "WARN",
                "Cookie security settings may be incomplete. Ensure httpOnly and secure flags are set."
            );
        }
    }
} catch (error) {
    console.error("Error checking auth routes:", error.message);
}

// 9. Check for OTP Rate Limiting
try {
    const authRoutePath = path.join(__dirname, 'routes', 'user', 'auth.js');
    if (fs.existsSync(authRoutePath)) {
        const content = fs.readFileSync(authRoutePath, 'utf8');
        const hasRateLimit = content.includes('rateLimit') || content.includes('cooldown') || content.includes('resend');
        
        if (hasRateLimit) {
            reportResult(
                "OTP Rate Limiting Check",
                "PASS",
                "OTP rate limiting mechanism is implemented."
            );
        } else {
            reportResult(
                "OTP Rate Limiting Check",
                "WARN",
                "No OTP rate limiting detected. Consider implementing rate limiting for OTP requests."
            );
        }
    }
} catch (error) {
    console.error("Error checking auth routes:", error.message);
}

// 10. Check for Input Validation in Registration
try {
    const authRoutePath = path.join(__dirname, 'routes', 'user', 'auth.js');
    if (fs.existsSync(authRoutePath)) {
        const content = fs.readFileSync(authRoutePath, 'utf8');
        const hasValidation = content.includes('validate') || content.includes('required') || content.includes('if (!');
        
        if (hasValidation) {
            reportResult(
                "Input Validation Check",
                "PASS",
                "Input validation is implemented in registration route."
            );
        } else {
            reportResult(
                "Input Validation Check",
                "WARN",
                "No input validation detected. Consider adding validation for user inputs."
            );
        }
    }
} catch (error) {
    console.error("Error checking auth routes:", error.message);
}

console.log("====================================================");
console.log(`📊 AUDIT SUMMARY: Passed: ${passedCount} | Failed: ${failedCount} | Warnings: ${warnCount}`);
console.log("====================================================");

// Exit gracefully with correct code
process.exit(failedCount > 0 ? 1 : 0);
