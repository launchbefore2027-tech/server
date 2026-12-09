/**
 * E2E OTP Integration Test Suite
 * 
 * This script tests the complete authentication and OTP verification workflow
 * under both active gateway modes: SendGrid (Email OTP) and MSG91 (SMS OTP).
 */

import mongoose from 'mongoose';
import dotenv from 'dotenv';
import axios from 'axios';

// Load environment variables
dotenv.config({ path: './.env' });

const MONGO_URI = process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/Golden-Scratch';
const API_URL = 'http://localhost:5000/api/user';

// Import Mongoose Models (dynamically as ES module fallback with String _id schema)
const AppMetaData = mongoose.model('App_meta_data', new mongoose.Schema({ _id: String }, { strict: false }));
const User = mongoose.model('User', new mongoose.Schema({ _id: String }, { strict: false }));

async function runWorkflowTest() {
    console.log('====================================================');
    console.log('       STARTING E2E OTP WORKFLOW INTEGRATION TEST   ');
    console.log('====================================================');

    console.log('Connecting to MongoDB...');
    await mongoose.connect(MONGO_URI);
    console.log('✅ Connected to MongoDB successfully.\n');

    const testPhone = '7200374802';
    const testEmail = 'srikrishnaskptc@gmail.com';
    const testUsername = 'srikrishna_test';

    // Ensure pristine test user state
    console.log('Cleaning up existing test user...');
    await User.deleteMany({ mobile_number: testPhone });
    await User.deleteMany({ email_id: testEmail });
    console.log('✅ Cleanup finished.\n');

    // ==========================================
    // WORKFLOW 1: SendGrid Email OTP Mode
    // ==========================================
    console.log('----------------------------------------------------');
    console.log(' WORKFLOW 1: SENDGRID (EMAIL OTP MODE)');
    console.log('----------------------------------------------------');

    // Set toggle to false (SendGrid Active)
    await AppMetaData.updateOne(
        { _id: 'app_metadata' },
        { $set: { enable_msg91: false } },
        { upsert: true }
    );
    console.log('⚙️ Admin settings updated: enable_msg91 = false (SendGrid Active)');

    // 1. Simulate Registration
    console.log('\n[Step 1] Registering a new user via API...');
    const registerResponse = await axios.post(`${API_URL}/register`, {
        userName: testUsername,
        emailId: testEmail,
        mobileNumber: testPhone
    });

    console.log('Register Response:', JSON.stringify(registerResponse.data, null, 2));
    if (registerResponse.data.data.sentTo === 'email') {
        console.log('✅ PASS: Registration correctly routed OTP to SendGrid Email!');
    } else {
        console.log('❌ FAIL: Registration OTP routing incorrect!');
    }

    // Retrieve generated OTP from DB
    let user = await User.findOne({ email_id: testEmail });
    const registrationOTP = user.otp;
    console.log(`🔑 Retrieved registration OTP from MongoDB: ${registrationOTP}`);

    // 2. Verify Registration OTP
    console.log('\n[Step 2] Verifying registration OTP...');
    const verifyRegResponse = await axios.post(`${API_URL}/verify-otp`, {
        identifier: testPhone,
        otp: registrationOTP
    });
    console.log('Verify Reg Response:', JSON.stringify(verifyRegResponse.data, null, 2));
    if (verifyRegResponse.data.success) {
        console.log('✅ PASS: Registration OTP successfully verified!');
    } else {
        console.log('❌ FAIL: OTP verification failed!');
    }

    // 3. Simulate Login with Phone (Should trigger fallback to registered Email)
    console.log('\n[Step 3] Logging in with phone number (expecting fallback to registered email)...');
    const loginResponse = await axios.post(`${API_URL}/login`, {
        identifier: testPhone
    });
    console.log('Login Response:', JSON.stringify(loginResponse.data, null, 2));
    if (loginResponse.data.data.sentTo === 'email') {
        console.log(`✅ PASS: Login correctly fell back to Email: ${loginResponse.data.data.email_id}`);
    } else {
        console.log('❌ FAIL: Fallback failed!');
    }

    // Retrieve login OTP from DB
    user = await User.findOne({ mobile_number: testPhone });
    const loginOTP = user.otp;
    console.log(`🔑 Retrieved login OTP from MongoDB: ${loginOTP}`);

    // 4. Verify Login OTP
    console.log('\n[Step 4] Verifying login OTP...');
    const verifyLoginResponse = await axios.post(`${API_URL}/verify-otp`, {
        identifier: testPhone,
        otp: loginOTP
    });
    console.log('Verify Login Response:', JSON.stringify(verifyLoginResponse.data, null, 2));
    if (verifyLoginResponse.data.success) {
        console.log('✅ PASS: Login OTP successfully verified!');
    } else {
        console.log('❌ FAIL: Login OTP verification failed!');
    }


    // ==========================================
    // WORKFLOW 2: MSG91 SMS OTP Mode
    // ==========================================
    console.log('\n----------------------------------------------------');
    console.log(' WORKFLOW 2: MSG91 (SMS OTP MODE)');
    console.log('----------------------------------------------------');

    // Set toggle to true (MSG91 Active)
    await AppMetaData.updateOne(
        { _id: 'app_metadata' },
        { $set: { enable_msg91: true } },
        { upsert: true }
    );
    console.log('⚙️ Admin settings updated: enable_msg91 = true (MSG91 Active)');

    // 1. Simulate Login (Should trigger MSG91 SMS dispatch)
    console.log('\n[Step 1] Logging in with phone number...');
    const msg91LoginResponse = await axios.post(`${API_URL}/login`, {
        identifier: testPhone
    });
    console.log('Login Response:', JSON.stringify(msg91LoginResponse.data, null, 2));
    if (msg91LoginResponse.data.data.sentTo === 'phone') {
        console.log(`✅ PASS: Login correctly dispatched OTP to Mobile Number via MSG91!`);
    } else {
        console.log('❌ FAIL: MSG91 dispatch failed!');
    }


    // Reset setting to default false
    await AppMetaData.updateOne(
        { _id: 'app_metadata' },
        { $set: { enable_msg91: false } }
    );
    console.log('\n⚙️ Admin settings reset to false.');

    await mongoose.disconnect();
    console.log('\nDisconnected from MongoDB.');
    console.log('====================================================');
    console.log('             E2E WORKFLOW TEST COMPLETED            ');
    console.log('====================================================');
}

runWorkflowTest().catch(async (error) => {
    console.error('❌ Test execution failed:', error.message);
    await mongoose.disconnect();
});
