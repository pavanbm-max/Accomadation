// =============================================================================
// EDGE FUNCTION: upload-screenshot (SUPABASE STORAGE & COMPRESSION INTEGRATED)
//
// Accepts compressed image upload (base64 or FormData) for a student,
// admin, or staff submission.
// Stores the image in private bucket 'accommodation-assets' with organized
// folder hierarchy and inserts metadata into 'registration_images'.
// Transitions registration payment status to 'under_review' (PENDING).
// =============================================================================

import { serve } from 'https://deno.land/std@0.177.0/http/server.ts';
import { handleCors, jsonResponse, errorResponse } from '../_shared/cors.ts';
import { getAdminClient } from '../_shared/supabaseClient.ts';

const MAX_BYTES = 10 * 1024 * 1024; // 10 MB raw limit
const ALLOWED_MIME = ['image/jpeg', 'image/png', 'image/jpg', 'image/webp'];
const PRIMARY_BUCKET = 'accommodation-assets';
const FALLBACK_BUCKET = 'payment-screenshots';

serve(async (req: Request) => {
  const cors = handleCors(req);
  if (cors) return cors;

  try {
    if (req.method !== 'POST') {
      return errorResponse('Method not allowed', 405);
    }

    const contentType = req.headers.get('content-type') || '';
    let scanToken = '';
    let userNote = '';
    let uploadSource: 'student' | 'admin' | 'staff' = 'student';
    let fileBuffer: Uint8Array | null = null;
    let fileExt = 'webp';
    let mimeType = 'image/webp';

    // Compression & audit metadata
    let originalFileSize: number | null = null;
    let compressedFileSize: number | null = null;
    let compressionPercentage: number | null = null;
    let imageWidth: number | null = null;
    let imageHeight: number | null = null;
    let sha256Hash: string | null = null;

    if (contentType.includes('multipart/form-data')) {
      const formData = await req.formData();
      scanToken = (formData.get('scanToken') as string) || '';
      userNote = (formData.get('userNote') as string) || '';
      uploadSource = ((formData.get('uploadSource') as string) || 'student') as any;

      originalFileSize = formData.get('originalFileSize') ? Number(formData.get('originalFileSize')) : null;
      compressedFileSize = formData.get('compressedFileSize') ? Number(formData.get('compressedFileSize')) : null;
      compressionPercentage = formData.get('compressionPercentage') ? Number(formData.get('compressionPercentage')) : null;
      imageWidth = formData.get('imageWidth') ? Number(formData.get('imageWidth')) : null;
      imageHeight = formData.get('imageHeight') ? Number(formData.get('imageHeight')) : null;
      sha256Hash = (formData.get('sha256Hash') as string) || null;

      const file = formData.get('screenshot') as File;
      if (!file) {
        return errorResponse('No screenshot file uploaded');
      }

      if (file.size > MAX_BYTES) {
        return errorResponse('File size exceeds the allowable limit.');
      }

      if (!ALLOWED_MIME.includes(file.type)) {
        return errorResponse('Invalid file format. Only WebP, JPG, and PNG are allowed.');
      }

      mimeType = file.type;
      fileExt = file.name.split('.').pop() || (mimeType === 'image/webp' ? 'webp' : 'jpg');
      fileBuffer = new Uint8Array(await file.arrayBuffer());
    } else {
      // JSON payload with base64 data
      const body = await req.json();
      scanToken = body.scanToken || '';
      userNote = body.userNote || '';
      uploadSource = body.uploadSource || 'student';

      originalFileSize = body.originalFileSize ?? null;
      compressedFileSize = body.compressedFileSize ?? null;
      compressionPercentage = body.compressionPercentage ?? null;
      imageWidth = body.imageWidth ?? null;
      imageHeight = body.imageHeight ?? null;
      sha256Hash = body.sha256Hash ?? null;

      const base64Data = body.base64Image;
      if (!base64Data) {
        return errorResponse('base64Image string is required');
      }

      const match = base64Data.match(/^data:(image\/[a-zA-Z+]+);base64,(.+)$/);
      let rawBase64 = base64Data;
      if (match) {
        mimeType = match[1];
        rawBase64 = match[2];
        fileExt = mimeType.split('/')[1] || 'webp';
      }

      if (!ALLOWED_MIME.includes(mimeType)) {
        return errorResponse('Invalid file format. Only WebP, JPG, and PNG are allowed.');
      }

      const binaryStr = atob(rawBase64);
      if (binaryStr.length > MAX_BYTES) {
        return errorResponse('File size exceeds allowable limit.');
      }

      fileBuffer = new Uint8Array(binaryStr.length);
      for (let i = 0; i < binaryStr.length; i++) {
        fileBuffer[i] = binaryStr.charCodeAt(i);
      }
    }

    if (!scanToken) {
      return errorResponse('Scan token or reference ID is required');
    }

    if (!fileBuffer) {
      return errorResponse('File content is empty');
    }

    const supabase = getAdminClient();

    // Fetch registration (matches scan_token or reference_id)
    const cleanToken = scanToken.trim();
    const { data: reg, error: fetchErr } = await supabase
      .from('registrations')
      .select('id, payment_status, reference_id, full_name, email')
      .or(`scan_token.eq.${cleanToken},reference_id.eq.${cleanToken}`)
      .single();

    if (fetchErr || !reg) {
      return errorResponse('Registration not found', 404);
    }

    const isAlreadyPaid = reg.payment_status === 'paid' || reg.payment_status === 'paid_at_desk';

    // Determine target folder based on uploadSource
    let folderPrefix = 'payment-proofs/student-uploads';
    if (uploadSource === 'staff') {
      folderPrefix = 'payment-proofs/staff-captures';
    } else if (uploadSource === 'admin') {
      folderPrefix = 'payment-proofs/admin-captures';
    }

    const timestamp = Date.now();
    const storagePath = `${folderPrefix}/${reg.id}/${timestamp}_proof.${fileExt}`;
    let targetBucket = PRIMARY_BUCKET;

    // Try primary bucket 'accommodation-assets' first
    let uploadRes = await supabase.storage
      .from(targetBucket)
      .upload(storagePath, fileBuffer, {
        contentType: mimeType,
        upsert: true,
      });

    // If bucket doesn't exist yet, attempt to create it
    if (uploadRes.error && uploadRes.error.message.includes('Bucket not found')) {
      try {
        await supabase.storage.createBucket(PRIMARY_BUCKET, {
          public: false,
          fileSizeLimit: 5242880,
          allowedMimeTypes: ALLOWED_MIME,
        });
        // Retry upload to primary
        uploadRes = await supabase.storage
          .from(PRIMARY_BUCKET)
          .upload(storagePath, fileBuffer, {
            contentType: mimeType,
            upsert: true,
          });
      } catch {
        // Fallback to legacy bucket
        targetBucket = FALLBACK_BUCKET;
        uploadRes = await supabase.storage
          .from(FALLBACK_BUCKET)
          .upload(storagePath, fileBuffer, {
            contentType: mimeType,
            upsert: true,
          });
      }
    }

    if (uploadRes.error) {
      console.error('Storage upload error:', uploadRes.error);
      return errorResponse('Failed to upload image to Supabase Storage: ' + uploadRes.error.message);
    }

    // Insert record into registration_images table
    let imageRecordId: string | null = null;
    try {
      const { data: imgData, error: imgErr } = await supabase
        .from('registration_images')
        .insert({
          registration_id: reg.id,
          storage_bucket: targetBucket,
          storage_path: storagePath,
          image_type: isAlreadyPaid ? 'profile_image' : 'payment_proof',
          upload_source: uploadSource,
          original_file_size: originalFileSize || fileBuffer.length,
          compressed_file_size: compressedFileSize || fileBuffer.length,
          compression_percentage: compressionPercentage || 0,
          image_format: mimeType,
          image_width: imageWidth,
          image_height: imageHeight,
          sha256_hash: sha256Hash,
        })
        .select('id')
        .single();

      if (!imgErr && imgData) {
        imageRecordId = imgData.id;
      }
    } catch (dbErr) {
      console.warn('Note: registration_images table insert warning:', dbErr);
    }

    // Update registration
    const updatePayload: Record<string, any> = {
      screenshot_path: storagePath,
      admin_note: userNote
        ? `[${uploadSource.toUpperCase()}] ${userNote}`
        : isAlreadyPaid
        ? `[${uploadSource.toUpperCase()}] Confirmed payment receipt uploaded`
        : `[${uploadSource.toUpperCase()}] Payment proof uploaded`,
    };

    if (!isAlreadyPaid) {
      updatePayload.payment_status = 'under_review';
      updatePayload.screenshot_review_reason = null; // Clear any prior rejection reason
    }

    const { error: updateError } = await supabase
      .from('registrations')
      .update(updatePayload)
      .eq('id', reg.id);

    if (updateError) {
      console.error('Registration status update error:', updateError);
      return errorResponse('Failed to update registration status: ' + updateError.message);
    }

    return jsonResponse({
      success: true,
      status: isAlreadyPaid ? reg.payment_status : 'under_review',
      logicalStatus: isAlreadyPaid ? 'CONFIRMED' : 'PENDING',
      referenceId: reg.reference_id,
      storageBucket: targetBucket,
      storagePath,
      imageId: imageRecordId,
      message: isAlreadyPaid
        ? 'Official payment receipt uploaded and successfully attached to your confirmed booking!'
        : 'Payment verification is in progress. Our committee will review your payment details. If your payment is successfully verified, you will receive your accommodation QR code and confirmation email. Please wait for confirmation from the committee.',
    });
  } catch (err: any) {
    console.error('upload-screenshot error:', err);
    return errorResponse(err.message || 'Server error', 500);
  }
});
