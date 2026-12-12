// Sign-in codes. For the pilot build every code is a fixed test code (OTP_MODE=test).
// Real SMS through MSG91 replaces sendCode/verifyCode before members use the app.

export function otpMode(): "test" | "sms" {
  return process.env.OTP_MODE === "sms" ? "sms" : "test";
}

export async function sendCode(phone: string): Promise<void> {
  if (otpMode() === "test") return;
  throw new Error(`SMS sign-in is not set up yet (phone ${phone.slice(-4)})`);
}

export async function verifyCode(_phone: string, code: string): Promise<boolean> {
  if (otpMode() === "test") return code === (process.env.OTP_TEST_CODE || "123456");
  return false;
}
