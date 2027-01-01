import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.4";
import { requireAdmin } from "../_shared/admin-auth.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const adminEmail = Deno.env.get("ADMIN_NOTIFICATION_EMAIL") || "";
const shopifyStoreDomain = Deno.env.get("SHOPIFY_STORE_DOMAIN") || "swifliving-showroom-build-xw1vp.myshopify.com";
const SHOPIFY_API_VERSION = "2025-07";
const siteUrl = Deno.env.get("SITE_URL") || "https://luxe-calm-shop.lovable.app";

type ShopifyRequestResult =
  | {
      success: true;
      data: unknown;
      text: string;
      status: number;
    }
  | {
      success: false;
      error: string;
      details?: string;
      status: number;
    };

function jsonResponse(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function parseJsonSafely(text: string) {
  try {
    return text ? JSON.parse(text) : null;
  } catch {
    return text;
  }
}

function stringifyDetails(value: unknown) {
  if (typeof value === "string") return value;
  if (value == null) return "";
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}

function redactedTokenName(name: string) {
  return name.startsWith("SHOPIFY_ONLINE_ACCESS_TOKEN") ? "SHOPIFY_ONLINE_ACCESS_TOKEN" : name;
}

async function shopifyAdminRequest(
  endpoint: string,
  options: {
    method?: string;
    body?: Record<string, unknown>;
  } = {},
): Promise<ShopifyRequestResult> {
  // Collect all candidate tokens
  const envObj = Deno.env.toObject();
  const candidates: { name: string; value: string }[] = [];

  for (const [key, value] of Object.entries(envObj)) {
    if (key.startsWith("SHOPIFY_ONLINE_ACCESS_TOKEN") && value) {
      candidates.unshift({ name: key, value }); // prefer online tokens
    }
  }
  const adminToken = Deno.env.get("SHOPIFY_ADMIN_TOKEN");
  if (adminToken) candidates.push({ name: "SHOPIFY_ADMIN_TOKEN", value: adminToken });
  const accessToken = Deno.env.get("SHOPIFY_ACCESS_TOKEN");
  if (accessToken) candidates.push({ name: "SHOPIFY_ACCESS_TOKEN", value: accessToken });

  if (candidates.length === 0) {
    console.error("[OFFER] No Shopify tokens found");
    return { success: false, error: "Shopify is not authenticated.", status: 502 };
  }

  // Try each token
  for (const candidate of candidates) {
    try {
      const url = `https://${shopifyStoreDomain}/admin/api/${SHOPIFY_API_VERSION}/${endpoint}`;
      console.log(`[OFFER] Trying ${candidate.name} for ${options.method ?? "GET"} ${url}`);

      const response = await fetch(url, {
        method: options.method ?? "GET",
        headers: {
          "Content-Type": "application/json",
          "X-Shopify-Access-Token": candidate.value,
        },
        body: options.body ? JSON.stringify(options.body) : undefined,
      });

      const text = await response.text();
      const data = parseJsonSafely(text);

      if (response.ok) {
        console.log(`[OFFER] Shopify ${endpoint} succeeded with ${candidate.name}`);
        return { success: true, data, text, status: response.status };
      }

      if (response.status === 401 || response.status === 403) {
        const details = stringifyDetails(data);
        console.warn(
          `[OFFER] Token ${redactedTokenName(candidate.name)} rejected (${response.status}): ${details || "no response body"}`,
        );
        continue;
      }

      const details = stringifyDetails(data);
      console.error(`[OFFER] Shopify ${endpoint} failed: ${response.status} ${details}`);
      return {
        success: false,
        error: "Shopify could not process this offer request.",
        details,
        status: response.status,
      };
    } catch (err) {
      console.error(`[OFFER] Error with ${candidate.name}:`, err);
      continue;
    }
  }

  return {
    success: false,
    error:
      "Shopify Admin access is missing draft order permissions. The connected token can read products, but it cannot create draft orders.",
    details:
      "Reconnect alone will not fix this unless the Shopify connection grants draft order/admin order scopes. Update the Shopify Admin token/connection permissions, then redeploy this function.",
    status: 401,
  };
}

async function sendOfferEmail(
  supabase: any,
  templateName: string,
  recipientEmail: string,
  templateData: Record<string, any>,
  idempotencyKey: string,
) {
  try {
    const { error } = await supabase.functions.invoke("send-transactional-email", {
      body: {
        templateName,
        recipientEmail,
        idempotencyKey,
        templateData,
      },
    });

    if (error) {
      console.error(`[OFFER] Failed to send ${templateName} email:`, error);
    } else {
      console.log(`[OFFER] ${templateName} email queued for ${recipientEmail}`);
    }
  } catch (err) {
    console.error(`[OFFER] Error sending ${templateName} email:`, err);
  }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const supabase = createClient(supabaseUrl, supabaseServiceKey);
    const body = await req.json();
    const { action } = body;

    if (action === "new_offer") {
      const { productTitle, offerAmount, buyerEmail } = body;

      if (adminEmail) {
        console.log(`[OFFER NOTIFICATION] New offer from ${buyerEmail} for ${productTitle}: £${offerAmount}`);
        console.log(`Admin email would be sent to: ${adminEmail}`);
      }

      return jsonResponse({ success: true });
    }

    if (
      action === "accept" ||
      action === "decline" ||
      action === "counter" ||
      action === "reserve_counter" ||
      action === "record_counter"
    ) {
      const auth = await requireAdmin(req);
      if (!auth.ok) {
        return jsonResponse({ error: auth.error }, auth.status);
      }
      const { offerId, counterAmount } = body;

      const { data: offer, error: fetchErr } = await supabase.from("offers").select("*").eq("id", offerId).single();

      if (fetchErr || !offer) {
        return jsonResponse({ error: "Offer not found" }, 404);
      }

      if (
        !["pending", "countered"].includes(offer.status) ||
        offer.shopify_draft_order_id ||
        offer.shopify_invoice_url
      ) {
        return jsonResponse(
          { error: "This offer is closed or has a checkout link. Manage its draft in Shopify." },
          409,
        );
      }
      if (action === "decline" && offer.status === "countered" && Date.now() - Date.parse(offer.updated_at) < 90000) {
        return jsonResponse({ error: "A counter is being prepared." }, 409);
      }
      if (action === "decline") {
        await supabase.from("offers").update({ status: "declined" }).eq("id", offerId);

        await sendOfferEmail(
          supabase,
          "offer-declined",
          offer.buyer_email,
          {
            productTitle: offer.product_title,
            originalPrice: Number(offer.original_price).toFixed(2),
            offerAmount: Number(offer.offer_amount).toFixed(2),
            shopUrl: `${siteUrl}/shop`,
          },
          `offer-declined-${offerId}`,
        );

        return jsonResponse({ success: true });
      }

      if (action === "counter") {
        // Prevent cached older admin screens from sending the obsolete standalone email.
        return jsonResponse({ error: "Refresh Furniture100 admin to send the Shopify checkout link." }, 409);
      }

      if (action === "reserve_counter" || action === "record_counter") {
        if (
          typeof counterAmount !== "number" ||
          !Number.isFinite(counterAmount) ||
          counterAmount <= 0 ||
          counterAmount > Number(offer.original_price) ||
          counterAmount !== Number(counterAmount.toFixed(2))
        ) {
          return jsonResponse({ error: "Check the counter price." }, 400);
        }
        const revision = action === "reserve_counter" ? body.expected : body.revision;
        if (!revision || revision !== offer.updated_at) {
          return jsonResponse({ error: "Offer changed. Refresh and try again." }, 409);
        }
        // Compare the revision inside the write too. This permits only one
        // administrator to claim this offer and attach exactly one invoice.
        const update = (patch: Record<string, unknown>) =>
          supabase
            .from("offers")
            .update(patch)
            .eq("id", offerId)
            .eq("status", offer.status)
            .eq("updated_at", revision)
            .is("shopify_draft_order_id", null)
            .is("shopify_invoice_url", null)
            .select("id,updated_at")
            .maybeSingle();
        if (action === "reserve_counter") {
          if (offer.status === "countered" && Date.now() - Date.parse(revision) < 90000) {
            return jsonResponse({ error: "A counter is already in progress." }, 409);
          }
          const { data, error } = await update({
            status: "countered",
            counter_amount: counterAmount,
            updated_at: new Date().toISOString(),
          });
          if (error || !data?.updated_at) return jsonResponse({ error: "Offer could not be reserved." }, 409);
          return jsonResponse({ success: true, revision: data.updated_at });
        }
        const { draftId, invoiceUrl } = body;
        if (
          offer.status !== "countered" ||
          Number(offer.counter_amount) !== counterAmount ||
          Date.now() - Date.parse(revision) > 90000 ||
          typeof draftId !== "string" ||
          !/^gid:\/\/shopify\/DraftOrder\/\d+$/.test(draftId) ||
          typeof invoiceUrl !== "string" ||
          !/^https:\/\/(?:checkout\.furniture100\.co\.uk|(?:www\.)?furniture100\.co\.uk|swifliving-showroom-build-xw1vp\.myshopify\.com|(?:invoice\.)?shopify\.com)\//i.test(
            invoiceUrl,
          )
        ) {
          return jsonResponse({ error: "Cannot attach this draft." }, 400);
        }
        const { data, error } = await update({
          shopify_draft_order_id: draftId,
          shopify_invoice_url: invoiceUrl,
          updated_at: new Date().toISOString(),
        });
        if (error || !data?.id) return jsonResponse({ error: "Could not save the invoice." }, 409);
        return jsonResponse({ success: true, recorded: true });
      }

      if (action === "accept") {
        const agreedPrice = Number(offer.offer_amount);
        const discount = Number(offer.original_price) - agreedPrice;

        // Normalise variant_id: Shopify REST draft_orders expects a numeric variant_id.
        // Stored format is the Storefront GraphQL GID, e.g. "gid://shopify/ProductVariant/59769610699086".
        const rawVariantId: string | null = offer.variant_id ?? null;
        const numericVariantIdStr = rawVariantId
          ? rawVariantId.replace(/^gid:\/\/shopify\/ProductVariant\//, "").trim()
          : "";
        const numericVariantId = /^\d+$/.test(numericVariantIdStr) ? Number(numericVariantIdStr) : NaN;

        if (!Number.isFinite(numericVariantId)) {
          console.error("[OFFER] Invalid or missing variant_id on offer", {
            offerId,
            rawVariantId,
            numericVariantIdStr,
          });
          return jsonResponse(
            {
              error: "This offer has no valid Shopify variant ID, so a draft order can't be created.",
              details: `variant_id=${rawVariantId ?? "null"}`,
            },
            400,
          );
        }

        console.log("[OFFER] Creating draft order", {
          offerId,
          variantId: numericVariantId,
          quantity: offer.quantity || 1,
          agreedPrice,
          discount,
        });

        try {
          const draftOrderResult = await shopifyAdminRequest("draft_orders.json", {
            method: "POST",
            body: {
              draft_order: {
                line_items: [
                  {
                    variant_id: numericVariantId,
                    quantity: offer.quantity || 1,
                  },
                ],
                applied_discount: {
                  description: "Accepted offer price",
                  value_type: "fixed_amount",
                  value: discount.toFixed(2),
                  amount: discount.toFixed(2),
                  title: "Negotiated Price",
                },
                email: offer.buyer_email,
                note: `Accepted offer - Original: £${offer.original_price}, Offer: £${agreedPrice}`,
              },
            },
          });

          if (!draftOrderResult.success) {
            console.error("[OFFER] Draft order request failed:", draftOrderResult.details);
            return jsonResponse(
              {
                error: draftOrderResult.error,
                details: draftOrderResult.details,
              },
              draftOrderResult.status || 502,
            );
          }

          const draftOrderPayload = (draftOrderResult as { success: true; data: unknown }).data as
            Record<string, any> | string | null;
          const draftOrder =
            typeof draftOrderPayload === "object" && draftOrderPayload ? draftOrderPayload.draft_order : null;

          if (!draftOrder) {
            console.error(
              "[OFFER] Missing draft order in Shopify response:",
              (draftOrderResult as { success: true; text: string }).text,
            );
            return jsonResponse(
              {
                error: "Shopify did not return a draft order.",
                details: stringifyDetails(draftOrderPayload),
              },
              502,
            );
          }

          const invoiceResult = await shopifyAdminRequest(`draft_orders/${draftOrder.id}/send_invoice.json`, {
            method: "POST",
            body: {
              draft_order_invoice: {
                to: offer.buyer_email,
                subject: `Your offer for ${offer.product_title} has been accepted!`,
                custom_message: `Great news! Your offer of £${agreedPrice.toFixed(2)} for ${offer.product_title} has been accepted. Please complete your purchase using the link below.`,
              },
            },
          });

          await supabase
            .from("offers")
            .update({
              status: "accepted",
              shopify_draft_order_id: draftOrder.id?.toString() || null,
              shopify_invoice_url: draftOrder.invoice_url || null,
            })
            .eq("id", offerId);

          if (!invoiceResult.success) {
            console.error("[OFFER] Invoice send failed:", invoiceResult.details);
            return jsonResponse(
              {
                error: "The draft order was created, but Shopify could not send the invoice email.",
                invoiceUrl: draftOrder.invoice_url || null,
                details: invoiceResult.details,
              },
              invoiceResult.status ?? 502,
            );
          }

          console.log(`[OFFER] Accepted offer ${offerId}, Draft Order created: ${draftOrder.id}`);
          console.log(
            `[OFFER] Invoice send result:`,
            stringifyDetails((invoiceResult as { success: true; data: unknown }).data),
          );

          return jsonResponse({
            success: true,
            draftOrderId: draftOrder.id?.toString() || null,
            invoiceUrl: draftOrder.invoice_url || null,
          });
        } catch (shopifyErr) {
          console.error("[OFFER] Shopify API error:", shopifyErr);
          return jsonResponse({
            error:
              shopifyErr instanceof Error
                ? shopifyErr.message
                : "Unexpected Shopify error while creating the draft order.",
          });
        }
      }
    }

    return jsonResponse({ error: "Invalid action" }, 400);
  } catch (err) {
    console.error("[OFFER] Error:", err);
    return jsonResponse(
      {
        error: err instanceof Error ? err.message : "Unknown error",
      },
      500,
    );
  }
});
