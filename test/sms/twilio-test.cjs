const twilio = require('twilio');
require('dotenv').config();

const client = twilio(process.env.TWILIO_ACCOUNT_SID, process.env.TWILIO_AUTH_TOKEN);

async function run() {
  try {
    console.log("Sending Twilio SMS to +917200374802...");
    const msg = await client.messages.create({
      body: "Test from Twilio directly",
      from: process.env.TWILIO_PHONE_NUMBER,
      to: "+917200374802"
    });
    console.log("Success Twilio:", msg.sid);
  } catch (e) {
    console.log("Error Twilio:", e.message);
  }
}
run();