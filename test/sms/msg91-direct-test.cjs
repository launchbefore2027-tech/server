const axios = require('axios');
const authkey = "502128Ahc6rsDrCx169be7c50P1";
const template_id = "69be863e2adb3715a505eb12";
const mobile = "917200374802";
const otp = "889977";

async function run() {
  try {
    const url = `https://control.msg91.com/api/v5/otp?template_id=${template_id}&mobile=${mobile}&otp=${otp}`;
    console.log("Calling URL via Query Params:", url);
    const res = await axios.post(url, {}, { headers: { authkey } });
    console.log("Response:", res.data);
  } catch (e) {
    console.log("Error:", e.response ? e.response.data : e.message);
  }
}
run();