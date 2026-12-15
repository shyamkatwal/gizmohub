
import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "http://localhost:5173",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const jsonResponse = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: {
      ...corsHeaders,
      "Content-Type": "application/json",
    },
  });

// Generate HMAC-SHA256 signature
async function generateSignature(
  message: string,
  secret: string,
) {
  const encoder = new TextEncoder();

  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );

  const signature = await crypto.subtle.sign(
    "HMAC",
    key,
    encoder.encode(message),
  );

  return btoa(
    String.fromCharCode(...new Uint8Array(signature)),
  );
}

// Compare signatures without ordinary string comparison
function signaturesMatch(a: string, b: string) {
  const encoder = new TextEncoder();
  const first = encoder.encode(a);
  const second = encoder.encode(b);

  if (first.length !== second.length) return false;

  let difference = 0;

  for (let i = 0; i < first.length; i++) {
    difference |= first[i] ^ second[i];
  }

  return difference === 0;
}

// Verify the signature returned by eSewa
async function verifyResponseSignature(
  responseData: Record<string, unknown>,
  secret: string,
) {
  const signedFields = responseData.signed_field_names;

  if (typeof signedFields !== "string") return false;

  const fields = signedFields.split(",");

  const requiredFields = [
    "status",
    "total_amount",
    "transaction_uuid",
    "product_code",
  ];

  if (!requiredFields.every((field) => fields.includes(field))) {
    return false;
  }

  const message = fields
    .map((field) => {
      const value = responseData[field];

      if (value === undefined || value === null) {
        throw new Error("Missing signed response field");
      }

      return `${field}=${value}`;
    })
    .join(",");

  const expectedSignature = await generateSignature(
    message,
    secret,
  );

  return signaturesMatch(
    expectedSignature,
    String(responseData.signature ?? ""),
  );
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  if (req.method !== "POST") {
    return jsonResponse(
      { error: "Method not allowed" },
      405,
    );
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
    const serviceRoleKey = Deno.env.get(
      "SUPABASE_SERVICE_ROLE_KEY",
    )!;

    const secretKey = Deno.env.get("ESEWA_SECRET_KEY");
    const productCode = Deno.env.get("ESEWA_PRODUCT_CODE");

    if (
      !supabaseUrl ||
      !anonKey ||
      !serviceRoleKey ||
      !secretKey ||
      !productCode
    ) {
      throw new Error("Payment configuration is incomplete");
    }

    // 1. Verify the logged-in customer
    const authorization = req.headers.get("Authorization");

    if (!authorization?.startsWith("Bearer ")) {
      return jsonResponse(
        { error: "Please log in first" },
        401,
      );
    }

    const token = authorization.slice(7);

    const authClient = createClient(
      supabaseUrl,
      anonKey,
      {
        auth: {
          persistSession: false,
          autoRefreshToken: false,
        },
      },
    );

    const { data: userData, error: authError } =
      await authClient.auth.getUser(token);

    if (authError || !userData.user) {
      return jsonResponse(
        { error: "Invalid login session" },
        401,
      );
    }

    // 2. Create trusted backend database client
    const admin = createClient(
      supabaseUrl,
      serviceRoleKey,
      {
        auth: {
          persistSession: false,
          autoRefreshToken: false,
        },
      },
    );

    // 3. Read eSewa response
    const body = await req.json();
    const encodedData = body.data;

    if (
      typeof encodedData !== "string" ||
      encodedData.length > 10000
    ) {
      return jsonResponse(
        { error: "Invalid payment response" },
        400,
      );
    }

    const decodedData = atob(encodedData);
    const responseData = JSON.parse(decodedData);

    // 4. Verify response signature
    const validSignature = await verifyResponseSignature(
      responseData,
      secretKey,
    );

    if (!validSignature) {
      return jsonResponse(
        { error: "Invalid payment signature" },
        400,
      );
    }

    // 5. Check eSewa response details
    const transactionUuid = responseData.transaction_uuid;

    if (
      responseData.status !== "COMPLETE" ||
      responseData.product_code !== productCode ||
      typeof transactionUuid !== "string"
    ) {
      return jsonResponse(
        { error: "Payment is not complete" },
        400,
      );
    }

    // 6. Find the matching order belonging to this customer
    const { data: order, error: orderError } = await admin
      .from("orders")
      .select("*")
      .eq("transaction_uuid", transactionUuid)
      .eq("user_id", userData.user.id)
      .single();

    if (orderError || !order) {
      return jsonResponse(
        { error: "Order not found" },
        404,
      );
    }

    // 7. Match the amount against our database
    const responseAmount = Number(
      String(responseData.total_amount).replaceAll(",", ""),
    );

    const orderAmount = Number(order.total_amount);

    if (
      !Number.isFinite(responseAmount) ||
      Math.abs(responseAmount - orderAmount) > 0.001
    ) {
      return jsonResponse(
        { error: "Payment amount does not match order" },
        400,
      );
    }

    // 8. Ask eSewa directly for transaction status
    const statusUrl = new URL(
      "https://rc.esewa.com.np/api/epay/transaction/status/",
    );

    statusUrl.searchParams.set("product_code", productCode);
    statusUrl.searchParams.set(
      "total_amount",
      orderAmount.toFixed(2),
    );
    statusUrl.searchParams.set(
      "transaction_uuid",
      transactionUuid,
    );

    const statusResponse = await fetch(statusUrl);

    if (!statusResponse.ok) {
      throw new Error("Unable to contact eSewa status API");
    }

    const paymentStatus = await statusResponse.json();

    // 9. Confirm the independent status response
    const statusAmount = Number(paymentStatus.total_amount);

    if (
      paymentStatus.status !== "COMPLETE" ||
      paymentStatus.product_code !== productCode ||
      paymentStatus.transaction_uuid !== transactionUuid ||
      !Number.isFinite(statusAmount) ||
      Math.abs(statusAmount - orderAmount) > 0.001 ||
      !paymentStatus.ref_id
    ) {
      return jsonResponse(
        { error: "eSewa has not confirmed this payment" },
        400,
      );
    }

    // 10. Update the order only after all checks pass
    const { error: updateError } = await admin
      .from("orders")
      .update({
        payment_status: "paid",
        order_status: "processing",
        esewa_ref_id: String(paymentStatus.ref_id),
        updated_at: new Date().toISOString(),
      })
      .eq("id", order.id)
      .eq("payment_status", "pending");

    if (updateError) {
      throw updateError;
    }

    return jsonResponse({
      success: true,
      message: "Payment verified successfully",
      orderId: order.id,
    });
  } catch (error) {
    console.error("eSewa verification error:", error);

    return jsonResponse(
      { error: "Unable to verify payment" },
      500,
    );
  }
});
