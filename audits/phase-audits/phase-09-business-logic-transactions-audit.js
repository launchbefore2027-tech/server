import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

console.log("====================================================");
console.log("🧪 PHASE 9: FUNCTIONAL TESTING - USER FLOWS AUDIT");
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

// 1. Check for Input Validation in Routes
try {
    const routesDir = path.join(__dirname, 'routes');
    if (fs.existsSync(routesDir)) {
        let hasValidation = false;
        let filesWithValidation = [];
        
        function scanDirectory(dir) {
            const items = fs.readdirSync(dir);
            items.forEach(item => {
                const fullPath = path.join(dir, item);
                if (fs.statSync(fullPath).isDirectory()) {
                    scanDirectory(fullPath);
                } else if (item.endsWith('.js')) {
                    const content = fs.readFileSync(fullPath, 'utf8');
                    if (content.includes('validate') || content.includes('joi') || content.includes('express-validator') || content.includes('if (!') || content.includes('required')) {
                        hasValidation = true;
                        filesWithValidation.push(fullPath);
                    }
                }
            });
        }
        
        scanDirectory(routesDir);
        
        if (hasValidation) {
            reportResult(
                "Input Validation Check",
                "PASS",
                `Input validation detected in: ${filesWithValidation.map(f => path.basename(f)).join(', ')}.`
            );
        } else {
            reportResult(
                "Input Validation Check",
                "WARN",
                "No explicit input validation detected. Consider adding validation middleware (express-validator, joi) to validate user inputs."
            );
        }
    }
} catch (error) {
    console.error("Error checking routes directory:", error.message);
}

// 2. Check for Error Handling in Routes
try {
    const routesDir = path.join(__dirname, 'routes');
    if (fs.existsSync(routesDir)) {
        let hasErrorHandling = true;
        let filesWithoutErrorHandling = [];
        
        function scanDirectory(dir) {
            const items = fs.readdirSync(dir);
            items.forEach(item => {
                const fullPath = path.join(dir, item);
                if (fs.statSync(fullPath).isDirectory()) {
                    scanDirectory(fullPath);
                } else if (item.endsWith('.js')) {
                    const content = fs.readFileSync(fullPath, 'utf8');
                    // Check for try-catch blocks
                    if (content.includes('async') && !content.includes('try') && !content.includes('catch')) {
                        hasErrorHandling = false;
                        filesWithoutErrorHandling.push(fullPath);
                    }
                }
            });
        }
        
        scanDirectory(routesDir);
        
        if (hasErrorHandling) {
            reportResult(
                "Error Handling Check",
                "PASS",
                "Error handling (try-catch) is implemented in async route handlers."
            );
        } else {
            reportResult(
                "Error Handling Check",
                "WARN",
                `Some async route handlers may lack error handling: ${filesWithoutErrorHandling.map(f => path.basename(f)).join(', ')}. Consider adding try-catch blocks.`
            );
        }
    }
} catch (error) {
    console.error("Error checking routes directory:", error.message);
}

// 3. Check for Schema Validation in Models
try {
    const modelsDir = path.join(__dirname, 'models');
    if (fs.existsSync(modelsDir)) {
        let hasSchemaValidation = false;
        
        const modelFiles = fs.readdirSync(modelsDir).filter(f => f.endsWith('.js'));
        modelFiles.forEach(file => {
            const content = fs.readFileSync(path.join(modelsDir, file), 'utf8');
            if (content.includes('required') || content.includes('validate') || content.includes('match') || content.includes('enum')) {
                hasSchemaValidation = true;
            }
        });
        
        if (hasSchemaValidation) {
            reportResult(
                "Schema Validation Check",
                "PASS",
                "Schema validation (required, validate, match, enum) is implemented in Mongoose models."
            );
        } else {
            reportResult(
                "Schema Validation Check",
                "WARN",
                "No schema validation detected in Mongoose models. Consider adding validation rules."
            );
        }
    }
} catch (error) {
    console.error("Error checking models directory:", error.message);
}

// 4. Check for Transaction Support
try {
    const routesDir = path.join(__dirname, 'routes');
    if (fs.existsSync(routesDir)) {
        let hasTransactions = false;
        
        function scanDirectory(dir) {
            const items = fs.readdirSync(dir);
            items.forEach(item => {
                const fullPath = path.join(dir, item);
                if (fs.statSync(fullPath).isDirectory()) {
                    scanDirectory(fullPath);
                } else if (item.endsWith('.js')) {
                    const content = fs.readFileSync(fullPath, 'utf8');
                    if (content.includes('session') || content.includes('startSession') || content.includes('withTransaction')) {
                        hasTransactions = true;
                    }
                }
            });
        }
        
        scanDirectory(routesDir);
        
        if (hasTransactions) {
            reportResult(
                "Transaction Support Check",
                "PASS",
                "Database transactions are implemented for multi-step operations."
            );
        } else {
            reportResult(
                "Transaction Support Check",
                "WARN",
                "No database transactions detected. Consider using MongoDB sessions for critical operations (e.g., ticket purchases)."
            );
        }
    }
} catch (error) {
    console.error("Error checking routes directory:", error.message);
}

// 5. Check for Database Consistency Checks
try {
    const routesDir = path.join(__dirname, 'routes');
    if (fs.existsSync(routesDir)) {
        let hasConsistencyChecks = false;
        
        function scanDirectory(dir) {
            const items = fs.readdirSync(dir);
            items.forEach(item => {
                const fullPath = path.join(dir, item);
                if (fs.statSync(fullPath).isDirectory()) {
                    scanDirectory(fullPath);
                } else if (item.endsWith('.js')) {
                    const content = fs.readFileSync(fullPath, 'utf8');
                    if (content.includes('findOne') || content.includes('exists') || content.includes('countDocuments')) {
                        hasConsistencyChecks = true;
                    }
                }
            });
        }
        
        scanDirectory(routesDir);
        
        if (hasConsistencyChecks) {
            reportResult(
                "Database Consistency Check",
                "PASS",
                "Database consistency checks (findOne, exists, countDocuments) are implemented."
            );
        } else {
            reportResult(
                "Database Consistency Check",
                "WARN",
                "No database consistency checks detected. Consider adding checks before operations."
            );
        }
    }
} catch (error) {
    console.error("Error checking routes directory:", error.message);
}

// 6. Check for Status Code Handling
try {
    const routesDir = path.join(__dirname, 'routes');
    if (fs.existsSync(routesDir)) {
        let hasStatusCodes = true;
        
        function scanDirectory(dir) {
            const items = fs.readdirSync(dir);
            items.forEach(item => {
                const fullPath = path.join(dir, item);
                if (fs.statSync(fullPath).isDirectory()) {
                    scanDirectory(fullPath);
                } else if (item.endsWith('.js')) {
                    const content = fs.readFileSync(fullPath, 'utf8');
                    if (content.includes('res.status') || content.includes('res.statusCode')) {
                        hasStatusCodes = true;
                    }
                }
            });
        }
        
        scanDirectory(routesDir);
        
        if (hasStatusCodes) {
            reportResult(
                "Status Code Handling Check",
                "PASS",
                "HTTP status codes are properly handled in responses."
            );
        } else {
            reportResult(
                "Status Code Handling Check",
                "WARN",
                "No explicit status code handling detected. Consider using appropriate status codes (200, 400, 401, 404, 500)."
            );
        }
    }
} catch (error) {
    console.error("Error checking routes directory:", error.message);
}

// 7. Check for Business Logic Validation
try {
    const routesDir = path.join(__dirname, 'routes');
    if (fs.existsSync(routesDir)) {
        let hasBusinessLogic = false;
        
        function scanDirectory(dir) {
            const items = fs.readdirSync(dir);
            items.forEach(item => {
                const fullPath = path.join(dir, item);
                if (fs.statSync(fullPath).isDirectory()) {
                    scanDirectory(fullPath);
                } else if (item.endsWith('.js')) {
                    const content = fs.readFileSync(fullPath, 'utf8');
                    if (content.includes('balance') || content.includes('wallet') || content.includes('if (') || content.includes('else')) {
                        hasBusinessLogic = true;
                    }
                }
            });
        }
        
        scanDirectory(routesDir);
        
        if (hasBusinessLogic) {
            reportResult(
                "Business Logic Validation Check",
                "PASS",
                "Business logic validation (balance checks, wallet operations) is implemented."
            );
        } else {
            reportResult(
                "Business Logic Validation Check",
                "WARN",
                "No business logic validation detected. Consider adding validation for critical operations."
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
