import mongoose from 'mongoose';

const MONGO_URI = 'mongodb://127.0.0.1:27017/Golden-Scratch';

const getAdmin = async () => {
  try {
    await mongoose.connect(MONGO_URI);
    console.log('Connected to MongoDB');

    const db = mongoose.connection.db;
    const adminCollection = db.collection('admins');

    const admin = await adminCollection.findOne();

    if (!admin) {
      console.log('No admin found');
      await mongoose.connection.close();
      process.exit(1);
    }

    console.log('Admin found:');
    console.log('Username:', admin.username);
    console.log('Password:', admin.password);

    await mongoose.connection.close();
    process.exit(0);
  } catch (error) {
    console.error('Error:', error);
    await mongoose.connection.close();
    process.exit(1);
  }
};

getAdmin();
