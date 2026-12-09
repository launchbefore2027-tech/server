# MSG91 OTP Integration - Production Readiness Checklist

## ✅ Code Integration Status

### REST API Implementation
- ✅ Using MSG91_AUTHKEY only (no TOKEN fallback)
- ✅ Send OTP: `http://api.msg91.com/api/sendotp.php`
- ✅ Verify OTP: `http://api.msg91.com/api/verifyRequestOTP.php`
- ✅ Resend OTP: `http://api.msg91.com/api/retryotp.php`
- ✅ Complete debug logging (URL, headers, response body)
- ✅ Production error handling (invalid OTP, expired OTP, IP whitelist, authkey failures)
- ✅ No Widget SDK dependencies
- ✅ Clean, maintainable code

### Integration Points
- ✅ Registration: `routes/user/auth.js` - sends OTP via MSG91 REST API
- ✅ Login: `routes/user/auth.js` - sends OTP via MSG91 REST API
- ✅ Verify: `routes/user/auth.js` - verifies OTP via MSG91 REST API
- ✅ Resend: `routes/user/auth.js` - resends OTP via MSG91 REST API
- ✅ Debug route: `routes/debug/msg91Debug.js` - `/debug/msg91-status` endpoint

### Environment Variables
```
MSG91_AUTHKEY=502128Ahc6rsDrCx169be7c50P1
MSG91_TEMPLATE_ID=69be863e2adb3715a505eb12
MSG91_SENDER_ID=13042007
```

## ⚠️ Production Requirements (User Action Required)

### 1. DLT Registration (MANDATORY for India SMS Delivery)

**Why Required:**
- India TRAI regulations require DLT registration for all SMS
- Without DLT, SMS is blocked at carrier level
- API returns success but SMS never reaches the phone

**Steps to Complete:**
1. Go to MSG91 Dashboard → DLT Registration
2. Register your entity/business
3. Get PE (Principal Entity) ID
4. Register sender ID `13042007` with DLT
5. Get sender ID approved by DLT portal
6. Register template `69be863e2adb3715a505eb12` with DLT
7. Get template approved by DLT portal
8. Complete PE-TM chain binding on DLT platform

**Documentation:**
- https://msg91.com/help/dlt-registration-in-india
- https://msg91.com/help/dlt-registration-in-india/dlt-process

### 2. IP Whitelist (Required for Verify/Resend)

**Why Required:**
- MSG91 requires IP whitelist for verify and resend operations
- Without whitelist, verify/resend fail with code 418

**Steps to Complete:**
1. Go to MSG91 Dashboard → Settings → IP Whitelist
2. Add your production server public IP
3. Add your development server public IP (if needed)
4. Save and verify

**Current Public IP:** `106.195.42.145` (development)

### 3. Template Configuration

**Verify in MSG91 Dashboard:**
1. Go to MSG91 Dashboard → OTP → Templates
2. Verify template `69be863e2adb3715a505eb12` is active
3. Verify template is approved
4. Verify sender ID `13042007` is mapped correctly
5. Verify DLT mapping is valid
6. Verify template content includes `##OTP##` placeholder

### 4. Account Balance

**Verify in MSG91 Dashboard:**
1. Go to MSG91 Dashboard → Wallet
2. Ensure sufficient balance for production volume
3. Set up auto-recharge if needed

## 🧪 Testing Checklist

### Pre-Production Testing
- [ ] Test send OTP with production credentials
- [ ] Test verify OTP with production credentials
- [ ] Test resend OTP with production credentials
- [ ] Verify SMS delivery to actual phone numbers
- [ ] Test with multiple phone numbers
- [ ] Test error scenarios (invalid OTP, expired OTP)
- [ ] Test IP whitelist functionality
- [ ] Test `/debug/msg91-status` endpoint

### Production Testing
- [ ] Test with production DLT registration
- [ ] Test with production IP whitelist
- [ ] Test with production template approval
- [ ] Load test with concurrent OTP requests
- [ ] Monitor delivery reports in MSG91 dashboard
- [ ] Verify delivery success rate > 95%

## 📊 Monitoring & Maintenance

### MSG91 Dashboard Monitoring
- Check delivery reports regularly
- Monitor failed OTP attempts
- Track delivery success rate
- Monitor account balance
- Review error logs

### Application Monitoring
- Monitor OTP send success rate
- Monitor OTP verify success rate
- Track API response times
- Log all MSG91 API errors
- Alert on delivery failures

## 🚀 Deployment Steps

1. **Complete DLT Registration** (do this first)
2. **Configure IP Whitelist** (add production server IP)
3. **Verify Template Approval** (ensure DLT approved)
4. **Update Production .env** (set production MSG91_AUTHKEY)
5. **Deploy to Production**
6. **Run Production Tests**
7. **Monitor Initial Traffic**
8. **Set Up Monitoring Alerts**

## 📝 Notes

- **Current Status:** Code is production-ready, waiting for DLT registration
- **API Success ≠ SMS Delivery:** API may return success but SMS fails without DLT
- **Test Numbers:** 7200374802, 9790808096 (both tested, API success, no SMS delivery due to DLT)
- **Error Code 418:** IP not whitelisted (fix by adding IP to MSG91 dashboard)
- **Error Code 201:** Invalid authkey (fix by using correct MSG91_AUTHKEY)

## 🆘 Troubleshooting

### SMS Not Delivered
1. Check DLT registration status
2. Check template approval status
3. Check sender ID approval status
4. Check delivery reports in MSG91 dashboard
5. Verify phone number format (91XXXXXXXXXX)

### Verify/Resend Failing
1. Check IP whitelist in MSG91 dashboard
2. Verify MSG91_AUTHKEY is correct
3. Check server public IP hasn't changed
4. Verify OTP hasn't expired (5 minutes)

### API Errors
1. Check MSG91_AUTHKEY in .env
2. Check MSG91_TEMPLATE_ID in .env
3. Check MSG91_SENDER_ID in .env
4. Review debug logs in `/debug/msg91-status`
5. Check MSG91 dashboard for account issues
