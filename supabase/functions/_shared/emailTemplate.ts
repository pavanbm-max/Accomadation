// =============================================================================
// OFFICIAL CONFIRMATION EMAIL TEMPLATE GENERATOR
// Dual-Branded: GM University & IGNITRON 2K26
// Cross-client compatible (Gmail, Outlook, Apple Mail, Yahoo, iOS/Android)
// =============================================================================

export interface EmailTemplateData {
  hostelName?: string;
  logoUrl?: string;
  fullName: string;
  firstName?: string;
  referenceId: string;
  scanUrl: string;
  checkInDate: string;
  checkOutDate: string;
  nights: number;
  ratePerNight: number;
  flatFee: number;
  amountPaid: number;
  transactionId: string;
  paidDate: string;
  paymentMethod: string;
  refundPolicyText?: string;
  supportEmail?: string;
  supportPhone?: string;
}

export const GMU_LOGO_EMAIL_URL = 'https://tbtulpputazklaastqnb.supabase.co/storage/v1/object/public/public-assets/gmu-logo.png';
export const IGNITRON_LOGO_EMAIL_URL = 'https://tbtulpputazklaastqnb.supabase.co/storage/v1/object/public/public-assets/ignitron-2k26-logo.png';

export function escapeHtml(str: unknown): string {
  if (str === null || str === undefined) return '';
  return String(str).replace(/[&<>'"]/g, (tag) => {
    switch (tag) {
      case '&': return '&amp;';
      case '<': return '&lt;';
      case '>': return '&gt;';
      case "'": return '&#39;';
      case '"': return '&quot;';
      default: return tag;
    }
  });
}

export function buildConfirmationEmailHtml(data: EmailTemplateData): string {
  const safeFullName = escapeHtml(data.fullName);
  const safeFirstName = escapeHtml(data.firstName || data.fullName.split(' ')[0] || 'Guest');
  const safeSupportEmail = escapeHtml(data.supportEmail || 'pavan.b.m1598@gmail.com');
  const safeSupportPhone = escapeHtml(data.supportPhone || '+91 99807 45913');
  const safeRefId = escapeHtml(data.referenceId);
  const safeTxnId = escapeHtml(data.transactionId || 'TXN_VERIFIED');
  const safePaymentMethod = escapeHtml(data.paymentMethod || 'Online UPI');
  const safePaidDate = escapeHtml(data.paidDate);

  // Scannable QR code generated via high-availability HTTPS endpoint
  const qrCodeUrl = `https://quickchart.io/qr?text=${encodeURIComponent(data.scanUrl)}&size=240&margin=1&format=png`;

  const rateFormatted = `₹${Number(data.ratePerNight).toLocaleString('en-IN')}`;
  const nightsTotal = `₹${(data.nights * Number(data.ratePerNight)).toLocaleString('en-IN')}`;
  const flatFeeFormatted = `₹${Number(data.flatFee || 0).toLocaleString('en-IN')}`;
  const amountPaidFormatted = `₹${Number(data.amountPaid).toLocaleString('en-IN')}`;

  const flatFeeRow = (data.flatFee && data.flatFee > 0) ? `
    <tr>
      <td style="padding:10px 0;color:#94ACB5;border-bottom:1px solid #102A33;font-size:13px;">Amenities &amp; Registration Fee</td>
      <td align="right" style="padding:10px 0;color:#F0FDF9;border-bottom:1px solid #102A33;font-weight:600;font-size:13px;">${flatFeeFormatted}</td>
    </tr>
  ` : '';

  return `<!DOCTYPE html>
<html lang="en" xmlns="http://www.w3.org/1999/xhtml">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light dark">
<meta name="supported-color-schemes" content="light dark">
<title>Stay Pass Confirmed – ${safeRefId}</title>
<style>
  body, table, td, a { -webkit-text-size-adjust: 100%; -ms-text-size-adjust: 100%; }
  table, td { mso-table-lspace: 0pt; mso-table-rspace: 0pt; }
  img { -ms-interpolation-mode: bicubic; border: 0; outline: none; text-decoration: none; display: block; }
  body { margin: 0 !important; padding: 0 !important; width: 100% !important; background-color: #02070A !important; }

  @media only screen and (max-width: 620px) {
    .container { width: 100% !important; }
    .px { padding-left: 20px !important; padding-right: 20px !important; }
    .stack { display: block !important; width: 100% !important; }
    .stack-gap { padding-bottom: 14px !important; }
    .ref { font-size: 22px !important; letter-spacing: 1.5px !important; }
    .h1 { font-size: 22px !important; line-height: 28px !important; }
    .qr { width: 160px !important; height: 160px !important; }
  }
</style>
</head>

<body style="margin:0;padding:0;background-color:#02070A;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;-webkit-font-smoothing:antialiased;">

<!-- Preheader preview text for mail clients -->
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;mso-hide:all;">
  Stay Pass Confirmed: Ignitron 2K26 Hostel Accommodation. Ref: ${safeRefId}. Present this QR at reception.
  &#8199;&#847;&zwnj;&nbsp;&#8199;&#847;&zwnj;&nbsp;&#8199;&#847;&zwnj;&nbsp;
</div>

<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#02070A;">
  <tr>
    <td align="center" style="padding:32px 14px 48px 14px;">

      <table role="presentation" class="container" width="600" cellpadding="0" cellspacing="0" border="0" style="width:600px;max-width:600px;margin:0 auto;">

        <!-- DUAL-BRANDED INSTITUTIONAL HEADER -->
        <tr>
          <td align="center" style="padding:0 0 24px 0;">
            <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:0 auto;">
              <tr>
                <!-- GM University Crest -->
                <td align="center" valign="middle" style="padding-right:16px;">
                  <img src="${GMU_LOGO_EMAIL_URL}" width="52" height="52" alt="GM University" style="width:52px;height:52px;display:block;border:0;outline:none;" />
                </td>

                <!-- Vertical Hairline Divider -->
                <td width="1" style="width:1px;background-color:rgba(255,255,255,0.22);height:44px;font-size:0;line-height:0;">&nbsp;</td>

                <!-- IGNITRON 2K26 Official Wordmark -->
                <td align="left" valign="middle" style="padding-left:16px;">
                  <img src="${IGNITRON_LOGO_EMAIL_URL}" width="156" height="50" alt="IGNITRON 2K26" style="width:156px;height:auto;display:block;border:0;outline:none;" />
                  <div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;font-size:10px;font-weight:700;color:#00F5B8;letter-spacing:1.5px;text-transform:uppercase;padding-top:3px;">
                    Campus Accommodation Desk
                  </div>
                </td>
              </tr>
            </table>
          </td>
        </tr>

        <!-- MAIN PASS CARD -->
        <tr>
          <td style="background-color:#051319;border:1px solid rgba(0,245,184,0.25);border-radius:18px;overflow:hidden;box-shadow:0 12px 40px rgba(0,0,0,0.6);">

            <!-- Top Color Accent Bar -->
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
              <tr>
                <td height="4" style="height:4px;background:linear-gradient(90deg, #00F5B8 0%, #00C49F 50%, #00A3FF 100%);font-size:0;line-height:0;">&nbsp;</td>
              </tr>
            </table>

            <!-- Pass Hero Header -->
            <div class="px" style="padding:32px 36px 20px 36px;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td>
                    <!-- Verification Pill Badge -->
                    <table role="presentation" cellpadding="0" cellspacing="0" border="0">
                      <tr>
                        <td style="background-color:rgba(0,245,184,0.12);border:1px solid rgba(0,245,184,0.35);border-radius:24px;padding:5px 14px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;font-size:11px;font-weight:700;color:#00F5B8;letter-spacing:0.5px;">
                          &#10003;&nbsp; BOOKING CONFIRMED &bull; PAYMENT VERIFIED
                        </td>
                      </tr>
                    </table>
                  </td>
                </tr>

                <tr>
                  <td class="h1" style="padding-top:16px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;font-size:26px;line-height:32px;font-weight:800;color:#F0FDF9;letter-spacing:-0.5px;">
                    Stay pass confirmed, ${safeFirstName}.
                  </td>
                </tr>

                <tr>
                  <td style="padding-top:8px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;font-size:14px;line-height:22px;color:#94ACB5;">
                    Your accommodation booking for <strong>IGNITRON 2K26</strong> has been registered and paid. Present the digital pass below upon arrival at the campus desk.
                  </td>
                </tr>
              </table>
            </div>

            <!-- Pass Reference Card & Scannable QR Voucher -->
            <div class="px" style="padding:0 36px 28px 36px;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#020B0F;border:1px solid rgba(0,245,184,0.2);border-radius:14px;overflow:hidden;">
                
                <!-- Reference ID Header Strip -->
                <tr>
                  <td style="background-color:#071E26;padding:12px 20px;border-bottom:1px solid rgba(0,245,184,0.18);">
                    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                      <tr>
                        <td>
                          <div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:1.2px;color:#7E9DA7;">
                            Official Allotment Reference
                          </div>
                          <div class="ref" style="font-family:'Courier New',Courier,monospace;font-size:24px;font-weight:800;letter-spacing:2px;color:#00F5B8;padding-top:2px;">
                            ${safeRefId}
                          </div>
                        </td>
                        <td align="right" valign="middle">
                          <span style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;font-size:10px;font-weight:700;color:#00F5B8;background-color:rgba(0,245,184,0.14);border:1px solid rgba(0,245,184,0.3);padding:4px 10px;border-radius:6px;display:inline-block;letter-spacing:0.5px;">
                            DIGITAL PASS
                          </span>
                        </td>
                      </tr>
                    </table>
                  </td>
                </tr>

                <!-- QR Center Section -->
                <tr>
                  <td align="center" style="padding:28px 20px;">
                    <table role="presentation" cellpadding="0" cellspacing="0" border="0">
                      <tr>
                        <td align="center" style="background-color:#FFFFFF;border-radius:12px;padding:14px;box-shadow:0 6px 24px rgba(0,0,0,0.45);">
                          <img class="qr" src="${qrCodeUrl}" width="180" height="180" alt="Check-in QR code for ${safeRefId}" style="width:180px;height:180px;display:block;">
                        </td>
                      </tr>
                    </table>

                    <div style="padding-top:14px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;font-size:14px;font-weight:700;color:#F0FDF9;">
                      Scan at desk for hostel allotment
                    </div>
                    <div style="padding-top:4px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;font-size:12px;color:#7E9DA7;">
                      Keep this email handy or download the offline pass below
                    </div>

                    <!-- Direct Link CTA Button -->
                    <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin-top:16px;">
                      <tr>
                        <td align="center" style="background:linear-gradient(135deg, #00F5B8 0%, #00C49F 100%);border-radius:8px;padding:11px 24px;">
                          <a href="${data.scanUrl}" style="color:#021713;text-decoration:none;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;font-size:12px;font-weight:800;letter-spacing:0.5px;display:inline-block;text-transform:uppercase;">
                            View Live Digital Pass &rarr;
                          </a>
                        </td>
                      </tr>
                    </table>
                  </td>
                </tr>

                <!-- Stay Schedule Details Strip -->
                <tr>
                  <td style="background-color:#04141A;padding:18px 20px;border-top:1px solid rgba(0,245,184,0.15);">
                    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                      <tr>
                        <td class="stack stack-gap" width="34%" valign="top" style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;">
                          <div style="font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:1px;color:#7E9DA7;">Check-in</div>
                          <div style="padding-top:3px;font-size:14px;font-weight:700;color:#F0FDF9;">${data.checkInDate}</div>
                        </td>
                        <td class="stack stack-gap" width="34%" valign="top" style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;">
                          <div style="font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:1px;color:#7E9DA7;">Check-out</div>
                          <div style="padding-top:3px;font-size:14px;font-weight:700;color:#F0FDF9;">${data.checkOutDate}</div>
                        </td>
                        <td class="stack" width="32%" valign="top" style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;">
                          <div style="font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:1px;color:#7E9DA7;">Duration</div>
                          <div style="padding-top:3px;font-size:14px;font-weight:700;color:#00F5B8;">${data.nights} night(s)</div>
                        </td>
                      </tr>
                      <tr>
                        <td colspan="3" style="padding-top:14px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;">
                          <div style="font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:1px;color:#7E9DA7;">Registered Guest</div>
                          <div style="padding-top:3px;font-size:14px;font-weight:700;color:#F0FDF9;">${safeFullName}</div>
                        </td>
                      </tr>
                    </table>
                  </td>
                </tr>

              </table>
            </div>

            <!-- Itemized Payment Summary -->
            <div class="px" style="padding:0 36px 28px 36px;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;">
                <tr>
                  <td style="font-size:14px;font-weight:700;color:#F0FDF9;padding-bottom:10px;border-bottom:1px solid rgba(0,245,184,0.18);">
                    Payment Settlement Summary
                  </td>
                </tr>
                <tr>
                  <td style="padding-top:10px;">
                    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                      <tr>
                        <td style="padding:6px 0;color:#94ACB5;font-size:13px;">
                          Stay Tariff (${data.nights} night(s) &times; ${rateFormatted})
                        </td>
                        <td align="right" style="padding:6px 0;color:#F0FDF9;font-weight:600;font-size:13px;">
                          ${nightsTotal}
                        </td>
                      </tr>
                      ${flatFeeRow}
                      <tr>
                        <td style="padding:10px 0 4px 0;font-size:14px;font-weight:800;color:#F0FDF9;border-top:1px solid rgba(0,245,184,0.15);">
                          Total Amount Paid
                        </td>
                        <td align="right" style="padding:10px 0 4px 0;font-size:18px;font-weight:800;color:#00F5B8;border-top:1px solid rgba(0,245,184,0.15);">
                          ${amountPaidFormatted}
                        </td>
                      </tr>
                    </table>
                  </td>
                </tr>
              </table>

              <!-- Transaction Audit Box -->
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-top:14px;background-color:#020B0F;border:1px solid rgba(0,245,184,0.15);border-radius:10px;">
                <tr>
                  <td style="padding:12px 16px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;font-size:12px;line-height:18px;">
                    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                      <tr>
                        <td width="36%" style="padding:2px 0;color:#7E9DA7;">Transaction ID</td>
                        <td style="padding:2px 0;color:#F0FDF9;font-family:'Courier New',Courier,monospace;font-size:12px;word-break:break-all;">${safeTxnId}</td>
                      </tr>
                      <tr>
                        <td style="padding:2px 0;color:#7E9DA7;">Payment Mode</td>
                        <td style="padding:2px 0;color:#F0FDF9;">${safePaymentMethod}</td>
                      </tr>
                      <tr>
                        <td style="padding:2px 0;color:#7E9DA7;">Settlement Date</td>
                        <td style="padding:2px 0;color:#F0FDF9;">${safePaidDate}</td>
                      </tr>
                    </table>
                  </td>
                </tr>
              </table>
            </div>

            <!-- Important Desk Guidelines -->
            <div class="px" style="padding:0 36px 28px 36px;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#030E13;border:1px solid rgba(0,245,184,0.14);border-radius:12px;padding:16px 20px;">
                <tr>
                  <td style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;font-size:12px;font-weight:700;color:#00F5B8;letter-spacing:0.5px;text-transform:uppercase;padding-bottom:10px;">
                    Important Check-in Instructions
                  </td>
                </tr>
                <tr>
                  <td style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;font-size:12px;line-height:20px;color:#94ACB5;">
                    <div style="padding-bottom:6px;">
                      <strong style="color:#F0FDF9;">1. ID Requirement:</strong> Carry your original College Student ID and Govt Photo ID (Aadhaar / Voter ID). Both are mandatory for physical verification.
                    </div>
                    <div style="padding-bottom:6px;">
                      <strong style="color:#F0FDF9;">2. Reporting Venue:</strong> Report to the <em>Hostel Allocation Center</em>, Main Reception Building, GM University Campus, Davangere.
                    </div>
                    <div style="padding-bottom:6px;">
                      <strong style="color:#F0FDF9;">3. Desk Timings:</strong> The allocation desk operates from <strong>8:00 AM to 10:00 PM</strong> daily throughout the fest.
                    </div>
                    <div>
                      <strong style="color:#F0FDF9;">4. Accommodation Inclusions:</strong> Basic bedding and cot provided. Campus mess and food courts are accessible within walking distance.
                    </div>
                  </td>
                </tr>
              </table>
            </div>

            <!-- Card Bottom Footer Helpdesk -->
            <div class="px" style="background-color:#04141A;padding:20px 36px;border-top:1px solid rgba(0,245,184,0.18);">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td align="center" style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;font-size:12px;line-height:20px;color:#94ACB5;">
                    <div>Need assistance with your stay or arrival?</div>
                    <div style="padding-top:4px;">
                      <a href="tel:${safeSupportPhone}" style="color:#00F5B8;font-weight:700;text-decoration:none;">${safeSupportPhone}</a>
                      &nbsp;&bull;&nbsp;
                      <a href="mailto:${safeSupportEmail}" style="color:#00F5B8;font-weight:700;text-decoration:none;">${safeSupportEmail}</a>
                    </div>
                  </td>
                </tr>
              </table>
            </div>

          </td>
        </tr>

        <!-- INSTITUTIONAL FOOTER & LEGAL DISCLAIMER -->
        <tr>
          <td align="center" style="padding:24px 20px 0 20px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;font-size:11px;line-height:17px;color:#5A7E88;">
            GM University &bull; Post Box No. 4, PB Road, Davangere, Karnataka 577006<br>
            IGNITRON 2K26 Annual National Technical Symposium &bull; Hostel Accommodation Committee<br>
            This pass was issued to <strong>${safeFullName}</strong>. Unauthorized duplication or transfer is prohibited.
          </td>
        </tr>

      </table>

    </td>
  </tr>
</table>

</body>
</html>`;
}

export function buildConfirmationEmailText(data: EmailTemplateData): string {
  const firstName = data.firstName || data.fullName.split(' ')[0] || 'Guest';
  const supportEmail = data.supportEmail || 'pavan.b.m1598@gmail.com';
  const supportPhone = data.supportPhone || '+91 99807 45913';

  return `
============================================================
GM UNIVERSITY, DAVANGERE
IGNITRON 2K26 CAMPUS ACCOMMODATION CONFIRMATION & PASS
============================================================

Dear ${firstName},

Your accommodation booking is confirmed for IGNITRON 2K26.

BOOKING & ALLOTMENT DETAILS:
------------------------------------------------------------
Guest Name:         ${data.fullName}
Allotment Ref ID:   ${data.referenceId}
Check-In Date:      ${data.checkInDate}
Check-Out Date:     ${data.checkOutDate}
Duration:           ${data.nights} Night(s)
Amount Paid:        INR ${Number(data.amountPaid).toLocaleString('en-IN')}
Transaction ID:     ${data.transactionId}
Payment Method:     ${data.paymentMethod}
Status:             Confirmed & Paid

OFFICIAL DIGITAL QR PASS:
------------------------------------------------------------
Access your live QR pass and offline booking slip at:
${data.scanUrl}

Please present the QR code on your phone at the hostel desk.

IMPORTANT CHECK-IN INSTRUCTIONS:
------------------------------------------------------------
1. ID Proof: Carry your original College Student ID and a Govt
   Photo ID (Aadhaar / Voter ID). Both are mandatory.
2. Location: Hostel Allocation Center, Main Reception,
   GM University Campus, PB Road, Davangere.
3. Desk Timings: 8:00 AM - 10:00 PM daily.

HELPDESK & SUPPORT:
------------------------------------------------------------
Phone / WhatsApp:  ${supportPhone}
Support Email:     ${supportEmail}

Thank you,
Hostel Accommodation Committee
GM University, Davangere
============================================================
`.trim();
}
