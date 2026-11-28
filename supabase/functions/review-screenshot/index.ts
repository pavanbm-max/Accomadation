// =============================================================================
// EDGE FUNCTION: review-screenshot (ADMIN ONLY)
//
// Allows an administrator to approve or reject a payment screenshot:
// - Approve (CONFIRMED): transitions status to 'paid', records admin verification
//   details, queues and triggers automated confirmation email with QR code.
// - Reject (REJECTED): transitions status to 'failed', records rejection reason
//   visible to participant for re-upload. NEVER sends email/QR.
// - GET: Generates secure signed storage URLs for viewing private screenshots.
// =============================================================================

import { serve } from 'https://deno.land/std@0.177.0/http/server.ts';
import { handleCors, jsonResponse, errorResponse } from '../_shared/cors.ts';
import { getAdminClient } from '../_shared/supabaseClient.ts';

const PRIMARY_BUCKET = 'accommodation-assets';
const FALLBACK_BUCKET = 'payment-screenshots';

serve(async (req: Request) => {
  const cors = handleCors(req);
  if (cors) return cors;

  try {
    const authHeader = req.headers.get('Authorization') || '';
    const supabase = getAdminClient();

    const token = authHeader.replace('Bearer ', '');
    const { data: { user }, error: userError } = await supabase.auth.getUser(token);

    if (userError || !user) {
      return errorResponse('Unauthorized: Valid admin token required', 401);
    }

    const { data: profile } = await supabase
      .from('profiles')
      .select('id, role, full_name')
      .eq('id', user.id)
      .single();

    if (!profile || profile.role !== 'admin') {
      return errorResponse('Forbidden: Admin privilege required.', 403);
    }

    // =========================================================================
    // GET: Generate Signed URL for private payment proof preview
    // =========================================================================
    if (req.method === 'GET') {
      const url = new URL(req.url);
      const filePath = url.searchParams.get('path');
      if (!filePath) {
        return errorResponse('Screenshot path parameter is required.');
      }

      // Check primary bucket first
      let bucketToUse = PRIMARY_BUCKET;
      let signedRes = await supabase.storage
        .from(bucketToUse)
        .createSignedUrl(filePath, 3600); // 1 hour validity

      // Fallback to legacy bucket if not found in primary
      if (signedRes.error || !signedRes.data) {
        bucketToUse = FALLBACK_BUCKET;
        signedRes = await supabase.storage
          .from(bucketToUse)
          .createSignedUrl(filePath, 3600);
      }

      if (signedRes.error || !signedRes.data) {
        return errorResponse('Failed to create signed URL: ' + (signedRes.error?.message || 'File not found'));
      }

      return jsonResponse({
        signedUrl: signedRes.data.signedUrl,
        bucket: bucketToUse,
        path: filePath,
        expiresIn: 3600,
      });
    }

    if (req.method !== 'POST') {
      return errorResponse('Method not allowed', 405);
    }

    const { registrationId, decision, rejectionReason, transactionId } = await req.json();

    if (!registrationId || !decision) {
      return errorResponse('registrationId and decision ("approve" or "reject") are required.');
    }

    const { data: reg, error: regError } = await supabase
      .from('registrations')
      .select('*')
      .eq('id', registrationId)
      .single();

    if (regError || !reg) {
      return errorResponse('Registration not found', 404);
    }

    // =========================================================================
    // DECISION: APPROVE (CONFIRMED)
    // =========================================================================
    if (decision === 'approve') {
      const verifiedTxnId = transactionId || `VERIFIED_UPI_${Date.now()}`;
      const paidAt = new Date().toISOString();

      const { error: updErr } = await supabase
        .from('registrations')
        .update({
          payment_status: 'paid',
          payment_method: 'upi_screenshot_verified',
          transaction_id: verifiedTxnId,
          paid_at: paidAt,
          screenshot_review_reason: null,
          admin_note: `Payment verified by Admin ${profile.full_name} (${user.id}) at ${paidAt}. UTR: ${verifiedTxnId}`,
        })
        .eq('id', reg.id);

      if (updErr) {
        return errorResponse('Failed to approve registration: ' + updErr.message);
      }

      // Queue and dispatch confirmation email
      const origin = Deno.env.get('PUBLIC_APP_URL') || Deno.env.get('SITE_URL') || req.headers.get('origin') || 'http://localhost:5173';
      const scanUrl = `${origin}/confirmation/${reg.scan_token}`;

      await supabase.from('email_outbox').insert({
        registration_id: reg.id,
        to_email: reg.email,
        subject: `Payment Verified & Accommodation Confirmed - Ref: ${reg.reference_id}`,
        body_html: `
          <div style="font-family:sans-serif;padding:24px;color:#1e293b;max-width:600px;margin:0 auto;border:1px solid #e2e8f0;border-radius:12px;">
            <h2 style="color:#10b981;margin-bottom:8px;">Payment Verified Successfully!</h2>
            <p>Dear <strong>${reg.full_name}</strong>,</p>
            <p>Your payment screenshot has been approved and verified by the hostel committee.</p>
            <p><strong>Booking Reference:</strong> ${reg.reference_id}</p>
            <p><strong>Verified UTR/Txn:</strong> ${verifiedTxnId}</p>
            <p><strong>Amount Confirmed:</strong> ₹${Number(reg.amount).toLocaleString('en-IN')}</p>
            <p><strong>Check-in:</strong> ${reg.check_in_date} to ${reg.check_out_date} (${reg.nights} nights)</p>
            <div style="margin:24px 0;text-align:center;">
              <a href="${scanUrl}" style="background-color:#10b981;color:white;padding:12px 24px;text-decoration:none;border-radius:8px;font-weight:bold;display:inline-block;">View Verified QR Pass</a>
            </div>
            <p style="font-size:12px;color:#64748b;">Please present your digital QR pass at the accommodation desk upon arrival.</p>
          </div>
        `,
        type: 'confirmation',
        status: 'queued',
      });

      // Attempt immediate dispatch via internal edge function trigger
      try {
        const supabaseUrl = Deno.env.get('SUPABASE_URL') || '';
        const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
        if (supabaseUrl && serviceKey) {
          const emailRes = await fetch(`${supabaseUrl}/functions/v1/send-confirmation`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${serviceKey}`,
            },
            body: JSON.stringify({ scanToken: reg.scan_token, sendToTeam: true }),
          });
          if (!emailRes.ok) {
            console.warn('send-confirmation returned non-OK:', emailRes.status, await emailRes.text());
          }
        }
      } catch (e) {
        console.warn('send-confirmation invocation error:', e);
      }

      return jsonResponse({
        success: true,
        status: 'paid',
        logicalStatus: 'CONFIRMED',
        referenceId: reg.reference_id,
        scanToken: reg.scan_token,
        qrPassUrl: scanUrl,
        message: 'Payment verified successfully. Registration marked as confirmed and QR pass issued.',
      });
    }

    // =========================================================================
    // DECISION: REJECT (REJECTED)
    // =========================================================================
    if (decision === 'reject') {
      if (!rejectionReason || rejectionReason.trim().length < 4) {
        return errorResponse('A clear rejection reason is required (minimum 4 characters).');
      }

      const timestamp = new Date().toISOString();
      const reasonText = rejectionReason.trim();

      const { error: updErr } = await supabase
        .from('registrations')
        .update({
          payment_status: 'failed',
          screenshot_review_reason: reasonText,
          admin_note: `Payment rejected by Admin ${profile.full_name} (${user.id}) at ${timestamp}: ${reasonText}`,
        })
        .eq('id', reg.id);

      if (updErr) {
        return errorResponse('Failed to reject registration: ' + updErr.message);
      }

      return jsonResponse({
        success: true,
        status: 'failed',
        logicalStatus: 'REJECTED',
        referenceId: reg.reference_id,
        reason: reasonText,
        message: 'Payment screenshot rejected. Rejection reason recorded for participant re-submission.',
      });
    }

    return errorResponse('Invalid decision. Must be "approve" or "reject".', 400);
  } catch (err: any) {
    console.error('review-screenshot error:', err);
    return errorResponse(err.message || 'Server error', 500);
  }
});
