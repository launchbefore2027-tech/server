import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

console.log("====================================================");
console.log("🎨 PHASE 8: FRONTEND PERFORMANCE & UX AUDIT");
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

// 1. Check for Code Splitting Configuration
try {
    const appDir = path.join(__dirname, '..', 'lucky_scratch_app');
    const viteConfigPath = path.join(appDir, 'vite.config.js') || path.join(appDir, 'vite.config.ts');
    
    if (fs.existsSync(viteConfigPath)) {
        const content = fs.readFileSync(viteConfigPath, 'utf8');
        const hasCodeSplitting = content.includes('splitChunks') || content.includes('manualChunks') || content.includes('build.rollupOptions');
        
        if (hasCodeSplitting) {
            reportResult(
                "Code Splitting Configuration Check",
                "PASS",
                "Code splitting configuration found in build config."
            );
        } else {
            reportResult(
                "Code Splitting Configuration Check",
                "WARN",
                "No explicit code splitting configuration found. Consider implementing code splitting to reduce initial bundle size."
            );
        }
    } else {
        reportResult(
            "Code Splitting Configuration Check",
            "WARN",
            "Build configuration file not found. Cannot verify code splitting configuration."
        );
    }
} catch (error) {
    console.error("Error checking build configuration:", error.message);
}

// 2. Check for Lazy Loading Implementation
try {
    const appDir = path.join(__dirname, '..', 'lucky_scratch_app');
    const srcDir = path.join(appDir, 'src');
    
    if (fs.existsSync(srcDir)) {
        let hasLazyLoading = false;
        let filesWithLazy = [];
        
        function scanDirectory(dir) {
            const items = fs.readdirSync(dir);
            items.forEach(item => {
                const fullPath = path.join(dir, item);
                if (fs.statSync(fullPath).isDirectory()) {
                    scanDirectory(fullPath);
                } else if (item.endsWith('.js') || item.endsWith('.jsx') || item.endsWith('.ts') || item.endsWith('.tsx')) {
                    const content = fs.readFileSync(fullPath, 'utf8');
                    if (content.includes('React.lazy') || content.includes('lazy(') || content.includes('Suspense')) {
                        hasLazyLoading = true;
                        filesWithLazy.push(fullPath);
                    }
                }
            });
        }
        
        scanDirectory(srcDir);
        
        if (hasLazyLoading) {
            reportResult(
                "Lazy Loading Implementation Check",
                "PASS",
                `Lazy loading implemented in: ${filesWithLazy.map(f => path.basename(f)).join(', ')}.`
            );
        } else {
            reportResult(
                "Lazy Loading Implementation Check",
                "WARN",
                "No lazy loading implementation detected. Consider using React.lazy() and Suspense for code splitting."
            );
        }
    }
} catch (error) {
    console.error("Error checking lazy loading:", error.message);
}

// 3. Check for Image Optimization
try {
    const appDir = path.join(__dirname, '..', 'lucky_scratch_app');
    const srcDir = path.join(appDir, 'src');
    
    if (fs.existsSync(srcDir)) {
        let hasImageOptimization = false;
        let hasLazyImages = false;
        
        function scanDirectory(dir) {
            const items = fs.readdirSync(dir);
            items.forEach(item => {
                const fullPath = path.join(dir, item);
                if (fs.statSync(fullPath).isDirectory()) {
                    scanDirectory(fullPath);
                } else if (item.endsWith('.js') || item.endsWith('.jsx') || item.endsWith('.ts') || item.endsWith('.tsx')) {
                    const content = fs.readFileSync(fullPath, 'utf8');
                    if (content.includes('loading="lazy"') || content.includes('IntersectionObserver')) {
                        hasLazyImages = true;
                    }
                    if (content.includes('webp') || content.includes('avif') || content.includes('next/image') || content.includes('image-optimization')) {
                        hasImageOptimization = true;
                    }
                }
            });
        }
        
        scanDirectory(srcDir);
        
        if (hasImageOptimization) {
            reportResult(
                "Image Optimization Check",
                "PASS",
                "Image optimization detected (WebP/AVIF formats or optimization libraries)."
            );
        } else {
            reportResult(
                "Image Optimization Check",
                "WARN",
                "No image optimization detected. Consider using modern image formats (WebP/AVIF) and image optimization libraries."
            );
        }
        
        if (hasLazyImages) {
            reportResult(
                "Image Lazy Loading Check",
                "PASS",
                "Image lazy loading implemented."
            );
        } else {
            reportResult(
                "Image Lazy Loading Check",
                "WARN",
                "No image lazy loading detected. Consider adding loading='lazy' to images below the fold."
            );
        }
    }
} catch (error) {
    console.error("Error checking image optimization:", error.message);
}

// 4. Check for Performance Optimization Hooks
try {
    const appDir = path.join(__dirname, '..', 'lucky_scratch_app');
    const srcDir = path.join(appDir, 'src');
    
    if (fs.existsSync(srcDir)) {
        let hasReactMemo = false;
        let hasUseMemo = false;
        let hasUseCallback = false;
        
        function scanDirectory(dir) {
            const items = fs.readdirSync(dir);
            items.forEach(item => {
                const fullPath = path.join(dir, item);
                if (fs.statSync(fullPath).isDirectory()) {
                    scanDirectory(fullPath);
                } else if (item.endsWith('.js') || item.endsWith('.jsx') || item.endsWith('.ts') || item.endsWith('.tsx')) {
                    const content = fs.readFileSync(fullPath, 'utf8');
                    if (content.includes('React.memo') || content.includes('memo(')) {
                        hasReactMemo = true;
                    }
                    if (content.includes('useMemo')) {
                        hasUseMemo = true;
                    }
                    if (content.includes('useCallback')) {
                        hasUseCallback = true;
                    }
                }
            });
        }
        
        scanDirectory(srcDir);
        
        if (hasReactMemo || hasUseMemo || hasUseCallback) {
            reportResult(
                "Performance Optimization Hooks Check",
                "PASS",
                `Performance optimization hooks detected: ${hasReactMemo ? 'React.memo ' : ''}${hasUseMemo ? 'useMemo ' : ''}${hasUseCallback ? 'useCallback' : ''}`
            );
        } else {
            reportResult(
                "Performance Optimization Hooks Check",
                "WARN",
                "No performance optimization hooks (React.memo, useMemo, useCallback) detected. Consider using them to prevent unnecessary re-renders."
            );
        }
    }
} catch (error) {
    console.error("Error checking performance hooks:", error.message);
}

// 5. Check for CSS Optimization
try {
    const appDir = path.join(__dirname, '..', 'lucky_scratch_app');
    const viteConfigPath = path.join(appDir, 'vite.config.js') || path.join(appDir, 'vite.config.ts');
    
    if (fs.existsSync(viteConfigPath)) {
        const content = fs.readFileSync(viteConfigPath, 'utf8');
        const hasTailwind = content.includes('tailwindcss') || content.includes('@tailwind');
        
        if (hasTailwind) {
            reportResult(
                "CSS Optimization Check",
                "PASS",
                "Tailwind CSS detected for optimized CSS generation."
            );
        } else {
            reportResult(
                "CSS Optimization Check",
                "WARN",
                "No CSS optimization framework detected. Consider using Tailwind CSS or CSS modules for optimized CSS."
            );
        }
    }
} catch (error) {
    console.error("Error checking CSS optimization:", error.message);
}

// 6. Check for Bundle Analysis Tools
try {
    const packageJsonPath = path.join(__dirname, '..', 'lucky_scratch_app', 'package.json');
    
    if (fs.existsSync(packageJsonPath)) {
        const content = fs.readFileSync(packageJsonPath, 'utf8');
        const hasBundleAnalyzer = content.includes('rollup-plugin-visualizer') || content.includes('webpack-bundle-analyzer');
        
        if (hasBundleAnalyzer) {
            reportResult(
                "Bundle Analysis Tools Check",
                "PASS",
                "Bundle analysis tool detected for monitoring bundle size."
            );
        } else {
            reportResult(
                "Bundle Analysis Tools Check",
                "WARN",
                "No bundle analysis tool detected. Consider adding rollup-plugin-visualizer to monitor bundle size."
            );
        }
    }
} catch (error) {
    console.error("Error checking package.json:", error.message);
}

// 7. Check for Service Worker / PWA
try {
    const appDir = path.join(__dirname, '..', 'lucky_scratch_app');
    const srcDir = path.join(appDir, 'src');
    
    if (fs.existsSync(srcDir)) {
        let hasServiceWorker = false;
        
        function scanDirectory(dir) {
            const items = fs.readdirSync(dir);
            items.forEach(item => {
                const fullPath = path.join(dir, item);
                if (fs.statSync(fullPath).isDirectory()) {
                    scanDirectory(fullPath);
                } else if (item.includes('service-worker') || item.includes('sw.js')) {
                    hasServiceWorker = true;
                }
            });
        }
        
        scanDirectory(srcDir);
        
        if (hasServiceWorker) {
            reportResult(
                "Service Worker / PWA Check",
                "PASS",
                "Service worker detected for offline capabilities and caching."
            );
        } else {
            reportResult(
                "Service Worker / PWA Check",
                "WARN",
                "No service worker detected. Consider implementing PWA features for better performance and offline support."
            );
        }
    }
} catch (error) {
    console.error("Error checking service worker:", error.message);
}

console.log("====================================================");
console.log(`📊 AUDIT SUMMARY: Passed: ${passedCount} | Failed: ${failedCount} | Warnings: ${warnCount}`);
console.log("====================================================");

// Exit gracefully with correct code
process.exit(failedCount > 0 ? 1 : 0);
