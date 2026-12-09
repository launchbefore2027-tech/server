import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

console.log("====================================================");
console.log("⚡ PHASE 7: API PERFORMANCE & RESPONSE TIME AUDIT");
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

// 1. Check for Response Compression Middleware
try {
    const serverPath = path.join(__dirname, 'server.js');
    if (fs.existsSync(serverPath)) {
        const content = fs.readFileSync(serverPath, 'utf8');
        const hasCompression = content.includes('compression') || content.includes('gzip') || content.includes('compress');
        
        if (hasCompression) {
            reportResult(
                "Response Compression Middleware Check",
                "PASS",
                "Response compression middleware (compression/gzip) is configured in server.js."
            );
        } else {
            reportResult(
                "Response Compression Middleware Check",
                "WARN",
                "No response compression middleware detected. Consider adding compression middleware to reduce payload sizes and improve response times."
            );
        }
    }
} catch (error) {
    console.error("Error reading server.js:", error.message);
}

// 2. Check for Caching Implementation
try {
    const serverPath = path.join(__dirname, 'server.js');
    if (fs.existsSync(serverPath)) {
        const content = fs.readFileSync(serverPath, 'utf8');
        const hasCaching = content.includes('cache') || content.includes('redis') || content.includes('memcached');
        
        if (hasCaching) {
            reportResult(
                "Caching Implementation Check",
                "PASS",
                "Caching mechanism (Redis/Memcached/in-memory) is configured in server.js."
            );
        } else {
            reportResult(
                "Caching Implementation Check",
                "WARN",
                "No caching mechanism detected. Consider implementing caching for frequently accessed data to improve API response times."
            );
        }
    }
} catch (error) {
    console.error("Error reading server.js:", error.message);
}

// 3. Check for Rate Limiting (already checked in Phase 3, but relevant for performance)
try {
    const serverPath = path.join(__dirname, 'server.js');
    if (fs.existsSync(serverPath)) {
        const content = fs.readFileSync(serverPath, 'utf8');
        const hasRateLimit = content.includes('rateLimit') || content.includes('express-rate-limit');
        
        if (hasRateLimit) {
            reportResult(
                "Rate Limiting Check",
                "PASS",
                "Rate limiting middleware is configured to prevent API abuse and ensure fair resource allocation."
            );
        } else {
            reportResult(
                "Rate Limiting Check",
                "WARN",
                "No rate limiting middleware detected. Consider adding rate limiting to prevent API abuse and ensure performance under load."
            );
        }
    }
} catch (error) {
    console.error("Error reading server.js:", error.message);
}

// 4. Check for Async/Await Usage in Routes
try {
    const routesDir = path.join(__dirname, 'routes');
    if (fs.existsSync(routesDir)) {
        let hasAsyncAwait = true;
        let filesWithoutAsync = [];
        
        function scanDirectory(dir) {
            const items = fs.readdirSync(dir);
            items.forEach(item => {
                const fullPath = path.join(dir, item);
                if (fs.statSync(fullPath).isDirectory()) {
                    scanDirectory(fullPath);
                } else if (item.endsWith('.js')) {
                    const content = fs.readFileSync(fullPath, 'utf8');
                    // Check for database operations without async/await
                    if (content.includes('.find(') || content.includes('.findOne(') || content.includes('.save(')) {
                        if (!content.includes('async') && !content.includes('await')) {
                            hasAsyncAwait = false;
                            filesWithoutAsync.push(fullPath);
                        }
                    }
                }
            });
        }
        
        scanDirectory(routesDir);
        
        if (hasAsyncAwait) {
            reportResult(
                "Async/Await Usage Check",
                "PASS",
                "Async/await is properly used for asynchronous operations in route handlers."
            );
        } else {
            reportResult(
                "Async/Await Usage Check",
                "WARN",
                `Some route files may not use async/await for database operations: ${filesWithoutAsync.map(f => path.basename(f)).join(', ')}. This can lead to callback hell and performance issues.`
            );
        }
    }
} catch (error) {
    console.error("Error checking routes directory:", error.message);
}

// 5. Check for Response Time Logging
try {
    const serverPath = path.join(__dirname, 'server.js');
    if (fs.existsSync(serverPath)) {
        const content = fs.readFileSync(serverPath, 'utf8');
        const hasLogging = content.includes('morgan') || content.includes('response-time') || content.includes('logger');
        
        if (hasLogging) {
            reportResult(
                "Response Time Logging Check",
                "PASS",
                "Response time logging middleware (morgan/custom logger) is configured."
            );
        } else {
            reportResult(
                "Response Time Logging Check",
                "WARN",
                "No response time logging detected. Consider adding logging to monitor API response times and identify slow endpoints."
            );
        }
    }
} catch (error) {
    console.error("Error reading server.js:", error.message);
}

// 6. Check for JSON Response Middleware
try {
    const serverPath = path.join(__dirname, 'server.js');
    if (fs.existsSync(serverPath)) {
        const content = fs.readFileSync(serverPath, 'utf8');
        const hasJsonMiddleware = content.includes('express.json()') || content.includes('bodyParser.json()');
        
        if (hasJsonMiddleware) {
            reportResult(
                "JSON Response Middleware Check",
                "PASS",
                "JSON body parser middleware is configured for efficient JSON request/response handling."
            );
        } else {
            reportResult(
                "JSON Response Middleware Check",
                "WARN",
                "No JSON body parser middleware detected. Consider adding express.json() for efficient JSON handling."
            );
        }
    }
} catch (error) {
    console.error("Error reading server.js:", error.message);
}

// 7. Check for Environment-Based Configuration
try {
    const serverPath = path.join(__dirname, 'server.js');
    if (fs.existsSync(serverPath)) {
        const content = fs.readFileSync(serverPath, 'utf8');
        const hasEnvConfig = content.includes('process.env.NODE_ENV') || content.includes('process.env.PORT');
        
        if (hasEnvConfig) {
            reportResult(
                "Environment-Based Configuration Check",
                "PASS",
                "Environment-based configuration is used for different deployment environments."
            );
        } else {
            reportResult(
                "Environment-Based Configuration Check",
                "WARN",
                "No environment-based configuration detected. Consider using environment variables for different deployment environments."
            );
        }
    }
} catch (error) {
    console.error("Error reading server.js:", error.message);
}

console.log("====================================================");
console.log(`📊 AUDIT SUMMARY: Passed: ${passedCount} | Failed: ${failedCount} | Warnings: ${warnCount}`);
console.log("====================================================");

// Exit gracefully with correct code
process.exit(failedCount > 0 ? 1 : 0);
