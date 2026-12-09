import nodemailer from "nodemailer";
import twilio from "twilio";
import sgMail from "@sendgrid/mail";
import axios from "axios";
import dotenv from "dotenv";

dotenv.config();

// ========== MSG91 CONFIGURATION ==========
const MSG91_API_ENDPOINT = process.env.MSG91_API_ENDPOINT || "https://control.msg91.com/api/v5/otp";
const MSG91_AUTHKEY = process.env.MSG91_AUTHKEY;
const MSG91_SENDER_ID = process.env.MSG91_SENDER_ID;
const MSG91_TEMPLATE_ID = process.env.MSG91_TEMPLATE_ID;

// ========== TWILIO CONFIGURATION ==========
// Using correct environment variable names from .env
// const twilioClient = twilio(
//     process.env.TWILIO_ACCOUNT_SID,
//     process.env.TWILIO_AUTH_TOKEN
// );

// ========== SENDGRID CONFIGURATION ==========
// sgMail.setApiKey(process.env.SENDGRID_API_KEY);

// ========== SEND OTP VIA EMAIL (Using SendGrid) ==========
export const sendEmailOTP = async (email, otp) => {
    try {
        const mailOptions = {
            from: process.env.SENDGRID_FROM_NAME 
                ? `${process.env.SENDGRID_FROM_NAME} <${process.env.SENDGRID_FROM_EMAIL}>`
                : process.env.SENDGRID_FROM_EMAIL,
            to: email,
            subject: "Your OTP Code for Verification",
            text: `Your OTP code is ${otp}`,
            html: `
                <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
                    <h2>Your OTP Code</h2>
                    <p>Your OTP code is:</p>
                    <div style="background: #f5f5f5; padding: 15px; text-align: center; font-size: 24px; letter-spacing: 3px; font-weight: bold; color: #333; border-radius: 8px; margin: 20px 0;">
                        ${otp}
                    </div>
                    <p>This code is valid for <strong>5 minutes</strong>. Please do not share it with anyone.</p>
                </div>
            `
        };
        
        const info = await sgMail.send(mailOptions);
        console.log('OTP Email sent successfully:', info);
        return { success: true, info };
    } catch (error) {
        console.error('Error sending OTP email:', error?.response?.body || error.message || error);
        return { success: false, error: error?.response?.body || error.message || error };
    }
};

// ========== SEND OTP VIA SMS (Primary: MSG91, Fallback: Twilio) ==========
export const sendSMSOTP = async (phone, otp) => {
    // Determine the phone formatting
    let cleanPhone = phone.replace(/\D/g, ''); // Remove all non-digits
    
    // FORMAT FOR MSG91 (Expects 91XXXXXXXXXX)
    let msg91Phone = cleanPhone;
    if (msg91Phone.startsWith('91') && msg91Phone.length > 10) {
        // Keep as is, assume valid international format without +
    } else {
        msg91Phone = `91${msg91Phone.slice(-10)}`; // Enforce 91 prefix for Indian numbers
    }

    // FORMAT FOR TWILIO (Expects +91XXXXXXXXXX)
    let twilioPhone = phone;
    if (phone.length === 10 && !phone.startsWith('+')) {
        twilioPhone = `+91${phone}`;
    } else if (!phone.startsWith('+')) {
        twilioPhone = `+${phone}`;
    }

    let msg91Success = false;

    // 1. TRY MSG91 FIRST
    try {
        if (!MSG91_AUTHKEY || !MSG91_TEMPLATE_ID) {
            console.warn('⚠️ MSG91 credentials not fully configured. Skipping MSG91...');
        } else {
            console.log(`📱 Attempting to send OTP via MSG91 to ${msg91Phone}`);
            
            const response = await axios.post(
                `${MSG91_API_ENDPOINT}`,
                {
                    template_id: MSG91_TEMPLATE_ID,
                    mobile: msg91Phone,
                    authkey: MSG91_AUTHKEY,
                    otp: otp,
                },
                {
                    headers: {
                        'Content-Type': 'application/json',
                        'authkey': MSG91_AUTHKEY,
                    },
                }
            );

            // MSG91 returns type="success" or similar in their JSON
            if (response.data && response.data.type === 'success') {
                console.log('✅ OTP SMS sent successfully via MSG91:', response.data);
                msg91Success = true;
                return { success: true, messageId: response.data.request_id || 'msg91-sent', provider: 'msg91' };
            } else {
                console.warn('⚠️ MSG91 API responded but with failure/unexpected format:', response.data);
            }
        }
    } catch (error) {
        console.error('❌ Error sending OTP via MSG91:', error.response?.data || error.message);
    }

    // 2. FALLBACK TO TWILIO IF MSG91 FAILED
    if (!msg91Success) {
        try {
            console.log(`🔄 MSG91 failed or skipped. Falling back to Twilio. Sending to ${twilioPhone}`);
            const message = await twilioClient.messages.create({
                body: `Your Lucky Scratch OTP code is ${otp}. Valid for 5 minutes. Do not share with anyone.`,
                from: process.env.TWILIO_PHONE_NUMBER,
                to: twilioPhone,
            });
            
            console.log('✅ OTP SMS sent successfully via Twilio:', message.sid);
            return { success: true, messageId: message.sid, provider: 'twilio' };
        } catch (error) {
            console.error('❌ Error sending OTP SMS via Twilio:', error.message || error);
            
            if (error.message && error.message.includes('country mismatch')) {
                console.error('⚠️  TWILIO GEO-PERMISSION ERROR:');
            }
            
            return { success: false, error: error.message || error };
        }
    }
};