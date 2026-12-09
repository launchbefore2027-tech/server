// import otpGenerator from 'otp-generator';

export const generateOTP = () => {
    return Math.floor(100000 + Math.random() * 900000).toString();
};

export const isOTPExpired = (expiry) => {
    return new Date() > expiry;
};
