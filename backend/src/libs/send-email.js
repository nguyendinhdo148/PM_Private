import dotenv from "dotenv";

dotenv.config();

// Gửi mail qua Brevo (HTTP API, miễn phí 300 mail/ngày).
// .env: BREVO_API_KEY = API key (v3) ; FROM_EMAIL = email người gửi đã xác thực trong Brevo
const BREVO_URL = "https://api.brevo.com/v3/smtp/email";
const SENDER_NAME = process.env.FROM_NAME || "Project Management";

export const sendEmail = async (to, subject, html) => {
  const apiKey = process.env.BREVO_API_KEY;
  const fromEmail = process.env.FROM_EMAIL;
  if (!apiKey || !fromEmail) {
    console.error("Error sending email: thiếu BREVO_API_KEY hoặc FROM_EMAIL trong .env");
    return false;
  }

  try {
    const res = await fetch(BREVO_URL, {
      method: "POST",
      headers: { "api-key": apiKey, "Content-Type": "application/json", accept: "application/json" },
      body: JSON.stringify({
        sender: { name: SENDER_NAME, email: fromEmail },
        to: [{ email: to }],
        subject,
        htmlContent: html,
      }),
    });
    if (!res.ok) {
      console.error(`Error sending email (Brevo ${res.status}):`, await res.text());
      return false;
    }
    console.log("Email sent successfully.");
    return true;
  } catch (error) {
    console.error("Error sending email:", error);
    return false;
  }
};
