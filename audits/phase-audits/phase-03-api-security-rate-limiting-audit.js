import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

console.log("====================================================");
console.log("🔒 PHASE 3: API SECURITY & RATE LIMITING AUDIT");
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

// 1. Check for Rate Limiting Implementation
try {
    const serverPath = path.join(__dirname, 'server.js');
    if (fs.existsSync(serverPath)) {
        const content = fs.readFileSync(serverPath, 'utf8');
        const hasRateLimit = content.includes('rateLimit') || content.includes('express-rate-limit');
        
        if (hasRateLimit) {
            reportResult(
                "Rate Limiting Implementation Check",
                "PASS",
                "Rate limiting middleware is implemented."
            );
        } else {
            reportResult(
                "Rate Limiting Implementation Check",
                "FAIL",
                "CRITICAL: Rate limiting is completely absent. API is vulnerable to abuse and DoS attacks."
            );
        }
    }
} catch (error) {
    console.error("Error checking server.js:", error.message);
}

// 2. Check for CORS Configuration
try {
    const serverPath = path.join(__dirname, 'server.js');
    if (fs.existsSync(serverPath)) {
        const content = fs.readFileSync(serverPath, 'utf8');
        const hasCORS = content.includes('cors') || content.includes('Access-Control-Allow-Origin');
        
        if (hasCORS) {
            reportResult(
                "CORS Configuration Check",
                "PASS",
                "CORS middleware is configured."
            );
        } else {
            reportResult(
                "CORS Configuration Check",
                "WARN",
                "No CORS configuration detected. Consider implementing CORS for API security."
            );
        }
    }
} catch (error) {
    console.error("Error checking server.js:", error.message);
}

// 3. Check for HTTP Security Headers (Helmet)
try {
    const serverPath = path.join(__dirname, 'server.js');
    if (fs.existsSync(serverPath)) {
        const content = fs.readFileSync(serverPath, 'utf8');
        const hasHelmet = content.includes('helmet') || content.includes('X-Frame-Options');
        
        if (hasHelmet) {
            reportResult(
                "HTTP Security Headers Check",
                "PASS",
                "HTTP security headers (Helmet) are implemented."
            );
        } else {
            reportResult(
                "HTTP Security Headers Check",
                "FAIL",
                "HIGH: HTTP security headers (Helmet) are missing. Consider implementing Helmet middleware."
            );
        }
    }
} catch (error) {
    console.error("Error checking server.js:", error.message);
}

// 4. Check for API Authentication Middleware
try {
    const serverPath = path.join(__dirname, 'server.js');
    if (fs.existsSync(serverPath)) {
        const content = fs.readFileSync(serverPath, 'utf8');
        const hasAuthMiddleware = content.includes('authenticate') || content.includes('verifyToken') || content.includes('auth');
        
        if (hasAuthMiddleware) {
            reportResult(
                "API Authentication Middleware Check",
                "PASS",
                "API authentication middleware is implemented."
            );
        } else {
            reportResult(
                "API Authentication Middleware Check",
                "WARN",
                "No API authentication middleware detected. Consider implementing authentication for protected endpoints."
            );
        }
    }
} catch (error) {
    console.error("Error checking server.js:", error.message);
}

// 5. Check for Error Handling in API Routes
try {
    const routesDir = path.join(__dirname, 'routes');
    if (fs.existsSync(routesDir)) {
        let hasErrorHandling = false;
        
        function scanDirectory(dir) {
            const items = fs.readdirSync(dir);
            items.forEach(item => {
                const fullPath = path.join(dir, item);
                if (fs.statSync(fullPath).isDirectory()) {
                    scanDirectory(fullPath);
                } else if (item.endsWith('.js')) {
                    const content = fs.readFileSync(fullPath, 'utf8');
                    if (content.includes('try') && content.includes('catch')) {
                        hasErrorHandling = true;
                    }
                }
            });
        }
        
        scanDirectory(routesDir);
        
        if (hasErrorHandling) {
            reportResult(
                "API Error Handling Check",
                "PASS",
                "Error handling is implemented in API routes."
            );
        } else {
            reportResult(
                "API Error Handling Check",
                "WARN",
                "No error handling detected in API routes. Consider implementing try-catch blocks."
            );
        }
    }
} catch (error) {
    console.error("Error checking routes directory:", error.message);
}

// 6. Check for Input Validation in API Routes
try {
    const routesDir = path.join(__dirname, 'routes');
    if (fs.existsSync(routesDir)) {
        let hasInputValidation = false;
        
        function scanDirectory(dir) {
            const items = fs.readdirSync(dir);
            items.forEach(item => {
                const fullPath = path.join(dir, item);
                if (fs.statSync(fullPath).isDirectory()) {
                    scanDirectory(fullPath);
                } else if (item.endsWith('.js')) {
                    const content = fs.readFileSync(fullPath, 'utf8');
                    if (content.includes('validate') || content.includes('required') || content.includes('if (!')) {
                        hasInputValidation = true;
                    }
                }
            });
        }
        
        scanDirectory(routesDir);
        
        if (hasInputValidation) {
            reportResult(
                "API Input Validation Check",
                "PASS",
                "Input validation is implemented in API routes."
            );
        } else {
            reportResult(
                "API Input Validation Check",
                "WARN",
                "No input validation detected in API routes. Consider adding validation."
            );
        }
    }
} catch (error) {
    console.error("Error checking routes directory:", error.message);
}

// 7. Check for API Response Size Limits
try {
    const serverPath = path.join(__dirname, 'server.js');
    if (fs.existsSync(serverPath)) {
        const content = fs.readFileSync(serverPath, 'utf8');
        const hasSizeLimit = content.includes('limit') || content.includes('bodyLimit') || content.includes('express.json');
        
        if (hasSizeLimit) {
            reportResult(
                "API Response Size Limit Check",
                "PASS",
                "API request/response size limits are configured."
            );
        } else {
            reportResult(
                "API Response Size Limit Check",
                "WARN",
                "No API request/response size limits detected. Consider implementing size limits."
            );
        }
    }
} catch (error) {
    console.error("Error checking server.js:", error.message);
}

// 8. Check for API Timeout Configuration
try {
    const serverPath = path.join(__dirname, 'server.js');
    if (fs.existsSync(serverPath)) {
        const content = fs.readFileSync(serverPath, 'utf8');
        const hasTimeout = content.includes('timeout') || content.includes('connectTimeoutMS');
        
        if (hasTimeout) {
            reportResult(
                "API Timeout Configuration Check",
                "PASS",
                "API timeout configuration is implemented."
            );
        } else {
            reportResult(
                "API Timeout Configuration Check",
                "WARN",
                "No API timeout configuration detected. Consider implementing timeouts."
            );
        }
    }
} catch (error) {
    console.error("Error checking server.js:", error.message);
}

// 9. Check for Sensitive Data Exposure in Error Messages
try {
    const routesDir = path.join(__dirname, 'routes');
    if (fs.existsSync(routesDir)) {
        let hasSensitiveExposure = false;
        
        function scanDirectory(dir) {
            const items = fs.readdirSync(dir);
            items.forEach(item => {
                const fullPath = path.join(dir, item);
                if (fs.statSync(fullPath).isDirectory()) {
                    scanDirectory(fullPath);
                } else if (item.endsWith('.js')) {
                    const content = fs.readFileSync(fullPath, 'utf8');
                    if (content.includes('stack') || content.includes('password') && content.includes('res.send')) {
                        hasSensitiveExposure = true;
                    }
                }
            });
        }
        
        scanDirectory(routesDir);
        
        if (!hasSensitiveExposure) {
            reportResult(
                "Sensitive Data Exposure Check",
                "PASS",
                "No sensitive data exposure detected in error messages."
            );
        } else {
            reportResult(
                "Sensitive Data Exposure Check",
                "WARN",
                "Potential sensitive data exposure in error messages. Consider sanitizing error responses."
            );
        }
    }
} catch (error) {
    console.error("Error checking routes directory:", error.message);
}

// 10. Check for API Versioning
try {
    const routesDir = path.join(__dirname, 'routes');
    if (fs.existsSync(routesDir)) {
        const items = fs.readdirSync(routesDir);
        const hasVersioning = items.some(item => item.includes('v1') || item.includes('v2') || item.includes('api'));
        
        if (hasVersioning) {
            reportResult(
                "API Versioning Check",
                "PASS",
                "API versioning is implemented."
            );
        } else {
            reportResult(
                "API Versioning Check",
                "WARN",
                "No API versioning detected. Consider implementing API versioning for future compatibility."
            );
        }
    }
} catch (error) {
    console.error("Error checking routes directory:", error.message);
}

console.log("====================================================");
console.log(`📊 AUDIT SUMMARY: Passed: ${passedCount} | Failed: ${failedCount} | Warnings: ${warnCount}`);
console.log("====================================================");

// Exit gracefully with correct code
process.exit(failedCount > 0 ? 1 : 0);
