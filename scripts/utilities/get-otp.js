import mongoose from 'mongoose';

const MONGO_URI = 'mongodb://127.0.0.1:27017/Golden-Scratch';

const getOTP = async (identifier) => {
  try {
    await mongoose.connect(MONGO_URI);
    console.log('Connected to MongoDB');

    const db = mongoose.connection.db;
    const usersCollection = db.collection('users');

    const user = await usersCollection.findOne({
      $or: [{ email_id: identifier }, { mobile_number: identifier }]
    });

    if (!user) {
      console.log('User not found');
      await mongoose.connection.close();
      process.exit(1);
    }

    console.log('User found:', user.user_name);
    console.log('Email:', user.email_id);
    console.log('Mobile:', user.mobile_number);
    console.log('OTP:', user.otp);
    console.log('OTP Expiry:', user.otp_expiry);
    console.log('Verified:', user.verified);

    await mongoose.connection.close();
    process.exit(0);
  } catch (error) {
    console.error('Error:', error);
    await mongoose.connection.close();
    process.exit(1);
  }
};

const identifier = process.argv[2] || 'test@example.com';
getOTP(identifier);
