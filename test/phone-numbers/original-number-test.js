import dotenv from 'dotenv';
import { sendMSG91OTP, verifyMSG91OTP, resendMSG91OTP } from './utils/msg91OtpUtils.js';

dotenv.config();

const TEST_MOBILE = '7200374802';

async function testOriginalNumber() {
    console.log('=== MSG91 OTP Test - Original Number ===');
    console.log(`Testing with phone number: ${TEST_MOBILE}\n`);

    // Test 1: Send OTP
    console.log('Test 1: Sending OTP...');
    const sendResult = await sendMSG91OTP(TEST_MOBILE);
    console.log('Send Result:', JSON.stringify(sendResult, null, 2));
    
    if (!sendResult.success) {
        console.error('❌ Failed to send OTP');
        console.error('Error:', sendResult.error);
        return;
    }
    console.log('✅ OTP sent successfully');
    console.log('Generated OTP:', sendResult.otp);
    console.log('⚠️  Please check your phone for the SMS\n');

    // Wait for user to receive OTP
    console.log('Waiting 10 seconds for OTP to arrive...');
    await new Promise(resolve => setTimeout(resolve, 10000));

    // Test 2: Verify OTP with generated OTP
    console.log('\nTest 2: Verifying OTP with generated OTP:', sendResult.otp);
    const verifyResult = await verifyMSG91OTP(TEST_MOBILE, sendResult.otp);
    console.log('Verify Result:', JSON.stringify(verifyResult, null, 2));
    
    if (verifyResult.success) {
        console.log('✅ OTP verified successfully');
    } else {
        console.log('❌ OTP verification failed');
        console.log('Error:', verifyResult.error);
    }

    // Test 3: Resend OTP
    console.log('\nTest 3: Resending OTP...');
    const resendResult = await resendMSG91OTP(TEST_MOBILE);
    console.log('Resend Result:', JSON.stringify(resendResult, null, 2));
    
    if (!resendResult.success) {
        console.error('❌ Failed to resend OTP');
        console.error('Error:', resendResult.error);
    } else {
        console.log('✅ OTP resent successfully');
    }

    console.log('\n=== Test Complete ===');
    console.log('\nSummary:');
    console.log('- Send OTP:', sendResult.success ? '✅ PASS' : '❌ FAIL');
    console.log('- Verify OTP:', verifyResult.success ? '✅ PASS' : '❌ FAIL');
    console.log('- Resend OTP:', resendResult.success ? '✅ PASS' : '❌ FAIL');
}

testOriginalNumber().catch(console.error);
