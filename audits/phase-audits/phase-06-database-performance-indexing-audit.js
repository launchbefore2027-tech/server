import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

console.log("====================================================");
console.log("🗄️ PHASE 6: DATABASE PERFORMANCE & INDEXING AUDIT");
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

// 1. Check for MongoDB Index Definitions
try {
    const modelsDir = path.join(__dirname, 'models');
    if (fs.existsSync(modelsDir)) {
        const modelFiles = fs.readdirSync(modelsDir).filter(f => f.endsWith('.js'));
        let hasIndexes = false;
        let indexedFields = [];
        
        modelFiles.forEach(file => {
            const content = fs.readFileSync(path.join(modelsDir, file), 'utf8');
            if (content.includes('index:') || content.includes('createIndex') || content.includes('Schema.index')) {
                hasIndexes = true;
                // Extract field names from index definitions
                const indexMatches = content.match(/index:\s*{([^}]+)}/g);
                if (indexMatches) {
                    indexMatches.forEach(match => {
                        indexedFields.push(match);
                    });
                }
            }
        });
        
        if (hasIndexes) {
            reportResult(
                "MongoDB Index Definitions Check",
                "PASS",
                `Index definitions found in models. Indexed fields: ${indexedFields.length > 0 ? indexedFields.join(', ') : 'various fields'}`
            );
        } else {
            reportResult(
                "MongoDB Index Definitions Check",
                "WARN",
                "No explicit index definitions found in model files. Queries may be using default _id index only, leading to slow performance on large datasets."
            );
        }
    }
} catch (error) {
    console.error("Error checking models directory:", error.message);
}

// 2. Check for N+1 Query Patterns
try {
    const routesDir = path.join(__dirname, 'routes');
    if (fs.existsSync(routesDir)) {
        let hasNPlus1Pattern = false;
        let filesWithNPlus1 = [];
        
        function scanDirectory(dir) {
            const items = fs.readdirSync(dir);
            items.forEach(item => {
                const fullPath = path.join(dir, item);
                if (fs.statSync(fullPath).isDirectory()) {
                    scanDirectory(fullPath);
                } else if (item.endsWith('.js')) {
                    const content = fs.readFileSync(fullPath, 'utf8');
                    // Look for patterns that suggest N+1 queries
                    // Pattern: forEach with find/findOne inside
                    if (content.includes('.forEach') && (content.includes('.find(') || content.includes('.findOne('))) {
                        hasNPlus1Pattern = true;
                        filesWithNPlus1.push(fullPath);
                    }
                }
            });
        }
        
        scanDirectory(routesDir);
        
        if (hasNPlus1Pattern) {
            reportResult(
                "N+1 Query Pattern Check",
                "WARN",
                `Potential N+1 query patterns detected in: ${filesWithNPlus1.map(f => path.basename(f)).join(', ')}. Consider using populate() or aggregation pipelines instead.`
            );
        } else {
            reportResult(
                "N+1 Query Pattern Check",
                "PASS",
                "No obvious N+1 query patterns detected in route files."
            );
        }
    }
} catch (error) {
    console.error("Error checking routes directory:", error.message);
}

// 3. Check for Connection Pooling Configuration
try {
    const serverPath = path.join(__dirname, 'server.js');
    if (fs.existsSync(serverPath)) {
        const content = fs.readFileSync(serverPath, 'utf8');
        const hasPoolConfig = content.includes('poolSize') || content.includes('maxPoolSize') || content.includes('minPoolSize');
        
        if (hasPoolConfig) {
            reportResult(
                "MongoDB Connection Pooling Check",
                "PASS",
                "Connection pool configuration found in server.js."
            );
        } else {
            reportResult(
                "MongoDB Connection Pooling Check",
                "WARN",
                "No explicit connection pool configuration found. Using MongoDB default pool size (10). Consider configuring pool size based on expected load."
            );
        }
    }
} catch (error) {
    console.error("Error reading server.js:", error.message);
}

// 4. Check for Query Optimization (limit, skip, select)
try {
    const routesDir = path.join(__dirname, 'routes');
    if (fs.existsSync(routesDir)) {
        let hasOptimizedQueries = false;
        let hasUnoptimizedQueries = false;
        
        function scanDirectory(dir) {
            const items = fs.readdirSync(dir);
            items.forEach(item => {
                const fullPath = path.join(dir, item);
                if (fs.statSync(fullPath).isDirectory()) {
                    scanDirectory(fullPath);
                } else if (item.endsWith('.js')) {
                    const content = fs.readFileSync(fullPath, 'utf8');
                    // Check for .find() without .limit()
                    const hasFindWithoutLimit = content.includes('.find(') && !content.includes('.limit(');
                    if (hasFindWithoutLimit) {
                        hasUnoptimizedQueries = true;
                    }
                    // Check for queries with optimization
                    if (content.includes('.limit(') || content.includes('.select(') || content.includes('.skip(')) {
                        hasOptimizedQueries = true;
                    }
                }
            });
        }
        
        scanDirectory(routesDir);
        
        if (hasOptimizedQueries && !hasUnoptimizedQueries) {
            reportResult(
                "Query Optimization Check",
                "PASS",
                "Queries use optimization techniques (limit, select, skip)."
            );
        } else if (hasUnoptimizedQueries) {
            reportResult(
                "Query Optimization Check",
                "WARN",
                "Some .find() queries may be missing .limit() clauses, which could return large result sets and impact performance."
            );
        } else {
            reportResult(
                "Query Optimization Check",
                "WARN",
                "No query optimization techniques detected. Consider adding .limit(), .select(), and .skip() to improve performance."
            );
        }
    }
} catch (error) {
    console.error("Error checking routes directory:", error.message);
}

// 5. Check for Aggregation Pipeline Usage
try {
    const routesDir = path.join(__dirname, 'routes');
    if (fs.existsSync(routesDir)) {
        let hasAggregation = false;
        
        function scanDirectory(dir) {
            const items = fs.readdirSync(dir);
            items.forEach(item => {
                const fullPath = path.join(dir, item);
                if (fs.statSync(fullPath).isDirectory()) {
                    scanDirectory(fullPath);
                } else if (item.endsWith('.js')) {
                    const content = fs.readFileSync(fullPath, 'utf8');
                    if (content.includes('.aggregate(') || content.includes('aggregate(')) {
                        hasAggregation = true;
                    }
                }
            });
        }
        
        scanDirectory(routesDir);
        
        if (hasAggregation) {
            reportResult(
                "Aggregation Pipeline Usage Check",
                "PASS",
                "Aggregation pipelines are used for complex queries."
            );
        } else {
            reportResult(
                "Aggregation Pipeline Usage Check",
                "WARN",
                "No aggregation pipelines detected. Consider using aggregation for complex data transformations and analytics."
            );
        }
    }
} catch (error) {
    console.error("Error checking routes directory:", error.message);
}

// 6. Check for Pagination Implementation
try {
    const routesDir = path.join(__dirname, 'routes');
    if (fs.existsSync(routesDir)) {
        let hasPagination = false;
        
        function scanDirectory(dir) {
            const items = fs.readdirSync(dir);
            items.forEach(item => {
                const fullPath = path.join(dir, item);
                if (fs.statSync(fullPath).isDirectory()) {
                    scanDirectory(fullPath);
                } else if (item.endsWith('.js')) {
                    const content = fs.readFileSync(fullPath, 'utf8');
                    if (content.includes('page') && content.includes('limit')) {
                        hasPagination = true;
                    }
                }
            });
        }
        
        scanDirectory(routesDir);
        
        if (hasPagination) {
            reportResult(
                "Pagination Implementation Check",
                "PASS",
                "Pagination is implemented in API routes."
            );
        } else {
            reportResult(
                "Pagination Implementation Check",
                "WARN",
                "No pagination implementation detected. Consider adding pagination to list endpoints to improve performance with large datasets."
            );
        }
    }
} catch (error) {
    console.error("Error checking routes directory:", error.message);
}

// 7. Check for Database Connection Error Handling
try {
    const serverPath = path.join(__dirname, 'server.js');
    if (fs.existsSync(serverPath)) {
        const content = fs.readFileSync(serverPath, 'utf8');
        const hasErrorHandling = content.includes('error') && content.includes('connect') && (content.includes('catch') || content.includes('onerror'));
        
        if (hasErrorHandling) {
            reportResult(
                "Database Connection Error Handling Check",
                "PASS",
                "Database connection error handling is implemented."
            );
        } else {
            reportResult(
                "Database Connection Error Handling Check",
                "WARN",
                "Database connection error handling may be incomplete. Consider adding proper error handling for connection failures."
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
