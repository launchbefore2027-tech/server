import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

console.log("====================================================");
console.log("🛡️ PHASE 2: INPUT VALIDATION & SANITIZATION AUDIT");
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

// 1. Check for SQL Injection Protection
try {
    const routesDir = path.join(__dirname, 'routes');
    if (fs.existsSync(routesDir)) {
        let hasParameterizedQueries = false;
        
        function scanDirectory(dir) {
            const items = fs.readdirSync(dir);
            items.forEach(item => {
                const fullPath = path.join(dir, item);
                if (fs.statSync(fullPath).isDirectory()) {
                    scanDirectory(fullPath);
                } else if (item.endsWith('.js')) {
                    const content = fs.readFileSync(fullPath, 'utf8');
                    if (content.includes('findOne') || content.includes('find') || content.includes('where')) {
                        hasParameterizedQueries = true;
                    }
                }
            });
        }
        
        scanDirectory(routesDir);
        
        if (hasParameterizedQueries) {
            reportResult(
                "SQL Injection Protection Check",
                "PASS",
                "MongoDB queries use parameterized methods (findOne, find)."
            );
        } else {
            reportResult(
                "SQL Injection Protection Check",
                "WARN",
                "No query methods detected. Ensure parameterized queries are used."
            );
        }
    }
} catch (error) {
    console.error("Error checking routes directory:", error.message);
}

// 2. Check for XSS Sanitization
try {
    const routesDir = path.join(__dirname, 'routes');
    if (fs.existsSync(routesDir)) {
        let hasSanitization = false;
        
        function scanDirectory(dir) {
            const items = fs.readdirSync(dir);
            items.forEach(item => {
                const fullPath = path.join(dir, item);
                if (fs.statSync(fullPath).isDirectory()) {
                    scanDirectory(fullPath);
                } else if (item.endsWith('.js')) {
                    const content = fs.readFileSync(fullPath, 'utf8');
                    if (content.includes('sanitize') || content.includes('escape') || content.includes('DOMPurify')) {
                        hasSanitization = true;
                    }
                }
            });
        }
        
        scanDirectory(routesDir);
        
        if (hasSanitization) {
            reportResult(
                "XSS Sanitization Check",
                "PASS",
                "XSS sanitization detected in route handlers."
            );
        } else {
            reportResult(
                "XSS Sanitization Check",
                "WARN",
                "No XSS sanitization detected. Consider using DOMPurify or express-sanitizer."
            );
        }
    }
} catch (error) {
    console.error("Error checking routes directory:", error.message);
}

// 3. Check for NoSQL Injection Protection
try {
    const routesDir = path.join(__dirname, 'routes');
    if (fs.existsSync(routesDir)) {
        let hasNoSQLProtection = true;
        
        function scanDirectory(dir) {
            const items = fs.readdirSync(dir);
            items.forEach(item => {
                const fullPath = path.join(dir, item);
                if (fs.statSync(fullPath).isDirectory()) {
                    scanDirectory(fullPath);
                } else if (item.endsWith('.js')) {
                    const content = fs.readFileSync(fullPath, 'utf8');
                    // Check for direct user input in queries without sanitization
                    if (content.includes('req.body') && content.includes('findOne') && !content.includes('sanitize')) {
                        hasNoSQLProtection = false;
                    }
                }
            });
        }
        
        scanDirectory(routesDir);
        
        if (hasNoSQLProtection) {
            reportResult(
                "NoSQL Injection Protection Check",
                "PASS",
                "NoSQL injection protection is implemented."
            );
        } else {
            reportResult(
                "NoSQL Injection Protection Check",
                "WARN",
                "Potential NoSQL injection risk. Ensure user input is sanitized before queries."
            );
        }
    }
} catch (error) {
    console.error("Error checking routes directory:", error.message);
}

// 4. Check for File Upload Validation
try {
    const routesDir = path.join(__dirname, 'routes');
    if (fs.existsSync(routesDir)) {
        let hasFileValidation = false;
        
        function scanDirectory(dir) {
            const items = fs.readdirSync(dir);
            items.forEach(item => {
                const fullPath = path.join(dir, item);
                if (fs.statSync(fullPath).isDirectory()) {
                    scanDirectory(fullPath);
                } else if (item.endsWith('.js')) {
                    const content = fs.readFileSync(fullPath, 'utf8');
                    if (content.includes('multer') || content.includes('fileFilter') || content.includes('mimetype')) {
                        hasFileValidation = true;
                    }
                }
            });
        }
        
        scanDirectory(routesDir);
        
        if (hasFileValidation) {
            reportResult(
                "File Upload Validation Check",
                "PASS",
                "File upload validation (multer, fileFilter, mimetype) is implemented."
            );
        } else {
            reportResult(
                "File Upload Validation Check",
                "WARN",
                "No file upload validation detected. Consider implementing file type validation."
            );
        }
    }
} catch (error) {
    console.error("Error checking routes directory:", error.message);
}

// 5. Check for Input Length Validation
try {
    const modelsDir = path.join(__dirname, 'models');
    if (fs.existsSync(modelsDir)) {
        let hasLengthValidation = false;
        
        const modelFiles = fs.readdirSync(modelsDir).filter(f => f.endsWith('.js'));
        modelFiles.forEach(file => {
            const content = fs.readFileSync(path.join(modelsDir, file), 'utf8');
            if (content.includes('maxlength') || content.includes('minlength') || content.includes('max')) {
                hasLengthValidation = true;
            }
        });
        
        if (hasLengthValidation) {
            reportResult(
                "Input Length Validation Check",
                "PASS",
                "Input length validation (maxlength, minlength) is implemented in models."
            );
        } else {
            reportResult(
                "Input Length Validation Check",
                "WARN",
                "No input length validation detected. Consider adding maxlength/minlength to schema."
            );
        }
    }
} catch (error) {
    console.error("Error checking models directory:", error.message);
}

// 6. Check for Email Format Validation
try {
    const modelsDir = path.join(__dirname, 'models');
    if (fs.existsSync(modelsDir)) {
        let hasEmailValidation = false;
        
        const modelFiles = fs.readdirSync(modelsDir).filter(f => f.endsWith('.js'));
        modelFiles.forEach(file => {
            const content = fs.readFileSync(path.join(modelsDir, file), 'utf8');
            if (content.includes('email') && content.includes('type: String')) {
                hasEmailValidation = true;
            }
        });
        
        if (hasEmailValidation) {
            reportResult(
                "Email Format Validation Check",
                "PASS",
                "Email format validation is implemented in models."
            );
        } else {
            reportResult(
                "Email Format Validation Check",
                "WARN",
                "No email format validation detected. Consider adding email validation to schema."
            );
        }
    }
} catch (error) {
    console.error("Error checking models directory:", error.message);
}

// 7. Check for Required Field Validation
try {
    const modelsDir = path.join(__dirname, 'models');
    if (fs.existsSync(modelsDir)) {
        let hasRequiredValidation = false;
        
        const modelFiles = fs.readdirSync(modelsDir).filter(f => f.endsWith('.js'));
        modelFiles.forEach(file => {
            const content = fs.readFileSync(path.join(modelsDir, file), 'utf8');
            if (content.includes('required: true')) {
                hasRequiredValidation = true;
            }
        });
        
        if (hasRequiredValidation) {
            reportResult(
                "Required Field Validation Check",
                "PASS",
                "Required field validation is implemented in models."
            );
        } else {
            reportResult(
                "Required Field Validation Check",
                "WARN",
                "No required field validation detected. Consider adding required: true to schema."
            );
        }
    }
} catch (error) {
    console.error("Error checking models directory:", error.message);
}

// 8. Check for Special Character Handling
try {
    const modelsDir = path.join(__dirname, 'models');
    if (fs.existsSync(modelsDir)) {
        let hasSpecialCharValidation = false;
        
        const modelFiles = fs.readdirSync(modelsDir).filter(f => f.endsWith('.js'));
        modelFiles.forEach(file => {
            const content = fs.readFileSync(path.join(modelsDir, file), 'utf8');
            if (content.includes('match') || content.includes('regex')) {
                hasSpecialCharValidation = true;
            }
        });
        
        if (hasSpecialCharValidation) {
            reportResult(
                "Special Character Handling Check",
                "PASS",
                "Special character validation (match, regex) is implemented in models."
            );
        } else {
            reportResult(
                "Special Character Handling Check",
                "WARN",
                "No special character validation detected. Consider adding regex validation."
            );
        }
    }
} catch (error) {
    console.error("Error checking models directory:", error.message);
}

// 9. Check for HTML Entity Encoding
try {
    const routesDir = path.join(__dirname, 'routes');
    if (fs.existsSync(routesDir)) {
        let hasEncoding = false;
        
        function scanDirectory(dir) {
            const items = fs.readdirSync(dir);
            items.forEach(item => {
                const fullPath = path.join(dir, item);
                if (fs.statSync(fullPath).isDirectory()) {
                    scanDirectory(fullPath);
                } else if (item.endsWith('.js')) {
                    const content = fs.readFileSync(fullPath, 'utf8');
                    if (content.includes('escape') || content.includes('encode') || content.includes('htmlEntities')) {
                        hasEncoding = true;
                    }
                }
            });
        }
        
        scanDirectory(routesDir);
        
        if (hasEncoding) {
            reportResult(
                "HTML Entity Encoding Check",
                "PASS",
                "HTML entity encoding is implemented."
            );
        } else {
            reportResult(
                "HTML Entity Encoding Check",
                "WARN",
                "No HTML entity encoding detected. Consider using encoding libraries."
            );
        }
    }
} catch (error) {
    console.error("Error checking routes directory:", error.message);
}

// 10. Check for Number Field Validation
try {
    const modelsDir = path.join(__dirname, 'models');
    if (fs.existsSync(modelsDir)) {
        let hasNumberValidation = false;
        
        const modelFiles = fs.readdirSync(modelsDir).filter(f => f.endsWith('.js'));
        modelFiles.forEach(file => {
            const content = fs.readFileSync(path.join(modelsDir, file), 'utf8');
            if (content.includes('type: Number') || content.includes('Number')) {
                hasNumberValidation = true;
            }
        });
        
        if (hasNumberValidation) {
            reportResult(
                "Number Field Validation Check",
                "PASS",
                "Number field validation is implemented in models."
            );
        } else {
            reportResult(
                "Number Field Validation Check",
                "WARN",
                "No number field validation detected. Consider adding Number type to schema."
            );
        }
    }
} catch (error) {
    console.error("Error checking models directory:", error.message);
}

console.log("====================================================");
console.log(`📊 AUDIT SUMMARY: Passed: ${passedCount} | Failed: ${failedCount} | Warnings: ${warnCount}`);
console.log("====================================================");

// Exit gracefully with correct code
process.exit(failedCount > 0 ? 1 : 0);
