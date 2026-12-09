import mongoose from 'mongoose';

// MongoDB connection
const MONGO_URI = 'mongodb://127.0.0.1:27017/Golden-Scratch';

async function getTestUserOTP() {
    try {
        await mongoose.connect(MONGO_URI);
        console.log('Connected to MongoDB');

        const db = mongoose.connection.db;
        const usersCollection = db.collection('users');

        // Get the optimal test user: Arun (highest wallet balance for testing sensitive routes)
        const testUser = await usersCollection.findOne({ mobile_number: '9042103238' });
        
        if (testUser) {
            console.log('✅ Optimal Test User Found:');
            console.log('User ID:', testUser._id);
            console.log('User Name:', testUser.user_name);
            console.log('Mobile:', testUser.mobile_number);
            console.log('Email:', testUser.email_id);
            console.log('Is Verified:', testUser.verified);
            console.log('Amount Wallet:', testUser.amount_wallet);
            console.log('Silver Wallet:', testUser.silver_wallet);
            console.log('Gold Wallet:', testUser.gold_wallet);
            console.log('Cart Items:', testUser.cart?.totalItems || 0);
            
            // Ensure verification flags are set
            await usersCollection.updateOne(
                { _id: testUser._id },
                { 
                    $set: { 
                        isVerified: true,
                        is_mobile_verified: true,
                        mobileNumber: testUser.mobile_number
                    }
                }
            );
            
            console.log('\n✅ Verification flags updated');
            console.log('\n📝 Instructions:');
            console.log('1. Use mobile number: 9042103238');
            console.log('2. Click "Send OTP" in the app');
            console.log('3. Run this script again to get the newly generated OTP');
            console.log('4. Use that OTP to verify');
            
        } else {
            console.log('❌ Test user not found');
        }

        await mongoose.connection.close();
        console.log('\nConnection closed');

    } catch (error) {
        console.error('Error:', error);
        await mongoose.connection.close();
        process.exit(1);
    }
}

async function retrieveCurrentOTP() {
    try {
        await mongoose.connect(MONGO_URI);
        console.log('Connected to MongoDB');

        const db = mongoose.connection.db;
        const usersCollection = db.collection('users');

        const testUser = await usersCollection.findOne({ mobile_number: '9042103238' });
        
        if (testUser && testUser.otp) {
            console.log('🔐 Current OTP for testing:');
            console.log('OTP:', testUser.otp);
            console.log('OTP Expiry:', testUser.otp_expiry);
            console.log('Expires in:', Math.ceil((new Date(testUser.otp_expiry) - new Date()) / 1000), 'seconds');
        } else {
            console.log('❌ No OTP found. Please click "Send OTP" in the app first.');
        }

        await mongoose.connection.close();
        console.log('\nConnection closed');

    } catch (error) {
        console.error('Error:', error);
        await mongoose.connection.close();
        process.exit(1);
    }
}

// Check command line argument
const args = process.argv.slice(2);
if (args[0] === 'get-otp') {
    retrieveCurrentOTP();
} else {
    getTestUserOTP();
}
