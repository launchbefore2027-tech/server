export const emailTemplates = {
    welcome: (userName, otp) => ({
        subject: 'Welcome to Lucky Scratch!',
        html: `
            <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
                <h2>Welcome to Lucky Scratch! 🎉</h2>
                <p>Dear ${userName},</p>
                <p>Thank you for joining Lucky Scratch! We're excited to have you on board.</p>
                <p>Your verification code is:</p>
                <div style="background: #f5f5f5; padding: 15px; text-align: center; font-size: 24px; letter-spacing: 3px; font-weight: bold; color: #333; border-radius: 8px; margin: 20px 0;">
                    ${otp}
                </div>
                <p>Start exploring our games and exciting rewards today!</p>
                <p>If you didn’t request this, you can safely ignore this email.</p>
                <p>Best regards,<br>The Lucky Scratch Team</p>
            </div>
        `
    }),
    sendOTP: (userName, otp) => ({
        subject: 'Verify Your Lucky Scratch Account 🔐',
        html: `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
            <h2 style="color: #f5b301;">Verify Your Account</h2>
            <p>Dear ${userName},</p>
            <p>Thank you for signing up with <strong>Lucky Scratch!</strong></p>
            <p>Please use the verification code below to complete your account setup:</p>
            <div style="background: #f5f5f5; padding: 15px; text-align: center; font-size: 24px; letter-spacing: 3px; font-weight: bold; color: #333; border-radius: 8px; margin: 20px 0;">
                ${otp}
            </div>
            <p>This code is valid for <strong>10 minutes</strong>. Please do not share it with anyone.</p>
            <p>If you didn’t request this, you can safely ignore this email.</p>
            <p>Best regards,<br>The Lucky Scratch Team</p>
        </div>
    `
    }),
    resendOtp: (userName, otp) => ({
        subject: 'Your New Lucky Scratch OTP Code 🔁',
        html: `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
            <h2 style="color: #f5b301;">Here’s Your New OTP Code</h2>
            <p>Dear ${userName},</p>
            <p>We received a request to resend your verification code for <strong>Lucky Scratch</strong>.</p>
            <p>Please use the code below to verify your account:</p>
            <div style="background: #f5f5f5; padding: 15px; text-align: center; font-size: 24px; letter-spacing: 3px; font-weight: bold; color: #333; border-radius: 8px; margin: 20px 0;">
                ${otp}
            </div>
            <p>This code is valid for <strong>10 minutes</strong>. For your security, please do not share it with anyone.</p>
            <p>If you didn’t request a new code, you can safely ignore this email.</p>
            <p>Best regards,<br>The Lucky Scratch Team</p>
        </div>
    `
    }),

    redemptionConfirmation: (userName, metalType, amount, deliveryAddress) => ({
        subject: `${metalType.toUpperCase()} Redemption Confirmation`,
        html: `
            <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
                <h2>Redemption Confirmation 🏆</h2>
                <p>Dear ${userName},</p>
                <p>Your redemption request has been successfully received:</p>
                <ul>
                    <li>Metal Type: ${metalType.toUpperCase()}</li>
                    <li>Amount: ${amount} grams</li>
                    <li>Delivery Address: ${deliveryAddress}</li>
                </ul>
                <p>We will process your request and update you on the delivery status.</p>
                <p>Best regards,<br>The Lucky Scratch Team</p>
            </div>
        `
    }),

    ticketClaim: (userName, ticketDetails, prizeAmount) => ({
        subject: 'Ticket Claim Confirmation',
        html: `
            <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
                <h2>Ticket Claim Confirmation 🎊</h2>
                <p>Dear ${userName},</p>
                <p>Congratulations! Your ticket claim has been successfully processed:</p>
                <ul>
                    <li>Ticket ID: ${ticketDetails.id}</li>
                    <li>Prize Amount: ${prizeAmount}</li>
                </ul>
                <p>Your prize will be credited to your wallet shortly.</p>
                <p>Best regards,<br>The Lucky Scratch Team</p>
            </div>
        `
    }),

    redemptionStatusUpdate: (userName, metalType, amount, status, notes) => ({
        subject: `Redemption Status Update - ${status.toUpperCase()}`,
        html: `
            <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
                <h2>Redemption Status Update 📦</h2>
                <p>Dear ${userName},</p>
                <p>We wanted to update you on the status of your ${metalType} redemption:</p>
                <ul>
                    <li>Metal Type: ${metalType.toUpperCase()}</li>
                    <li>Amount: ${amount}g</li>
                    <li>Status: <strong>${status.toUpperCase()}</strong></li>
                    ${notes ? `<li>Notes: ${notes}</li>` : ''}
                </ul>
                ${status === 'completed' ? '<p>🎉 Your physical metal has been delivered successfully!</p>' : ''}
                ${status === 'processing' ? '<p>📋 Your redemption is currently being processed. We will update you soon!</p>' : ''}
                ${status === 'cancelled' || status === 'failed' ? '<p>💰 The amount has been refunded to your wallet.</p>' : ''}
                <p>Best regards,<br>The Lucky Scratch Team</p>
            </div>
        `
    }),

    trackingIdUpdate: (userName, metalType, amount, trackingId) => ({
        subject: `Tracking ID Available - ${metalType.toUpperCase()} Delivery`,
        html: `
            <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
                <h2>Your Package is on the Way! 🚚</h2>
                <p>Dear ${userName},</p>
                <p>Great news! Your ${metalType} redemption has been dispatched:</p>
                <ul>
                    <li>Metal Type: ${metalType.toUpperCase()}</li>
                    <li>Amount: ${amount}g</li>
                    <li>Tracking ID: <strong>${trackingId}</strong></li>
                </ul>
                <p>You can track your package using the tracking ID provided above with our courier service.</p>
                <p>Expected delivery: 3-7 business days</p>
                <p style="background: #fff3cd; padding: 12px; border-left: 4px solid #f5b301; margin: 20px 0; border-radius: 4px;">
                    <strong>NOTE:</strong> User should update their KYC
                </p>
                <p>Best regards,<br>The Lucky Scratch Team</p>
            </div>
        `
    }),

    contactStatusInProgress: (userName, message) => ({
        subject: 'Your Feedback is Now In Progress 🔄',
        html: `
            <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
                <h2 style="color: #f5b301;">Feedback Update: In Progress</h2>
                <p>Dear ${userName},</p>
                <p>We wanted to let you know that your feedback is now <strong>in progress</strong>.</p>
                <p>Our team is actively working on your request:</p>
                <div style="background: #f5f5f5; padding: 15px; border-left: 4px solid #f5b301; margin: 20px 0; border-radius: 4px;">
                    <em>"${message.length > 150 ? message.substring(0, 150) + '...' : message}"</em>
                </div>
                <p>We will update you once we have a resolution. Thank you for your patience!</p>
                <p>Best regards,<br>The Lucky Scratch Team</p>
            </div>
        `
    }),

    contactStatusSolved: (userName, message) => ({
        subject: 'Your Feedback is Solved ✅',
        html: `
            <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
                <h2 style="color: #4caf50;">Feedback Resolved Successfully! ✅</h2>
                <p>Dear ${userName},</p>
                <p>Great news! Your feedback has been <strong>solved</strong>.</p>
                <p>We have successfully addressed your request:</p>
                <div style="background: #f5f5f5; padding: 15px; border-left: 4px solid #4caf50; margin: 20px 0; border-radius: 4px;">
                    <em>"${message.length > 150 ? message.substring(0, 150) + '...' : message}"</em>
                </div>
                <p>Thank you for reaching out to us! If you have any more questions or concerns, feel free to contact us again.</p>
                <p>Best regards,<br>The Lucky Scratch Team</p>
            </div>
        `
    })
};
