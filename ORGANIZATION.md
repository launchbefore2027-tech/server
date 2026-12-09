# Lucky Scratch Server - Organized Structure

## Overview

This document describes the reorganized folder structure for the Lucky Scratch server, including audits, tests, and utility scripts.

## Folder Structure

```
lucky_scratch_server/
├── audits/
│   └── phase-audits/
│       ├── phase-01-authentication-authorization-audit.js
│       ├── phase-02-input-validation-sanitization-audit.js
│       ├── phase-03-api-security-rate-limiting-audit.js
│       ├── phase-04-data-security-encryption-audit.js
│       ├── phase-05-session-management-csrf-audit.js
│       ├── phase-06-database-performance-indexing-audit.js
│       ├── phase-07-api-performance-response-time-audit.js
│       ├── phase-08-frontend-performance-ux-audit.js
│       └── phase-09-business-logic-transactions-audit.js
├── test/
│   ├── sms/
│   │   ├── msg91-direct-test.cjs
│   │   ├── msg91-retry-test.cjs
│   │   └── twilio-test.cjs
│   ├── otp/
│   │   ├── otp-workflow-test.js
│   │   ├── sendgrid-otp-test.js
│   │   └── toggleable-otp-test.js
│   └── phone-numbers/
│       ├── new-number-test.js
│       └── original-number-test.js
├── scripts/
│   ├── user-management/
│   │   ├── create-rich-test-user.js
│   │   └── create-test-user.js
│   └── utilities/
│       ├── delete-user-tickets.js
│       ├── get-admin.js
│       ├── get-otp.js
│       └── import-mongodb-data.js
├── config/
├── constants/
├── controllers/
├── models/
├── routes/
├── utils/
└── server.js
```

## Directory Descriptions

### `audits/phase-audits/`

Contains all 10-phase security and performance audit scripts. Each audit script is a comprehensive Node.js scanner that analyzes the codebase for specific security and performance controls.

**Naming Convention:** `phase-{XX}-{audit-name}-audit.js`

**Execution:**
```bash
# Run a specific phase audit
node audits/phase-audits/phase-01-authentication-authorization-audit.js

# Run all phase audits (from server root)
for file in audits/phase-audits/*.js; do node "$file"; done
```

**Audit Scripts:**
1. **Phase 01:** Authentication & Authorization Audit
2. **Phase 02:** Input Validation & Sanitization Audit
3. **Phase 03:** API Security & Rate Limiting Audit
4. **Phase 04:** Data Security & Encryption Audit
5. **Phase 05:** Session Management & CSRF Audit
6. **Phase 06:** Database Performance & Indexing Audit
7. **Phase 07:** API Performance & Response Time Audit
8. **Phase 08:** Frontend Performance & UX Audit
9. **Phase 09:** Business Logic & Transactions Audit

### `test/`

Contains all test files organized by category.

#### `test/sms/`

SMS provider integration tests for MSG91 and Twilio.

**Files:**
- `msg91-direct-test.cjs` - Direct MSG91 API test
- `msg91-retry-test.cjs` - MSG91 retry mechanism test
- `twilio-test.cjs` - Twilio SMS provider test

**Execution:**
```bash
# Run SMS tests
node test/sms/msg91-direct-test.cjs
node test/sms/msg91-retry-test.cjs
node test/sms/twilio-test.cjs
```

#### `test/otp/`

OTP generation and verification tests including SendGrid email OTP.

**Files:**
- `otp-workflow-test.js` - Complete OTP workflow test
- `sendgrid-otp-test.js` - SendGrid email OTP test
- `toggleable-otp-test.js` - Toggleable OTP provider test

**Execution:**
```bash
# Run OTP tests
node test/otp/otp-workflow-test.js
node test/otp/sendgrid-otp-test.js
node test/otp/toggleable-otp-test.js
```

#### `test/phone-numbers/`

Phone number validation and testing utilities.

**Files:**
- `new-number-test.js` - New phone number validation test
- `original-number-test.js` - Original phone number validation test

**Execution:**
```bash
# Run phone number tests
node test/phone-numbers/new-number-test.js
node test/phone-numbers/original-number-test.js
```

### `scripts/`

Contains utility scripts for user management and data operations.

#### `scripts/user-management/`

User creation and management scripts.

**Files:**
- `create-rich-test-user.js` - Create test user with rich data
- `create-test-user.js` - Create basic test user

**Execution:**
```bash
# Create test users
node scripts/user-management/create-test-user.js
node scripts/user-management/create-rich-test-user.js
```

#### `scripts/utilities/`

General utility scripts for data operations and debugging.

**Files:**
- `delete-user-tickets.js` - Delete all tickets for a user
- `get-admin.js` - Retrieve admin information
- `get-otp.js` - Retrieve OTP information
- `import-mongodb-data.js` - Import data into MongoDB

**Execution:**
```bash
# Run utility scripts
node scripts/utilities/delete-user-tickets.js
node scripts/utilities/get-admin.js
node scripts/utilities/get-otp.js
node scripts/utilities/import-mongodb-data.js
```

## Benefits of New Structure

1. **Clear Separation:** Audits, tests, and scripts are now in separate directories
2. **Logical Grouping:** Related files are grouped together by function
3. **Descriptive Naming:** File names clearly indicate their purpose
4. **Easy Navigation:** Easy to find specific test or audit files
5. **Scalability:** Easy to add new tests or scripts in appropriate categories
6. **Maintainability:** Clear structure makes maintenance easier

## Migration Notes

All phase audit scripts have been moved from the root directory to `audits/phase-audits/`.
All test files have been moved from the root `test/` directory to appropriate subdirectories.
All utility scripts have been moved from the root directory to `scripts/` subdirectories.

**Updated References:**
- Phase resource files (`conversation/phase*/resources.md`) have been updated with new audit script locations
- Execution commands in documentation have been updated

## Running All Audits

To run all phase audits:

```bash
cd lucky_scratch_server
for file in audits/phase-audits/*.js; do echo "Running $file..."; node "$file"; echo "---"; done
```

## Running All Tests

To run all test files:

```bash
cd lucky_scratch_server
# SMS tests
for file in test/sms/*.cjs; do echo "Running $file..."; node "$file"; done
# OTP tests
for file in test/otp/*.js; do echo "Running $file..."; node "$file"; done
# Phone number tests
for file in test/phone-numbers/*.js; do echo "Running $file..."; node "$file"; done
```

## Adding New Files

### Adding a New Phase Audit

1. Create file in `audits/phase-audits/`
2. Use naming convention: `phase-{XX}-{audit-name}-audit.js`
3. Update corresponding phase resource file

### Adding a New SMS Test

1. Create file in `test/sms/`
2. Use naming convention: `{provider}-{test-name}.cjs` or `.js`

### Adding a New OTP Test

1. Create file in `test/otp/`
2. Use naming convention: `{test-name}-test.js`

### Adding a New Utility Script

1. Determine if it's user management or general utility
2. Create file in `scripts/user-management/` or `scripts/utilities/`
3. Use descriptive naming convention

## Related Documentation

- Phase audit reports: `conversation/phase*/`
- Comprehensive report: `conversation/comprehensive-report/`
- Master testing plan: `conversation/10-phase-testing-plan.html`
