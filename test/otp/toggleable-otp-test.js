import mongoose from 'mongoose';
import dotenv from 'dotenv';
import AppMetaData from './models/appMetaData.js';
import User from './models/user.js';
import axios from 'axios';

dotenv.config();

const MONGO_URI = process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/Golden-Scratch';
const API_URL = 'http://localhost:5000/api/user'; // Ensure local backend is running!

async function testToggleableOTP() {
    console.log('Connecting to MongoDB...');
    await mongoose.connect(MONGO_URI);
    console.log('✅ Connected to MongoDB.');

    const testPhone = '7200374802';
    const testEmail = 'srikrishnaskptc@gmail.com';

    // 1. Ensure test user exists
    let user = await User.findOne({ mobile_number: testPhone });
    if (!user) {
        console.log('Creating test user...');
        user = new User({
            user_name: 'srikrishna',
            email_id: testEmail,
            mobile_number: testPhone,
            verified: true,
            user_id: 'SRI-0001-ABCD'
        });
        await user.save();
        console.log('✅ Created test user.');
    }

    console.log('\n--- SCENARIO 1: MSG91 is DISABLED (Default/Fallback to SendGrid Email) ---');
    // Disable MSG91 in app_metadata
    await AppMetaData.updateOne(
        { _id: 'app_metadata' },
        { $set: { enable_msg91: false } },
        { upsert: true }
    );
    console.log('App Settings: enable_msg91 = false');

    try {
        console.log('Simulating phone login via API...');
        const response = await axios.post(`${API_URL}/login`, { identifier: testPhone });
        console.log('Response status:', response.status);
        console.log('Response body:', JSON.stringify(response.data, null, 2));
        
        if (response.data.data.sentTo === 'email') {
            console.log('✅ PASS: OTP was correctly routed to email!');
        } else {
            console.log('❌ FAIL: OTP was NOT routed to email!');
        }
    } catch (err) {
        console.error('API call failed. Make sure the server is running on port 5000.', err.message);
    }

    console.log('\n--- SCENARIO 2: MSG91 is ENABLED ---');
    // Enable MSG91 in app_metadata
    await AppMetaData.updateOne(
        { _id: 'app_metadata' },
        { $set: { enable_msg91: true } },
        { upsert: true }
    );
    console.log('App Settings: enable_msg91 = true');

    try {
        console.log('Simulating phone login via API...');
        const response = await axios.post(`${API_URL}/login`, { identifier: testPhone });
        console.log('Response status:', response.status);
        console.log('Response body:', JSON.stringify(response.data, null, 2));
        
        if (response.data.data.sentTo === 'phone') {
            console.log('✅ PASS: OTP was correctly routed to MSG91 SMS!');
        } else {
            console.log('❌ FAIL: OTP was NOT routed to MSG91 SMS!');
        }
    } catch (err) {
        console.error('API call failed. Make sure the server is running on port 5000.', err.message);
    }

    // Reset settings to disabled as default for the user's current preference
    await AppMetaData.updateOne(
        { _id: 'app_metadata' },
        { $set: { enable_msg91: false } }
    );
    console.log('\nApp settings reset to enable_msg91 = false.');

    await mongoose.disconnect();
    console.log('Disconnected from MongoDB.');
}

testToggleableOTP().catch(console.error);
