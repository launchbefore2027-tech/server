import dotenv from 'dotenv';
import { sendEmailOTP } from './utils/sendOtpUtils.js';

dotenv.config();

async function testSendGrid() {
    console.log('=== SendGrid Email OTP Test ===');
    console.log(`API Key: ${process.env.SENDGRID_API_KEY ? 'Loaded (masked: ' + process.env.SENDGRID_API_KEY.substring(0, 10) + '...)' : 'NOT LOADED'}`);
    console.log(`From Email: ${process.env.SENDGRID_FROM_EMAIL}`);
    console.log(`From Name: ${process.env.SENDGRID_FROM_NAME}`);
    
    const testRecipient = 'srikrishnaskptc@gmail.com'; // Testing by sending to oneself (verified single sender is always safe to send to)
    const testOtp = '123456';
    
    console.log(`\nSending test OTP ${testOtp} to ${testRecipient}...`);
    
    const result = await sendEmailOTP(testRecipient, testOtp);
    
    console.log('\n=========================================');
    if (result.success) {
        console.log('✅ TEST RESULT: SUCCESS!');
        console.log('Email sent successfully via SendGrid.');
    } else {
        console.log('❌ TEST RESULT: FAILED!');
        console.log('Error Details:', result.error);
    }
    console.log('=========================================');
}

testSendGrid().catch(console.error);
