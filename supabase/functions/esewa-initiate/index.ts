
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

// Generate eSewa HMAC-SHA256 signature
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

Deno.serve(async (req) => {
  // Handle browser CORS preflight
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  if (req.method !== "POST") {
    return jsonResponse({ error: "Method not allowed" }, 405);
  }

  try {
    // Read server environment variables
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
    const serviceRoleKey = Deno.env.get(
      "SUPABASE_SERVICE_ROLE_KEY",
    )!;

    const productCode = Deno.env.get("ESEWA_PRODUCT_CODE");
    const secretKey = Deno.env.get("ESEWA_SECRET_KEY");
    const appUrl = Deno.env.get("APP_BASE_URL");
    const environment = Deno.env.get("ESEWA_ENV");

    if (
      !supabaseUrl ||
      !anonKey ||
      !serviceRoleKey ||
      !productCode ||
      !secretKey ||
      !appUrl ||
      environment !== "sandbox"
    ) {
      throw new Error("Payment server configuration is incomplete");
    }

    // 1. Verify customer authentication
    const authorization = req.headers.get("Authorization");

    if (!authorization?.startsWith("Bearer ")) {
      return jsonResponse({ error: "Please log in first" }, 401);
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
      return jsonResponse({ error: "Invalid login session" }, 401);
    }

    // Admin client is used only inside this trusted backend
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

    // 2. Read and validate checkout information
    const body = await req.json();
    const { items, delivery } = body;

    if (
      !Array.isArray(items) ||
      items.length === 0 ||
      items.length > 50 ||
      !delivery
    ) {
      return jsonResponse({ error: "Invalid order details" }, 400);
    }

    const requiredFields = [
      "full_name",
      "email",
      "phone",
      "address",
      "city",
      "district",
    ];

    for (const field of requiredFields) {
      if (
        typeof delivery[field] !== "string" ||
        !delivery[field].trim()
      ) {
        return jsonResponse(
          { error: `Missing delivery field: ${field}` },
          400,
        );
      }
    }

    // 3. Combine duplicate products and validate quantities
    const quantityMap = new Map<string, number>();

    for (const item of items) {
      const productId = String(item?.product_id ?? "");
      const quantity = Number(item?.quantity);

      if (
        !productId ||
        !Number.isInteger(quantity) ||
        quantity < 1 ||
        quantity > 99
      ) {
        return jsonResponse(
          { error: "Invalid product or quantity" },
          400,
        );
      }

      quantityMap.set(
        productId,
        (quantityMap.get(productId) ?? 0) + quantity,
      );
    }

    for (const quantity of quantityMap.values()) {
      if (quantity > 99) {
        return jsonResponse(
          { error: "Maximum quantity is 99 per product" },
          400,
        );
      }
    }

    const productIds = [...quantityMap.keys()];

    // 4. Get trusted prices from Supabase
    const { data: products, error: productsError } = await admin
      .from("products")
      .select("id, name, price, image, is_active")
      .in("id", productIds);

    if (productsError) {
      throw productsError;
    }

    if (!products || products.length !== productIds.length) {
      return jsonResponse(
        { error: "One or more products were not found" },
        400,
      );
    }

    if (products.some((product) => !product.is_active)) {
      return jsonResponse(
        { error: "One or more products are unavailable" },
        400,
      );
    }

    // 5. Calculate order totals using database prices
    const orderItems = products.map((product) => {
      const quantity = quantityMap.get(product.id)!;
      const unitPrice = Number(product.price);
      const lineTotal = unitPrice * quantity;

      if (!Number.isFinite(unitPrice) || unitPrice < 0) {
        throw new Error("Invalid product price");
      }

      return {
        product_id: product.id,
        product_name: product.name,
        product_image: product.image,
        unit_price: unitPrice.toFixed(2),
        quantity,
        line_total: lineTotal.toFixed(2),
      };
    });

    const subtotal = orderItems.reduce(
      (sum, item) => sum + Number(item.line_total),
      0,
    );

    const shippingFee = subtotal >= 5000 ? 0 : 150;
    const total = subtotal + shippingFee;

    if (total <= 0 || !Number.isFinite(total)) {
      return jsonResponse({ error: "Invalid order total" }, 400);
    }

    const amount = subtotal.toFixed(2);
    const taxAmount = "0.00";
    const serviceCharge = "0.00";
    const deliveryCharge = shippingFee.toFixed(2);
    const totalAmount = total.toFixed(2);

    // 6. Generate a unique eSewa transaction ID
    const transactionUuid = crypto.randomUUID();

    // 7. Create the order in Supabase
    const { data: order, error: orderError } = await admin
      .from("orders")
      .insert({
        user_id: userData.user.id,
        order_status: "pending",
        payment_status: "pending",
        payment_method: "esewa",
        subtotal: amount,
        shipping_fee: deliveryCharge,
        total_amount: totalAmount,
        currency: "NPR",
        full_name: delivery.full_name.trim(),
        phone: delivery.phone.trim(),
        address: delivery.address.trim(),
        city: delivery.city.trim(),
        district: delivery.district.trim(),
        transaction_uuid: transactionUuid,
        email: delivery.email.trim(),
      })
      .select("id")
      .single();

    if (orderError) {
      throw orderError;
    }

    // 8. Save order items
    const { error: itemsError } = await admin
      .from("order_items")
      .insert(
        orderItems.map((item) => ({
          ...item,
          order_id: order.id,
        })),
      );

    if (itemsError) {
      await admin
        .from("orders")
        .delete()
        .eq("id", order.id);

      throw itemsError;
    }

    // 9. Create signed eSewa payment details
    const signedFieldNames =
      "total_amount,transaction_uuid,product_code";

    const signatureMessage =
      `total_amount=${totalAmount},` +
      `transaction_uuid=${transactionUuid},` +
      `product_code=${productCode}`;

    const signature = await generateSignature(
      signatureMessage,
      secretKey,
    );

    const baseUrl = appUrl.replace(/\/+$/, "");

    const paymentFields = {
      amount,
      tax_amount: taxAmount,
      product_service_charge: serviceCharge,
      product_delivery_charge: deliveryCharge,
      total_amount: totalAmount,
      transaction_uuid: transactionUuid,
      product_code: productCode,
      success_url:
        `${baseUrl}/payment-success?order_id=${order.id}`,
      failure_url:
        `${baseUrl}/payment-failed?order_id=${order.id}`,
      signed_field_names: signedFieldNames,
      signature,
    };

    // 10. Return payment form information to React
    return jsonResponse({
      success: true,
      orderId: order.id,
      paymentUrl:
        "https://rc-epay.esewa.com.np/api/epay/main/v2/form",
      paymentFields,
    });
  } catch (error) {
    console.error("eSewa initiation error:", error);

    return jsonResponse(
      { error: "Unable to initiate payment" },
      500,
    );
  }
});
