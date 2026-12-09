import nodemailer from 'nodemailer';
import dotenv from 'dotenv';
// import sgMail from "@sendgrid/mail";
import { Resend } from 'resend';

dotenv.config();

// const transporter = nodemailer.createTransport({
//     host: process.env.SMTP_HOST,
//     port: process.env.SMTP_PORT,
//     secure: process.env.SMTP_SECURE === 'true',
//     auth: {
//         user: process.env.SMTP_USER,
//         pass: process.env.SMTP_PASSWORD
//     }
// });
// const transporter = nodemailer.createTransport({
//     host: process.env.SMTP_HOST,
//     port: process.env.SMTP_PORT,
//     secure: false,
//     auth: {
//         user: "apikey",
//         pass: process.env.SENDGRID_API_KEY
//     },
//     connectionTimeout: 20000,
//     socketTimeout: 20000,
//     tls: { rejectUnauthorized: false },
// });

// transporter.verify((error, success) => {
//     if (error) console.error("SMTP connection failed:", error);
//     else console.log("SMTP connection successful:", success);
// });

// const transporter = nodemailer.createTransport({
//     host: "smtp.sendgrid.net",
//     port: 587,
//     secure: false,
//     auth: {
//         user: "apikey",                 // literal string "apikey"
//         pass: process.env.SENDGRID_API_KEY
//     }
// });



const PORT = process.env.PORT || 3000;
const RESEND_API_KEY = process.env.RESEND_API_KEY;
const FROM_EMAIL = process.env.RESEND_FROM_EMAIL;
const FROM_NAME = process.env.RESEND_FROM_NAME || "";

if (!RESEND_API_KEY) {
    console.error("Missing RESEND_API_KEY in .env");
}

const resend = RESEND_API_KEY ? new Resend(RESEND_API_KEY) : null;

export const sendEmail = async (to, subject, html) => {
    if (!resend) {
        console.error("Resend client not initialized. Missing RESEND_API_KEY.");
        return { success: false, error: "Resend not configured" };
    }
    try {
        const from = FROM_NAME ? `${FROM_NAME} <${FROM_EMAIL}>` : FROM_EMAIL;
        const { data, error } = await resend.emails.send({ from, to, subject, html });
        if (error) {
            console.error('Error sending email:', error);
            return { success: false, error };
        }
        console.log('Email sent successfully:', data?.id);
        return { success: true, info: data };
    } catch (err) {
        console.error('Error sending email:', err);
        return { success: false, error: err?.message || err };
    }
};

// Uncomment these once Gmail config has been completed

// import nodemailer from 'nodemailer';
// import dotenv from 'dotenv';
// import { google } from 'googleapis';

// dotenv.config();

// const oAuth2Client = new google.auth.OAuth2(
//     process.env.GOOGLE_CLIENT_ID,
//     process.env.GOOGLE_CLIENT_SECRET,
//     'https://developers.google.com/oauthplayground' // redirect URI used earlier
// );

// oAuth2Client.setCredentials({ refresh_token: process.env.GOOGLE_REFRESH_TOKEN });

// async function createTransporter() {
//     const accessToken = await oAuth2Client.getAccessToken();

//     const transporter = nodemailer.createTransport({
//         service: 'gmail',
//         auth: {
//             type: 'OAuth2',
//             user: process.env.SMTP_USER,
//             clientId: process.env.GOOGLE_CLIENT_ID,
//             clientSecret: process.env.GOOGLE_CLIENT_SECRET,
//             refreshToken: process.env.GOOGLE_REFRESH_TOKEN,
//             accessToken: accessToken?.token || accessToken,
//         },
//     });

//     return transporter;
// }

// export const sendEmail = async (to, subject, html) => {
//     try {
//         const mailOptions = {
//             from: process.env.SMTP_FROM_EMAIL,
//             to,
//             subject,
//             html
//         };

//         const info = await transporter.sendMail(mailOptions);
//         console.log('Email sent successfully:', info.messageId);
//         return true;
//     } catch (error) {
//         console.error('Error sending email:', error);
//         return false;
//     }
// };