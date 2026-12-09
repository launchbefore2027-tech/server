import mongoose from 'mongoose';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// MongoDB connection
const MONGO_URI = 'mongodb://127.0.0.1:27017/Golden-Scratch';

const DATA_DIR = path.join(__dirname, '..', 'mongodb data');

// Convert MongoDB Extended JSON to native types
function convertExtendedJSON(obj) {
    if (obj === null || obj === undefined) {
        return obj;
    }
    
    if (Array.isArray(obj)) {
        return obj.map(convertExtendedJSON);
    }
    
    if (typeof obj === 'object') {
        const converted = {};
        for (const key in obj) {
            if (key === '$oid') {
                return new mongoose.Types.ObjectId(obj[key]);
            } else if (key === '$date') {
                return new Date(obj[key]);
            } else {
                converted[key] = convertExtendedJSON(obj[key]);
            }
        }
        return converted;
    }
    
    return obj;
}

async function importData() {
    try {
        await mongoose.connect(MONGO_URI);
        console.log('Connected to MongoDB');

        const db = mongoose.connection.db;

        // Get all JSON files from the data directory
        const files = fs.readdirSync(DATA_DIR).filter(file => file.endsWith('.json'));

        console.log(`Found ${files.length} JSON files to import`);

        for (const file of files) {
            const collectionName = file.replace('.json', '').replace('Golden-Scratch.', '');
            const filePath = path.join(DATA_DIR, file);
            
            console.log(`\nImporting ${file}...`);
            
            const rawData = JSON.parse(fs.readFileSync(filePath, 'utf8'));
            const data = convertExtendedJSON(rawData);
            
            // Drop existing collection
            try {
                await db.collection(collectionName).drop();
                console.log(`  - Dropped existing collection: ${collectionName}`);
            } catch (err) {
                console.log(`  - Collection ${collectionName} does not exist, skipping drop`);
            }
            
            // Insert data
            if (Array.isArray(data) && data.length > 0) {
                await db.collection(collectionName).insertMany(data);
                console.log(`  - Inserted ${data.length} documents into ${collectionName}`);
            } else {
                console.log(`  - No data to insert for ${collectionName}`);
            }
        }

        console.log('\n✅ All data imported successfully');

        // Display user summary
        const users = await db.collection('users').find({}).toArray();
        console.log(`\n📊 Total users in database: ${users.length}`);
        console.log('\n👥 User Summary:');
        users.forEach(user => {
            console.log(`  - ${user.user_name} (${user.mobile_number}) - Verified: ${user.verified} - Amount Wallet: ₹${user.amount_wallet}`);
        });

        await mongoose.connection.close();
        console.log('\nConnection closed');

    } catch (error) {
        console.error('Error:', error);
        await mongoose.connection.close();
        process.exit(1);
    }
}

importData();
