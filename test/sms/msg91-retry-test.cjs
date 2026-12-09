const axios = require('axios');
const authkey = "502128TnDpfb4C6a153b72P1";
const mobile = "917200374802";
async function run() {
  try {
    const url = `https://control.msg91.com/api/v5/otp/retry?mobile=${mobile}&retrytype=text`;
    const res = await axios.post(url, {}, { headers: { authkey } });
    console.log("Retry Response:", res.data);
  } catch (e) {
    console.log("Retry Error:", e.response ? e.response.data : e.message);
  }
}
run();