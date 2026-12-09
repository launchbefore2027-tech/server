import express from 'express';
import axios from 'axios';
import dotenv from 'dotenv';

dotenv.config();

const router = express.Router();

const MSG91_AUTH_KEY = process.env.MSG91_AUTHKEY;
const MSG91_TEMPLATE_ID = process.env.MSG91_TEMPLATE_ID;
const MSG91_SENDER_ID = process.env.MSG91_SENDER_ID;

// Get public IP
async function getPublicIP() {
    try {
        const response = await axios.get('https://api.ipify.org?format=json');
        return response.data.ip;
    } catch (error) {
        return 'Unable to detect';
    }
}

// Test MSG91 account status
async function getMSG91AccountStatus() {
    try {
        const response = await axios.get('https://control.msg91.com/api/v5/balance', {
            headers: { authkey: MSG91_AUTH_KEY }
        });
        return response.data;
    } catch (error) {
        return { error: error.response?.data || error.message };
    }
}

router.get('/msg91-status', async (req, res) => {
    try {
        const publicIP = await getPublicIP();
        const accountStatus = await getMSG91AccountStatus();
        
        const debugInfo = {
            timestamp: new Date().toISOString(),
            publicIP,
            accountStatus,
            config: {
                MSG91_AUTHKEY: MSG91_AUTH_KEY ? MSG91_AUTH_KEY.substring(0, 10) + '...' : 'NOT SET',
                MSG91_TEMPLATE_ID: MSG91_TEMPLATE_ID || 'NOT SET',
                MSG91_SENDER_ID: MSG91_SENDER_ID || 'NOT SET'
            },
            endpoints: {
                sendOTP: 'http://api.msg91.com/api/sendotp.php',
                verifyOTP: 'http://api.msg91.com/api/verifyRequestOTP.php',
                resendOTP: 'http://api.msg91.com/api/retryotp.php'
            },
            notes: {
                ipWhitelist: 'If verify/resend fail with code 418, add your public IP to MSG91 dashboard IP whitelist',
                dltRequired: 'India requires DLT registration for SMS delivery. API success does not guarantee SMS delivery without DLT.',
                templateApproval: 'Template must be approved in DLT portal for SMS delivery'
            }
        };

        res.json(debugInfo);
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

export default router;
