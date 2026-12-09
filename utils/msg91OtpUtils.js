import dotenv from 'dotenv';
import axios from 'axios';
import path from 'path';
import { fileURLToPath } from 'url';
import fs from 'fs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Try to load .env from multiple possible locations
const envPaths = [
  path.join(__dirname, '../.env'),
  path.join(process.cwd(), '.env'),
  '.env'
];

for (const envPath of envPaths) {
  if (fs.existsSync(envPath)) {
    dotenv.config({ path: envPath });
    break;
  }
}

// MSG91 REST API Configuration
// REST API uses MSG91_AUTHKEY only (Widget SDK uses MSG91_TOKEN - not used here)
const MSG91_AUTH_KEY = process.env.MSG91_AUTHKEY;
const MSG91_TEMPLATE_ID = process.env.MSG91_TEMPLATE_ID;
const MSG91_SENDER_ID = process.env.MSG91_SENDER_ID;
const MSG91_OTP_API_V1 = 'http://api.msg91.com/api/sendotp.php';
const MSG91_OTP_API_V5 = 'https://control.msg91.com/api/v5/otp';

console.log('MSG91 Auth Key (REST API):', MSG91_AUTH_KEY ? MSG91_AUTH_KEY.substring(0, 10) + '...' : 'NOT FOUND');
console.log('MSG91_TEMPLATE_ID:', MSG91_TEMPLATE_ID || 'NOT SET');
console.log('MSG91_SENDER_ID:', MSG91_SENDER_ID || 'NOT SET');

/**
 * Send OTP via MSG91 REST API (v1 with template for reliable delivery)
 * @param {string} mobileNumber - Mobile number (10 digits for India, will be auto-formatted)
 * @returns {Promise<Object>} - Response object with success status
 */
export const sendMSG91OTP = async (mobileNumber) => {
    try {
        if (!MSG91_AUTH_KEY) {
            throw new Error('MSG91_AUTHKEY must be set in .env for REST API');
        }

        // Format phone number to E.164 format (91 for India, no +)
        let formattedPhone = mobileNumber;
        if (mobileNumber.length === 10 && !mobileNumber.startsWith('91')) {
            formattedPhone = `91${mobileNumber}`;
        } else if (mobileNumber.startsWith('+')) {
            formattedPhone = mobileNumber.substring(1);
        }

        console.log(`[MSG91] Sending OTP to ${formattedPhone}`);
        console.log(`[MSG91] Using API: ${MSG91_OTP_API_V1}`);
        console.log(`[MSG91] Template ID: ${MSG91_TEMPLATE_ID || 'NOT SET'}`);
        console.log(`[MSG91] Sender ID: ${MSG91_SENDER_ID || 'NOT SET'}`);

        // Generate a 6-digit OTP
        const otp = Math.floor(100000 + Math.random() * 900000).toString();
        console.log(`[MSG91] Generated OTP: ${otp}`);

        // Use v1 API with template for reliable delivery
        let url;
        if (MSG91_TEMPLATE_ID) {
            // Template-based approach (recommended for delivery)
            url = `${MSG91_OTP_API_V1}?authkey=${MSG91_AUTH_KEY}&mobile=${formattedPhone}&template_id=${MSG91_TEMPLATE_ID}&otp=${otp}`;
        } else {
            // Fallback to message-based approach
            const message = `Your Lucky Scratch OTP is ${otp}. Valid for 5 minutes. Do not share with anyone.`;
            const sender = MSG91_SENDER_ID || 'LUCKYS';
            url = `${MSG91_OTP_API_V1}?authkey=${MSG91_AUTH_KEY}&mobile=${formattedPhone}&message=${encodeURIComponent(message)}&sender=${sender}&otp=${otp}`;
        }

        console.log(`[MSG91] Request URL: ${url}`);

        const response = await axios.get(url, {
            headers: { 
                'Content-Type': 'application/json'
            }
        });

        console.log('[MSG91] Response Status:', response.status);
        console.log('[MSG91] Response Headers:', JSON.stringify(response.headers, null, 2));
        console.log('[MSG91] Response Body:', JSON.stringify(response.data, null, 2));
        
        // Check if MSG91 returned an error
        if (response.data.type === 'error' || response.data.error) {
            console.error('[MSG91] API returned error:', response.data);
            return { 
                success: false, 
                error: response.data,
                message: response.data.message || response.data.error || 'MSG91 API error'
            };
        }
        
        console.log('[MSG91] ✅ OTP sent successfully');
        return { 
            success: true, 
            requestId: response.data.requestId || response.data.request_id,
            otp: otp, // Return OTP for testing/verification
            message: 'OTP sent successfully via MSG91'
        };
    } catch (error) {
        console.error('[MSG91] ❌ Error sending OTP:', error.response?.data || error.message);
        console.error('[MSG91] Error Status:', error.response?.status);
        console.error('[MSG91] Error Headers:', JSON.stringify(error.response?.headers, null, 2));
        
        return { 
            success: false, 
            error: error.response?.data || error.message,
            message: 'Failed to send OTP via MSG91'
        };
    }
};

/**
 * Verify OTP entered by user using MSG91 REST API (v1)
 * @param {string} mobileNumber - Mobile number (10 digits for India, will be auto-formatted)
 * @param {string} otp - OTP code entered by user
 * @returns {Promise<Object>} - Response object with success status
 */
export const verifyMSG91OTP = async (mobileNumber, otp) => {
    try {
        if (!MSG91_AUTH_KEY) {
            throw new Error('MSG91_AUTHKEY must be set in .env for REST API');
        }

        // Format phone number to E.164 format (91 for India, no +)
        let formattedPhone = mobileNumber;
        if (mobileNumber.length === 10 && !mobileNumber.startsWith('91')) {
            formattedPhone = `91${mobileNumber}`;
        } else if (mobileNumber.startsWith('+')) {
            formattedPhone = mobileNumber.substring(1);
        }

        console.log(`[MSG91] Verifying OTP for ${formattedPhone}`);
        console.log(`[MSG91] Using API: http://api.msg91.com/api/verifyRequestOTP.php`);

        // Use v1 verify API as per official documentation
        const url = `http://api.msg91.com/api/verifyRequestOTP.php?authkey=${MSG91_AUTH_KEY}&mobile=${formattedPhone}&otp=${otp}`;
        console.log(`[MSG91] Request URL: ${url}`);

        const response = await axios.get(url, {
            headers: { 
                'Content-Type': 'application/json'
            }
        });

        console.log('[MSG91] Verify OTP Response Status:', response.status);
        console.log('[MSG91] Verify OTP Response Body:', JSON.stringify(response.data, null, 2));
        
        if (response.data.type === 'error' || response.data.error) {
            console.error('[MSG91] Verification failed:', response.data);
            
            // Handle specific error cases
            let errorMessage = 'Failed to verify OTP';
            if (response.data.message?.toLowerCase().includes('invalid')) {
                errorMessage = 'Invalid OTP';
            } else if (response.data.message?.toLowerCase().includes('expired')) {
                errorMessage = 'OTP expired';
            } else if (response.data.message?.toLowerCase().includes('not found')) {
                errorMessage = 'OTP not found or already used';
            } else if (response.data.code === '418') {
                errorMessage = 'IP not whitelisted in MSG91 dashboard';
            } else {
                errorMessage = response.data.message || response.data.error || 'Failed to verify OTP';
            }
            
            return { 
                success: false, 
                error: response.data,
                message: errorMessage
            };
        }
        
        console.log('[MSG91] ✅ OTP verified successfully');
        return { 
            success: true, 
            message: 'OTP verified successfully',
            type: response.data.type
        };
    } catch (error) {
        console.error('[MSG91] ❌ Error verifying OTP:', error.response?.data || error.message);
        console.error('[MSG91] Error Status:', error.response?.status);
        console.error('[MSG91] Error Headers:', JSON.stringify(error.response?.headers, null, 2));
        
        // Handle specific error cases
        let errorMessage = 'Failed to verify OTP';
        const errorData = error.response?.data;
        
        if (errorData?.code === '418') {
            errorMessage = 'IP not whitelisted in MSG91 dashboard';
        } else if (errorData?.type === 'error') {
            if (errorData?.message?.toLowerCase().includes('invalid')) {
                errorMessage = 'Invalid OTP';
            } else if (errorData?.message?.toLowerCase().includes('expired')) {
                errorMessage = 'OTP expired';
            } else if (errorData?.message?.toLowerCase().includes('not found')) {
                errorMessage = 'OTP not found or already used';
            } else {
                errorMessage = errorData.message || 'Failed to verify OTP';
            }
        }
        
        return { 
            success: false, 
            error: errorData || error.message,
            message: errorMessage
        };
    }
};

/**
 * Resend OTP via MSG91 REST API (v1)
 * @param {string} mobileNumber - Mobile number (10 digits for India, will be auto-formatted)
 * @returns {Promise<Object>} - Response object with success status
 */
export const resendMSG91OTP = async (mobileNumber) => {
    try {
        if (!MSG91_AUTH_KEY) {
            throw new Error('MSG91_AUTHKEY must be set in .env for REST API');
        }

        // Format phone number to E.164 format (91 for India, no +)
        let formattedPhone = mobileNumber;
        if (mobileNumber.length === 10 && !mobileNumber.startsWith('91')) {
            formattedPhone = `91${mobileNumber}`;
        } else if (mobileNumber.startsWith('+')) {
            formattedPhone = mobileNumber.substring(1);
        }

        console.log(`[MSG91] Resending OTP to ${formattedPhone}`);
        console.log(`[MSG91] Using API: http://api.msg91.com/api/retryotp.php`);

        // Use v1 resend API endpoint (retryotp.php) as per official documentation
        const url = `http://api.msg91.com/api/retryotp.php?authkey=${MSG91_AUTH_KEY}&mobile=${formattedPhone}&retrytype=text`;
        console.log(`[MSG91] Request URL: ${url}`);

        const response = await axios.get(url, {
            headers: { 
                'Content-Type': 'application/json'
            }
        });

        console.log('[MSG91] Resend OTP Response Status:', response.status);
        console.log('[MSG91] Resend OTP Response Body:', JSON.stringify(response.data, null, 2));
        
        if (response.data.type === 'error' || response.data.error) {
            console.error('[MSG91] Resend failed:', response.data);
            
            // Handle specific error cases
            let errorMessage = 'Failed to resend OTP';
            if (response.data.code === '418') {
                errorMessage = 'IP not whitelisted in MSG91 dashboard';
            } else if (response.data.code === '201') {
                errorMessage = 'Invalid MSG91 auth key';
            } else {
                errorMessage = response.data.message || response.data.error || 'Failed to resend OTP';
            }
            
            return { 
                success: false, 
                error: response.data,
                message: errorMessage
            };
        }
        
        console.log('[MSG91] ✅ OTP resent successfully');
        return { 
            success: true, 
            requestId: response.data.requestId,
            message: 'OTP resent successfully via MSG91'
        };
    } catch (error) {
        console.error('[MSG91] ❌ Error resending OTP:', error.response?.data || error.message);
        console.error('[MSG91] Error Status:', error.response?.status);
        console.error('[MSG91] Error Headers:', JSON.stringify(error.response?.headers, null, 2));
        
        // Handle specific error cases
        let errorMessage = 'Failed to resend OTP';
        const errorData = error.response?.data;
        
        if (errorData?.code === '418') {
            errorMessage = 'IP not whitelisted in MSG91 dashboard';
        } else if (errorData?.code === '201') {
            errorMessage = 'Invalid MSG91 auth key';
        } else if (errorData?.type === 'error') {
            errorMessage = errorData.message || 'Failed to resend OTP';
        }
        
        return { 
            success: false, 
            error: errorData || error.message,
            message: errorMessage
        };
    }
};
