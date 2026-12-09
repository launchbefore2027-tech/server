import mongoose from 'mongoose';
import crypto from 'crypto';

const MONGO_URI = 'mongodb://127.0.0.1:27017/Golden-Scratch';

async function createRichTestUser() {
    try {
        await mongoose.connect(MONGO_URI);
        console.log('Connected to MongoDB');

        const db = mongoose.connection.db;
        const usersCollection = db.collection('users');

        const mobileNumber = '9876543210';
        const emailId = 'testuser@demo.com';

        // Check if user already exists
        const existingUser = await usersCollection.findOne({
            $or: [{ mobile_number: mobileNumber }, { email_id: emailId }]
        });

        if (existingUser) {
            // Update existing user with high funds and known OTP
            const fixedOTP = '123456';
            const otpExpiry = new Date(Date.now() + 24 * 60 * 60 * 1000); // 24 hours

            await usersCollection.updateOne(
                { _id: existingUser._id },
                {
                    $set: {
                        amount_wallet: 9000000,
                        silver_wallet: 100000,
                        gold_wallet: 50000,
                        verified: true,
                        isVerified: true,
                        is_mobile_verified: true,
                        otp: fixedOTP,
                        otp_expiry: otpExpiry
                    }
                }
            );

            console.log('✅ Existing test user updated with high funds!');
            console.log('\n📱 Login Credentials:');
            console.log('Mobile Number:', mobileNumber);
            console.log('Email:', emailId);
            console.log('OTP:', fixedOTP);
            console.log('OTP Expires:', otpExpiry.toLocaleString());
            console.log('\n💰 Wallet Balance: ₹90,00,000');
        } else {
            // Create new user
            const totalUsers = await usersCollection.countDocuments();
            const randomStr = crypto.randomBytes(2).toString("hex").toUpperCase();
            const newSuffix = String(totalUsers + 1).padStart(4, '0');
            const userId = `TEST-${newSuffix}-${randomStr}`;

            const fixedOTP = '123456';
            const otpExpiry = new Date(Date.now() + 24 * 60 * 60 * 1000); // 24 hours

            const newUser = {
                user_name: 'Test User',
                user_id: userId,
                email_id: emailId,
                mobile_number: mobileNumber,
                amount_wallet: 9000000,
                silver_wallet: 100000,
                gold_wallet: 50000,
                verified: true,
                isVerified: true,
                is_mobile_verified: true,
                otp: fixedOTP,
                otp_expiry: otpExpiry,
                created_at: new Date(),
                updated_at: new Date()
            };

            const result = await usersCollection.insertOne(newUser);
            console.log('✅ New rich test user created!');
            console.log('User ID:', result.insertedId);
            console.log('User ID (display):', userId);
            console.log('\n📱 Login Credentials:');
            console.log('Mobile Number:', mobileNumber);
            console.log('Email:', emailId);
            console.log('OTP:', fixedOTP);
            console.log('OTP Expires:', otpExpiry.toLocaleString());
            console.log('\n💰 Wallet Balance: ₹90,00,000');
        }

        await mongoose.connection.close();
        console.log('\nConnection closed');

    } catch (error) {
        console.error('Error:', error);
        await mongoose.connection.close();
        process.exit(1);
    }
}

createRichTestUser();
