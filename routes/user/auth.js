import express from 'express';
import twilio from 'twilio';
import dotenv from 'dotenv';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import multer from 'multer';
import { v2 as cloudinary } from 'cloudinary';

// Custom imports
import User from '../../models/user.js';
import Transaction from '../../models/transaction.js';
import ReferralEarning from '../../models/referralEarning.js';
import AppMetaData from '../../models/appMetaData.js';
import {
  validatePhoneNumber,
  validateEmail,
  authenticateToken,
  authorizeSelf,
} from '../../utils/usersUtils.js';
import { sendEmailOTP, sendSMSOTP } from '../../utils/sendOtpUtils.js';
import { isOTPExpired, generateOTP } from '../../utils/otpUtils.js';
import { sendMSG91OTP, verifyMSG91OTP, resendMSG91OTP } from '../../utils/msg91OtpUtils.js';
import { sendEmail } from '../../utils/email/emailService.js';
import { emailTemplates } from '../../utils/email/emailTemplates.js';
import { verifyMessageAppKey } from '../../middleware/messageAppAuth.js';
// import { Transaction } from "mongodb";
import crypto from "crypto";

// SECURITY ISSUE: PHASE 1 AUDIT (May 30, 2026)
// HIGH VULNERABILITY: XSS payload stored without sanitization
// Issue: User input (userName, email_id) is not sanitized before database storage
// Impact: Stored XSS attacks possible - malicious scripts can be executed when rendered
// Solution: Implement input sanitization using sanitize-html and validator packages
// Reference: See phase1-standalone.html and phase1-issues.html for detailed solution
// Location: Line 167 (user_name), Line 168 (email_id) - Direct storage without sanitization

dotenv.config();

const router = express.Router();

// A new code can be sent OTP_RESEND_COOLDOWN_SECONDS after the previous one (login and
// resend share the window). otp_expiry is always "send time + OTP_EXPIRY_MS", so it
// doubles as the send timestamp. Keep in sync with OTP_COOLDOWN_SECONDS in the client.
const OTP_EXPIRY_MS = 5 * 60 * 1000;
const OTP_RESEND_COOLDOWN_SECONDS = 90;

/**
 * Stores `otp` on the user unless a code was sent within the cooldown window.
 * The conditional update is atomic, so concurrent login/resend requests can't both
 * issue (and send) a code. Returns { retryAfter } in seconds when still cooling down.
 */
const issueOtp = async (user, otp) => {
  const now = Date.now();
  const claimed = await User.findOneAndUpdate(
    {
      _id: user._id,
      $or: [
        { otp: { $in: [null, ''] } },
        { otp_expiry: null },
        { otp_expiry: { $lte: new Date(now + OTP_EXPIRY_MS - OTP_RESEND_COOLDOWN_SECONDS * 1000) } },
      ],
    },
    { $set: { otp, otp_expiry: new Date(now + OTP_EXPIRY_MS) } },
    { new: true, projection: { otp: 1, otp_expiry: 1 } }
  );
  if (claimed) {
    user.otp = claimed.otp;
    user.otp_expiry = claimed.otp_expiry;
    return {};
  }
  const latest = await User.findById(user._id).select('otp_expiry').lean();
  const sentAt = latest?.otp_expiry ? latest.otp_expiry.getTime() - OTP_EXPIRY_MS : now;
  const retryAfter = Math.ceil(OTP_RESEND_COOLDOWN_SECONDS - (now - sentAt) / 1000);
  return { retryAfter: Math.min(OTP_RESEND_COOLDOWN_SECONDS, Math.max(1, retryAfter)) };
};

const otpCooldownResponse = (res, retryAfter) =>
  res.status(429).json({
    success: false,
    message: 'A code was sent recently. Please wait before requesting another OTP.',
    retryAfter,
  });

// Cloudinary config for KYC documents
cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
  secure: true,
});

const uploadToCloudinary = (file, publicId) => new Promise((resolve, reject) => {
  const resourceType = file.mimetype === 'application/pdf' ? 'raw' : 'auto';
  const uploadStream = cloudinary.uploader.upload_stream(
    { folder: 'lucky-scratch/kyc', resource_type: resourceType, public_id: publicId, overwrite: true },
    (error, result) => {
      if (error) return reject(error);
      resolve(result);
    }
  );
  uploadStream.end(file.buffer);
});

// Configure multer for document upload (memory storage, uploaded to Cloudinary)
const storage = multer.memoryStorage();

const upload = multer({
  storage,
  fileFilter: (req, file, cb) => {
    const allowedTypes = ['image/jpeg', 'image/png', 'image/gif', 'application/pdf'];
    if (allowedTypes.includes(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error('Invalid file type. Only JPEG, PNG, GIF and PDF are allowed.'));
    }
  },
  limits: {
    fileSize: 5 * 1024 * 1024 // 5MB limit
  }
});

// Twilio client setup
const accountSid = process.env.TWILIO_ACCOUNT_SID;
const authToken = process.env.TWILIO_AUTH_TOKEN;
const client = twilio(accountSid, authToken);

// Helper function to validate and format Indian phone numbers
const validateAndFormatPhoneNumber = (phoneNumber) => {
  const formattedPhoneNumber = phoneNumber.replace(/\D/g, '');
  if (formattedPhoneNumber.length === 10) {
    return `${formattedPhoneNumber}`;
  }
  return null;
};

// Register Form (User Data + OTP sending)
router.post('/register', async (req, res) => {
  try {
    const {
      userName,
      emailId,
      mobileNumber,
      // alternate_mobile_number,
      // address,
      referrerId,
    } = req.body;

    console.log('[Register] Received data:', { userName, emailId, mobileNumber, referrerId });

    // Uncomment these lines once launch to the production
    // *********New users can join only through referrals. To get started, please sign up using a referral from someone who’s already registered.
    // if (!referrerId) {
    //   return res
    //     .status(400)
    //     .json({ success: false, message: 'New users can join only through referrals. To get started, please sign up using a referral from someone who’s already registered.' });
    // }

    // Validate required fields (must be strings to prevent type-confusion / operator injection)
    if (
      typeof userName !== 'string' ||
      typeof emailId !== 'string' ||
      typeof mobileNumber !== 'string' ||
      !userName || !emailId || !mobileNumber
    ) {
      return res
        .status(400)
        .json({
          success: false,
          message: 'All required fields must be provided.',
        });
    }

    // Validate email format
    if (!validateEmail(emailId)) {
      return res
        .status(400)
        .json({ success: false, message: 'Invalid email format.' });
    }

    // Validate mobile number (10-digit numbers only)
    if (!validatePhoneNumber(mobileNumber)) {
      return res
        .status(400)
        .json({ success: false, message: 'Invalid mobile number format.' });
    }

    // Check if user already exists
    let user = await User.findOne({
      $or: [{ email_id: emailId }, { mobile_number: mobileNumber }],
    });

    if (user) {
      console.log('[Register] User already exists:', { emailId, mobileNumber });
      return res
        .status(409) // Use 409 Conflict for existing user
        .json({
          success: false,
          message: 'User already exists.',
          code: 'USER_EXISTS',
          existingEmail: user.email_id,
          existingMobile: user.mobile_number
        });
    }

    // Validate and format phone number
    const formattedPhoneNumber = validateAndFormatPhoneNumber(mobileNumber);
    if (!formattedPhoneNumber) {
      return res.status(400).json({
        success: false,
        error: 'Invalid phone number format. Please enter a 10-digit number',
      });
    }
    const firstName = userName.split(' ')[0].trim().toUpperCase();

    // Generate user_id with unique random characters
    const totalUsers = await User.countDocuments(); // Count total users in the collection
    const randomStr = crypto.randomBytes(2).toString("hex").toUpperCase(); // 4 random hex chars
    const newSuffix = String(totalUsers + 1).padStart(4, '0'); // Increment global suffix

    // Example: JOHN-0005-A9F2
    const userId = `${firstName}-${newSuffix}-${randomStr}`;

    // Optional: validate if referrer exists
    // SECURITY ISSUE: Direct storage of user input without sanitization
    // Phase 1 Audit Finding: Line 167-168 - XSS vulnerability
    // userName and emailId are stored directly without HTML/script tag removal
    // This allows maliciole payloads like <script>alt t('xss')</script> to bevstored
    let validReferrer = null;
    if (referrerId) { // VULNERABLE: No sanitization applied
      validReferrer = await User.findById(referrerId);
      if (!validReferrer) {
        return res.status(400).json({ message: "Invalid referrer ID" });
      }
    }

    user = new User({
      user_name: userName,
      email_id: emailId,
      user_id: userId,
      mobile_number: formattedPhoneNumber, // Store formatted phone number for consistency
      referrerId: validReferrer ? referrerId : null,
      verified: false,
    });

    const otp = generateOTP();
    user.otp = otp;
    user.otp_expiry = new Date(Date.now() + 5 * 60 * 1000); // 5 min expiry

    await user.save();

    // Send OTP via Email using SendGrid template
    try {
      const sendOTPEmail = emailTemplates.sendOTP(user.user_name, otp);
      await sendEmail(user.email_id, sendOTPEmail.subject, sendOTPEmail.html);
      console.log('[Register] OTP email sent successfully to:', user.email_id);
    } catch (emailError) {
      console.error('Failed to send OTP email:', emailError);
    }

    // Send OTP via SMS using MSG91 REST API (if enabled in settings)
    try {
      const metadata = await AppMetaData.findOne({ _id: 'app_metadata' });
      const isMsg91Enabled = metadata ? metadata.enable_msg91 : false;

      if (isMsg91Enabled) {
        await sendMSG91OTP(mobileNumber);
        console.log('[Register] OTP SMS sent successfully to:', mobileNumber);
      } else {
        console.log('[Auth] MSG91 is disabled. Skipping SMS OTP send, using SendGrid email as primary.');
      }
    } catch (smsError) {
      console.error('Failed to send OTP SMS via MSG91:', smsError);
    }

    // Respond to the client
    const isMsg91Enabled = (await AppMetaData.findOne({ _id: 'app_metadata' }))?.enable_msg91 || false;
    res.status(200).json({
      success: true,
      message: 'OTP sent successfully!',
      data: {
        email_id: user.email_id,
        mobile_number: user.mobile_number,
        sentTo: isMsg91Enabled ? 'both' : 'email'
      }
    });
  } catch (error) {
    res
      .status(500)
      .json({
        success: false,
        message: 'Error registering user.',
        error: error.message,
      });
  }
});

// Verify OTP and complete user registration
// router.post("/verify-otp", async (req, res) => {
//   try {
//     const {
//       otp,
//       emailId,
//       mobileNumber
//     } = req.body;

//     // Validate phone number and OTP
//     if (!mobileNumber || !otp || !emailId) {
//       return res
//         .status(400)
//         .json({ success: false, error: "Phone number/Email Id and OTP are required." });
//     }
//     let user = await User.findOne({
//       $or: [{ email_id: emailId }, { mobile_number: mobileNumber }],
//     });

//     if (!user) return res.status(400).json({ message: "User not found" });
//     if (isOTPExpired(user.otp_expiry)) return res.status(400).json({ message: "OTP expired" });
//     if (user.otp !== otp) return res.status(400).json({ message: "Invalid OTP" });

//     user.verified = true;
//     user.otp = null;
//     user.otp_expiry = null;
//     await user.save();

//     const token = jwt.sign(
//       { id: user._id, mobileNumber: user.mobile_number, emailid: user.email_id },
//       process.env.JWT_SECRET,
//       { expiresIn: "1h" }
//     );

//     res.status(200).json({
//       success: true,
//       message: "User verified successfully!",
//       data: { id: user._id, userId: user.user_id, userName: user.user_name, token }
//     });
//   } catch (error) {
//     res
//       .status(500)
//       .json({ success: false, error: "Internal Server Error", details: error.message });
//   }
// });

// Login Form (Send OTP to registered mobile number)
router.post('/login', async (req, res) => {
  try {
    const { identifier } = req.body;
    console.log('[Login] Received identifier:', identifier);
    if (typeof identifier !== 'string') {
      return res
        .status(400)
        .json({ success: false, message: 'Email or mobile number is required.' });
    }
    if (!identifier) {
      return res
        .status(400)
        .json({
          success: false,
          message: 'Email or mobile number is required.',
        });
    }
    let user, otpMessage;
    const otp = generateOTP();

    // Check if identifier is email
    if (validateEmail(identifier)) {
      console.log('[Login] Identifier detected as email');
      user = await User.findOne({ email_id: identifier });
      if (!user) {
        console.log('[Login] Email not found in database:', identifier);
        return res
          .status(400)
          .json({ success: false, message: 'Email not registered.' });
      }
      const { retryAfter } = await issueOtp(user, otp);
      if (retryAfter) return otpCooldownResponse(res, retryAfter);
      // await sendEmailOTP(identifier, otp);
      try {
        const sendOTPEmail = emailTemplates.sendOTP(user.user_name, otp);
        await sendEmail(user.email_id, sendOTPEmail.subject, sendOTPEmail.html);
      } catch (emailError) {
        console.error('Failed to send Send OTP email:', emailError);
      }
      otpMessage = 'OTP sent successfully to your email!';
    }
    // Check if identifier is a phone number
    else if (validatePhoneNumber(identifier)) {
      console.log('[Login] Identifier detected as phone number');
      const formattedPhone = validateAndFormatPhoneNumber(identifier);
      console.log('[Login] Formatted phone:', formattedPhone);

      // Try to find user with formatted phone first, then try original format for backward compatibility
      user = await User.findOne({ mobile_number: formattedPhone });
      if (!user) {
        // Try with original identifier (might have +91 or other formats from old data)
        user = await User.findOne({ mobile_number: identifier });
      }

      if (!user) {
        console.log('[Login] Phone number not found in database. Tried:', formattedPhone, 'and', identifier);
        return res
          .status(400)
          .json({ success: false, message: 'Mobile number not registered.' });
      }
      const { retryAfter } = await issueOtp(user, otp);
      if (retryAfter) return otpCooldownResponse(res, retryAfter);

      // Send OTP via SMS (if MSG91 enabled) or Fallback to Email (SendGrid)
      try {
        const metadata = await AppMetaData.findOne({ _id: 'app_metadata' });
        const isMsg91Enabled = metadata ? metadata.enable_msg91 : false;

        if (isMsg91Enabled) {
          await sendMSG91OTP(formattedPhone);
          otpMessage = 'OTP sent successfully to your mobile number!';
        } else {
          console.log(`[Auth] MSG91 is disabled. Falling back to SendGrid email for mobile user ${user.email_id}`);
          const sendOTPEmail = emailTemplates.sendOTP(user.user_name, otp);
          await sendEmail(user.email_id, sendOTPEmail.subject, sendOTPEmail.html);
          otpMessage = 'OTP sent successfully to your registered email address!';
        }
      } catch (error) {
        console.error('Failed to send OTP for mobile login:', error);
        otpMessage = 'Failed to deliver OTP. Please contact support.';
      }
    } else {
      console.log('[Login] Invalid format - neither email nor phone:', identifier);
      return res
        .status(400)
        .json({
          success: false,
          message: 'Invalid email or mobile number format.',
        });
    }

    const isMsg91Enabled = (await AppMetaData.findOne({ _id: 'app_metadata' }))?.enable_msg91 || false;
    const isEmail = validateEmail(identifier);

    return res
      .status(200)
      .json({
        success: true,
        message: 'OTP sent successfully!',
        otpMessage: otpMessage,
        data: {
          email_id: user.email_id,
          mobile_number: user.mobile_number,
          sentTo: isEmail ? 'email' : (isMsg91Enabled ? 'phone' : 'email')
        }
      });
  } catch (error) {
    res
      .status(500)
      .json({
        success: false,
        message: 'Error logging in user.',
        error: error.message,
      });
  }
});

const verifyUserOTP = async (identifier, otp) => {
  const query = validateEmail(identifier)
    ? { email_id: identifier }
    : { mobile_number: validateAndFormatPhoneNumber(identifier) };

  const user = await User.findOne(query);

  if (!user) {
    throw new Error('User not found');
  }

  // For phone numbers, verify using MSG91 REST API if enabled
  if (validatePhoneNumber(identifier)) {
    const metadata = await AppMetaData.findOne({ _id: 'app_metadata' });
    const isMsg91Enabled = metadata ? metadata.enable_msg91 : false;

    if (isMsg91Enabled) {
      const formattedPhone = validateAndFormatPhoneNumber(identifier);
      const msg91Response = await verifyMSG91OTP(formattedPhone, otp);

      if (!msg91Response.success) {
        throw new Error(msg91Response.message || 'Invalid OTP');
      }
    } else {
      // Fallback: local OTP verification
      if (isOTPExpired(user.otp_expiry)) {
        throw new Error('OTP expired');
      }

      if (user.otp !== otp) {
        throw new Error('Invalid OTP');
      }
    }
  } else {
    // For email, use local OTP verification
    if (isOTPExpired(user.otp_expiry)) {
      throw new Error('OTP expired');
    }

    if (user.otp !== otp) {
      throw new Error('Invalid OTP');
    }
  }

  const isNewUser = !user.verified;
  if (!user.verified) {
    user.verified = true;
  }
  user.otp = null;
  user.otp_expiry = null;
  await user.save();

  if (isNewUser) {
    try {
      const welcomeEmail = emailTemplates.welcome(user.user_name, otp);
      await sendEmail(user.email_id, welcomeEmail.subject, welcomeEmail.html);
    } catch (emailError) {
      console.error('Failed to send welcome email:', emailError);
    }
  }

  return user;
};

// verify login otp
router.post('/verify-otp', async (req, res) => {
  try {
    const { identifier, otp } = req.body;

    // Validate phone number and OTP (must be strings to prevent type-confusion / operator injection)
    if (typeof identifier !== 'string' || typeof otp !== 'string') {
      return res
        .status(400)
        .json({
          success: false,
          message: 'Phone number/Email Id and OTP are required.',
        });
    }
    if (!identifier || !otp) {
      return res
        .status(400)
        .json({
          success: false,
          message: 'Phone number/Email Id and OTP are required.',
        });
    }

    let user;
    try {
      user = await verifyUserOTP(identifier, otp);
    } catch (error) {
      return res.status(400).json({
        success: false,
        message: error.message
      });
    }

    // Generate JWT token
    const token = jwt.sign(
      {
        id: user._id,
        mobileNumber: user.mobile_number,
        emailid: user.email_id,
      },
      process.env.JWT_SECRET,
      { expiresIn: '7d' } // ✅ 7 days
    );

    const userData = {
      id: user._id,
      userId: user.user_id,
      userName: user.user_name,
      token,
    };

    res.cookie('token', token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production', // HTTPS in prod
      sameSite: process.env.NODE_ENV === 'production' ? 'none' : 'lax',
      maxAge: 7 * 24 * 60 * 60 * 1000, // ✅ 7 days
      path: '/',
      ...(process.env.NODE_ENV === 'production' ? {} : { domain: 'localhost' })
    });

    // Respond with user data and JWT token
    res.status(200).json({
      success: true,
      message: 'User verified successfully',
      data: { userData },
    });
  } catch (error) {
    console.error('Error in verify-otp:', error);
    if (!res.headersSent) {
      return res
        .status(500)
        .json({
          success: false,
          message: 'Internal Server Error',
          details: error.message,
        });
    }
  }
});

// Route to send OTP
// Route to resend OTP
/**
 * Resend OTP endpoint
 * - Only allows resending if user exists
 * - Prevents resending if last OTP was sent less than 90 seconds ago (shared with login)
 * - Generates a new OTP and updates expiry
 * - (Optionally) Sends OTP via email or SMS
 */
router.post('/resend-otp', async (req, res) => {
  try {
    const { identifier } = req.body;

    if (typeof identifier !== 'string' || !identifier) {
      return res
        .status(400)
        .json({
          success: false,
          message: 'Email or mobile number is required.',
        });
    }

    let user;
    if (validateEmail(identifier)) {
      user = await User.findOne({ email_id: identifier });
    } else if (validatePhoneNumber(identifier)) {
      const formattedPhone = validateAndFormatPhoneNumber(identifier);
      user = await User.findOne({ mobile_number: formattedPhone });
    } else {
      return res
        .status(400)
        .json({
          success: false,
          message: 'Invalid email or mobile number format.',
        });
    }

    if (!user) {
      return res
        .status(400)
        .json({ success: false, message: 'User not registered.' });
    }

    // Generate a new OTP unless one went out within the cooldown window
    const otp = generateOTP();
    const { retryAfter } = await issueOtp(user, otp);
    if (retryAfter) return otpCooldownResponse(res, retryAfter);

    // Optionally send OTP via email or SMS
    if (validateEmail(identifier)) {
      try {
        const resendOTPEmail = emailTemplates.resendOtp(user.user_name, otp);
        await sendEmail(user.email_id, resendOTPEmail.subject, resendOTPEmail.html);
      } catch (emailError) {
        console.error('Failed to send Resend OTP email:', emailError);
      }
    } else {
      // Send OTP via SMS (if MSG91 enabled) or Fallback to Email (SendGrid)
      try {
        const metadata = await AppMetaData.findOne({ _id: 'app_metadata' });
        const isMsg91Enabled = metadata ? metadata.enable_msg91 : false;

        if (isMsg91Enabled) {
          await resendMSG91OTP(user.mobile_number);
        } else {
          console.log(`[Auth] MSG91 is disabled. Falling back to SendGrid email for resending OTP to ${user.email_id}`);
          const resendOTPEmail = emailTemplates.resendOtp(user.user_name, otp);
          await sendEmail(user.email_id, resendOTPEmail.subject, resendOTPEmail.html);
        }
      } catch (smsError) {
        console.error('Failed to send Resend OTP via SMS/Email fallback:', smsError);
      }
    }

    const isMsg91Enabled = (await AppMetaData.findOne({ _id: 'app_metadata' }))?.enable_msg91 || false;
    const isEmail = validateEmail(identifier);

    res.json({
      success: true,
      message: `OTP resent to ${identifier}`,
      data: {
        email_id: user.email_id,
        mobile_number: user.mobile_number,
        sentTo: isEmail ? 'email' : (isMsg91Enabled ? 'phone' : 'email')
      }
    });
  } catch (error) {
    res.status(500).json({ error: 'Failed to resend OTP' });
  }
});

// protected user or not
router.get('/protected', authenticateToken, async (req, res) => {
  try {
    res
      .status(200)
      .json({ success: true, message: 'Access granted to protected route!' });
  } catch (error) {
    res.status(500).json({ success: false, error: 'Internal Server Error' });
  }
});

// Fields never sent back to the app. Aadhaar/PAN are hidden while KYC uploads are
// disabled; existing stored values are kept in the database untouched.
const PROFILE_HIDDEN_FIELDS = '-otp -otp_expiry -aadhar_card -pan_card';
const PROFILE_ADDRESS_FIELDS = ['street', 'area', 'city', 'state', 'country'];
const MAX_ADDRESS_FIELD_LENGTH = 200;

const toProfileResponse = (userDoc) => {
  const data = userDoc.toJSON();
  for (const field of PROFILE_HIDDEN_FIELDS.split(' ')) delete data[field.slice(1)];
  return data;
};

// Update profile - user can change only the address and alternate mobile number.
// Accepts JSON (current app) or multipart form data (older cached app builds).
router.patch('/update-profile/:userId', authenticateToken, authorizeSelf(req => req.params.userId), upload.fields([
  // Kept so multipart requests from older app builds still parse. Uploaded
  // Aadhaar/PAN files are ignored while KYC is disabled (see below).
  { name: 'aadhar_card', maxCount: 1 },
  { name: 'pan_card', maxCount: 1 }
]), async (req, res) => {
  const { userId } = req.params;
  const { address, alternate_mobile_number } = req.body;

  // Multipart requests send the address as a JSON string
  let parsedAddress = address;
  if (typeof address === 'string') {
    try {
      parsedAddress = JSON.parse(address);
    } catch (e) {
      return res.status(400).json({ success: false, message: 'Invalid address format' });
    }
  }
  if (parsedAddress !== undefined && parsedAddress !== null
    && (typeof parsedAddress !== 'object' || Array.isArray(parsedAddress))) {
    return res.status(400).json({ success: false, message: 'Invalid address format' });
  }

  const addressUpdates = {};
  for (const field of PROFILE_ADDRESS_FIELDS) {
    const value = parsedAddress?.[field];
    if (value === undefined) continue;
    if (typeof value !== 'string' || value.length > MAX_ADDRESS_FIELD_LENGTH) {
      return res.status(400).json({ success: false, message: `Invalid address ${field}` });
    }
    addressUpdates[field] = value.trim();
  }

  try {
    // Find the user by userId
    const user = await User.findOne({ _id: userId });

    if (!user) {
      return res
        .status(404)
        .json({ success: false, message: 'User not found' });
    }

    // Update only the address and alternate mobile number
    for (const [field, value] of Object.entries(addressUpdates)) {
      user.set(`address.${field}`, value);
    }
    if (alternate_mobile_number !== undefined) {
      user.alternate_mobile_number = alternate_mobile_number;
    }

    // KYC (Aadhaar / PAN) uploads are temporarily disabled. To re-enable, restore
    // these blocks and the matching fields in the app's profile form.
    // if (req.files && req.files.aadhar_card) {
    //   const aadharFile = req.files.aadhar_card[0];
    //   const aadharPublicId = `kyc_${user.user_id || user._id}_aadhar`;
    //   const aadharResult = await uploadToCloudinary(aadharFile, aadharPublicId);
    //   user.aadhar_card = aadharResult.secure_url;
    // }
    // if (req.files && req.files.pan_card) {
    //   const panFile = req.files.pan_card[0];
    //   const panPublicId = `kyc_${user.user_id || user._id}_pan`;
    //   const panResult = await uploadToCloudinary(panFile, panPublicId);
    //   user.pan_card = panResult.secure_url;
    // }

    // Save the updated user details
    await user.save();

    return res.status(200).json({
      success: true,
      message: 'Profile updated successfully',
      data: toProfileResponse(user),
    });
  } catch (error) {
    if (error.name === 'ValidationError') {
      const message = Object.values(error.errors)[0]?.message || 'Invalid profile details';
      return res.status(400).json({ success: false, message });
    }
    console.error('[profile] update failed:', error);
    return res
      .status(500)
      .json({ success: false, message: 'Server error' });
  }
});

// update wallet points
// router.patch('/wallet/:user_id', async (req, res) => {
//   const { user_id } = req.params;
//   const { amount_wallet, silver_wallet, gold_wallet } = req.body;

//   try {
//     const user = await User.findById(user_id);

//     if (!user) {
//       return res.status(404).json({ success: false, message: 'User not found' });
//     }

//     if (amount_wallet !== undefined) {
//       user.amount_wallet = amount_wallet;
//     }
//     if (silver_wallet !== undefined) {
//       user.silver_wallet = silver_wallet;
//     }
//     if (gold_wallet !== undefined) {
//       user.gold_wallet = gold_wallet;
//     }

//     // Save the updated user
//     await user.save();

//     return res.status(200).json({
//       success: true,
//       message: 'Wallet updated successfully',
//       user,
//     });
//   } catch (error) {
//     return res.status(500).json({ success: false, message: 'Server error', error: error.message });
//   }
// });

// Get User Details
router.get('/:userId', authenticateToken, authorizeSelf(req => req.params.userId), async (req, res) => {
  try {
    const { userId } = req.params;
    const user = await User.findById(userId).select(PROFILE_HIDDEN_FIELDS);

    if (!user) {
      return res
        .status(404)
        .json({ success: false, message: 'User not found' });
    }

    res.status(200).json({
      success: true,
      message: 'User fetched successfully',
      data: user,
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// Get User Referral Summary
router.get('/:userId/referral-summary', authenticateToken, authorizeSelf(req => req.params.userId), async (req, res) => {
  try {
    const { userId } = req.params;

    const user = await User.findById(userId);
    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'User not found'
      });
    }

    // Get total referral earnings
    const totalEarnings = await ReferralEarning.aggregate([
      { $match: { earnerId: user._id, status: 'completed' } },
      { $group: { _id: null, total: { $sum: '$amount' } } }
    ]);

    // Get referral count by level
    const referralStats = await ReferralEarning.aggregate([
      { $match: { earnerId: user._id, status: 'completed' } },
      {
        $group: {
          _id: '$level',
          count: { $sum: 1 },
          earnings: { $sum: '$amount' }
        }
      }
    ]);

    const summary = {
      totalReferralEarnings: totalEarnings[0]?.total || 0,
      referralStats: {
        level1: referralStats.find(s => s._id === 1) || { count: 0, earnings: 0 },
        level2: referralStats.find(s => s._id === 2) || { count: 0, earnings: 0 },
        level3: referralStats.find(s => s._id === 3) || { count: 0, earnings: 0 }
      }
    };

    res.status(200).json({
      success: true,
      message: 'Referral summary fetched successfully',
      data: summary
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: 'Internal Server Error',
      details: error.message
    });
  }
});

// verify Transaction this is for android mobile message Receiver
// Protected with a shared API key (x-api-key header) — the Android message app
// must send MSG_APP_API_KEY. Prevents anonymous wallet crediting / referral payouts.
router.post('/verify-transaction', verifyMessageAppKey, async (req, res) => {
  try {
    const { user_id, upi_id, amount, upi_transaction_id } = req.body;

    // Validate transaction details
    if (!upi_transaction_id || !user_id || !upi_id || !amount) {
      return res
        .status(400)
        .json({ success: false, error: 'Transaction details are required.' });
    }

    // Fetch user with lean() for better performance
    const user = await User.findOne({ user_id }, null, { lean: true });
    if (!user) {
      return res
        .status(404)
        .json({ success: false, message: 'User not found.' });
    }
    const transaction = await Transaction.findOneAndUpdate(
      { upi_id: upi_id, upi_transaction_id: upi_transaction_id, status: { $ne: "VERIFIED" } },
      { $set: { status: "VERIFIED" } },   // add/update status
      { new: true }                       // return updated document
    );

    if (!transaction) {
      return res
        .status(404)
        .json({ success: false, message: 'Transaction not found.' });
    }

    // Update user's wallet - use findOneAndUpdate to ensure atomicity
    const userUpdate = await User.findOneAndUpdate(
      { user_id },
      { $inc: { amount_wallet: +transaction.amount } },
      { new: true }
    );

    // Process deposit and referral program up to three levels of referrer
    const percentages = [0.05, 0.03, 0.02]; // Level 1: 5%, Level 2: 3%, Level 3: 2%
    let currentReferrerId = user.referrerId;
    const referralChain = [];
    const referralEarnings = [];

    // Build referral chain and create earning records
    for (let level = 0; level < percentages.length; level++) {
      if (!currentReferrerId) break;

      const referrer = await User.findById(currentReferrerId);
      if (!referrer) break;

      referralChain.push(referrer._id);
      const reward = transaction.amount * percentages[level];

      // Create ReferralEarning record
      const referralEarning = new ReferralEarning({
        earnerId: referrer._id,
        referredUserId: user._id,
        sourceTransactionId: transaction._id,
        amount: reward,
        level: level + 1,
        percentage: percentages[level],
        status: 'pending',
        referralChain: [...referralChain]
      });

      referralEarnings.push(referralEarning);
      currentReferrerId = referrer.referrerId; // Move to the next level up
    }

    // Save all referral earning records
    if (referralEarnings.length > 0) {
      await ReferralEarning.insertMany(referralEarnings);

      // Update referrers' wallets and mark earnings as completed
      for (let i = 0; i < referralEarnings.length; i++) {
        const earning = referralEarnings[i];

        await User.findByIdAndUpdate(
          earning.earnerId,
          { $inc: { amount_wallet: earning.amount } }
        );

        // Mark earning as completed
        earning.status = 'completed';
        await earning.save();
      }
    }

    // Respond with user data
    res.status(200).json({
      success: true,
      message: 'Transaction verified and referral rewards processed successfully',
      data: {
        user: userUpdate,
        referralEarnings: referralEarnings.length
      }
    });
  } catch (error) {
    if (!res.headersSent) {
      return res
        .status(500)
        .json({
          success: false,
          message: 'Internal Server Error',
          details: error.message,
        });
    }
  }
});

// This is created from User applicaton add-fund page
router.post('/add-transaction', authenticateToken, async (req, res) => {
  try {
    const { account_holder_name, upi_id, admin_name, amount, upi_transaction_id, comment, user_id } = req.body;

    // The deposit is recorded against the CALLER's account (from the verified
    // token); a different user_id in the body is rejected (IDOR guard).
    const caller = mongoose.Types.ObjectId.isValid(req.user?.id) ? await User.findById(req.user.id, 'user_id').lean() : null;
    if (!caller || (user_id !== undefined && user_id !== caller.user_id)) {
      return res.status(403).json({ success: false, message: "Forbidden: you can only add funds to your own account" });
    }

    // ✅ Check if this upi_transaction_id already exists
    const existingTransaction = await Transaction.findOne({ upi_transaction_id });

    if (existingTransaction) {
      return res.status(409).json({
        success: false,
        message: "This UPI Transaction ID already exists!",
      });
    }
    // add a new Transaction
    const newTransaction = new Transaction({
      account_holder_name, upi_id, admin_name, amount, upi_transaction_id, comment, user_id
    });
    const savedTransaction = await newTransaction.save();
    res.status(201).json({
      success: true,
      message: 'Transaction Added Sucssfully!',
      data: savedTransaction
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// Logout endpoint (clear cookie)
router.post('/logout', (req, res) => {
  res.clearCookie('token');
  res.json({ message: 'Logged out' });
});

export { router as authRoute };
