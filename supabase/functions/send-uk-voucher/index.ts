import { createClient } from "npm:@supabase/supabase-js@2";

// Only Furniture100 UK's verified voucher handler has the private signing key.
const decode = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const publicKey = "MCowBQYDK2VwAyEAMVWwovISuS3Brwxb3dOGD98I97pj+cuv7+ouMq8r3ZQ=";
const reply = (result: string, status = 200) =>
  Response.json({ result }, { status, headers: { "Cache-Control": "no-store" } });
// Keep friend delivery limited to the card, redemption details and service footer.
function friendEmail(code: string, expiry: string) {
  const subject = "A friend sent you a £40 Furniture100 gift card";
  const terms = "No minimum spend. One use only. Applies to products only. Cannot be combined with other discounts.";
  const footer =
    "Furniture100 is a trading name of Swift28 Ltd, Branston, Lincoln, LN4 1FR, UK. For help or to opt out, contact hello@furniture100.co.uk.";
  const text = [subject, code, "Enter at checkout on furniture100.co.uk before " + expiry, terms, footer].join("\n\n");
  const html = `<!doctype html><html lang="en-GB"><body style="margin:0;background:#f2efeb">
  <div style="margin:auto;max-width:580px;background:#fffbf5;text-align:center;color:#45151e;font:15px Arial,sans-serif;border-top:5px solid #45151e">
  <div style="padding:23px;font:bold 26px Arial;letter-spacing:-1px;color:#251618">Furniture<span style="color:#766d68">100</span></div>
  <div style="padding:0 6% 24px">
  <img src="https://furniture100.co.uk/gift-email/friend.png" width="510" style="display:block;width:100%;height:auto;border-radius:12px" alt="A gift from a friend · £40 Furniture100 gift card">
  <div style="margin:24px 0 16px;padding:18px 0;border-top:1px solid #dfd3c6;border-bottom:1px solid #dfd3c6">
  <span style="font-size:12px;letter-spacing:2px">YOUR £40 GIFT CODE</span>
  <div style="font:bold 16px Arial;overflow-wrap:anywhere;word-break:break-all;margin:12px 0">${code}</div>
  <div style="font:14px/1.6 Arial">Enter at checkout on furniture100.co.uk<br>Use before ${expiry}</div></div>
  <div style="font:13px/1.6 Arial;color:#61534e">${terms}</div></div>
  <div style="background:#f2efeb;padding:20px;font:12px/1.6 Arial;color:#61534e">${footer}</div></div></body></html>`;
  return { subject, text, html };
}
Deno.serve(async (req) => {
  if (req.method !== "POST") return reply("method", 405);
  try {
    if (!req.headers.get("content-type")?.toLowerCase().startsWith("application/json")) return reply("format", 415);
    const raw = await req.text();
    if (raw.length > 1600) return reply("size", 413);
    const sig = req.headers.get("x-voucher-signature") || "";
    if (!/^[A-Za-z0-9+/]{86}==$/.test(sig)) return reply("signature", 403);
    const key = await crypto.subtle.importKey("spki", decode(publicKey), "Ed25519", false, ["verify"]);
    if (!(await crypto.subtle.verify("Ed25519", key, decode(sig), new TextEncoder().encode(raw))))
      return reply("signature", 403);
    const { at, to, code, expires, kind } = JSON.parse(raw);
    if (!Number.isSafeInteger(at) || Math.abs(Date.now() - at) > 90000) return reply("expired", 403);
    const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    if (!Deno.env.get("LOVABLE_API_KEY")) return reply("configuration", 503);
    if (kind === "check" || kind === "friend-check") {
      const check = await db.from("email_send_log").select("id").limit(1);
      return check.error ? reply("storage", 503) : reply("ready");
    }
    if (
      (kind !== "uk-voucher" && kind !== "friend-gift") ||
      (kind === "friend-gift" && (!/^THANKYOU-GIFT-[A-F0-9]{24}$/.test(code) || to.length > 254)) ||
      typeof to !== "string" ||
      !/^\S+@[^@\s]+\.[^@\s]+$/.test(to) ||
      /[,;<>\r\n]/.test(to) ||
      typeof code !== "string" ||
      !/^THANKYOU-(?:[A-F0-9]{14}|[A-F0-9]{24}|GIFT-[A-F0-9]{24})$/.test(code) ||
      !Number.isSafeInteger(expires) ||
      expires <= Date.now() ||
      expires > Date.now() + 2592000000
    )
      return reply("invalid", 400);
    const friend = kind === "friend-gift";
    const label = friend ? "requested-friend-gift" : "requested-voucher";
    const suppressed = await db.from("suppressed_emails").select("id").eq("email", to).maybeSingle();
    if (suppressed.error) return reply("unavailable", 503);
    if (suppressed.data) return reply("suppressed", 409);
    const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(label + "|" + code));
    const digest = Array.from(new Uint8Array(hash), (b) => b.toString(16).padStart(2, "0")).join("");
    const prior = await db
      .from("email_send_log")
      .select("status")
      .like("message_id", digest + "-%")
      .in("status", ["sent", "pending"])
      .gte("created_at", new Date(Date.now() - 600000).toISOString())
      .limit(1);
    if (prior.error) return reply("unavailable", 503);
    if (prior.data?.length) return reply("recent");
    const token = Array.from(crypto.getRandomValues(new Uint8Array(32)), (b) => b.toString(16).padStart(2, "0")).join(
      "",
    );
    const up = await db
      .from("email_unsubscribe_tokens")
      .upsert({ email: to, token }, { onConflict: "email", ignoreDuplicates: true });
    if (up.error) return reply("unavailable", 503);
    const saved = await db.from("email_unsubscribe_tokens").select("token,used_at").eq("email", to).single();
    if (saved.error || !saved.data.token || saved.data.used_at) return reply("suppressed", 409);
    const gift = code.startsWith("THANKYOU-GIFT-");
    const amount = gift ? "£40" : "£20";
    const expiry = new Intl.DateTimeFormat("en-GB", {
      timeZone: "Europe/London",
      day: "numeric",
      month: "long",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      timeZoneName: "short",
    }).format(expires);
    const subject = gift ? "Your £40 Furniture100 gift code" : "Your £20 Furniture100 voucher";
    const instructions = gift
      ? "This gift replaces your original £20 voucher. Your friend can enter the code at checkout."
      : "Use this code at checkout or exchange it for a £40 gift for a friend. Exchanging cancels your £20 code and keeps the same expiry date.";
    const action = gift ? "View my gift" : "Gift £40 to a friend";
    const url = "https://furniture100.co.uk/track-order/voucher";
    const terms = "One use only. No minimum spend. Applies to products only. Cannot be combined with other discounts.";
    const footer =
      "Furniture100 is a trading name of Swift28 Ltd, Branston, Lincoln, LN4 1FR, UK. Questions or opt-out requests? Contact hello@furniture100.co.uk.";
    const text = [
      subject,
      code,
      "Use before " + expiry,
      instructions,
      action + " — " + url,
      "Verify with your checkout email and order number.",
      terms,
      "You requested this email. Your marketing preferences are unchanged.",
      footer,
    ].join("\n\n");
    const html = `<!doctype html><html lang="en-GB"><body style="margin:0;background:#f2efeb;color:#251618;font-family:Arial,sans-serif"><div style="max-width:580px;margin:auto;text-align:center;background:#fffbf5">
    <div style="padding:23px;font-size:26px;letter-spacing:-1px;font-weight:bold">Furniture<span style="color:#766d68">100</span></div>
    <img alt="" width="580" src="https://cdn.shopify.com/s/files/1/1023/1591/7646/files/january-sofa.webp?v=1798798015" style="width:100%;display:block">
    <div style="padding:28px 24px;font-size:16px;line-height:1.55"><h1 style="font:normal 38px Georgia,serif;color:#45151e;margin:0">Your ${amount} ${gift ? "gift" : "thank you"}</h1>
    <p>Here’s the code you requested.</p><div style="border:1px solid #dfd3c6;padding:18px 8px"><strong style="font-size:17px;word-break:break-all">${code}</strong><br>Use before ${expiry}</div>
    <p>${instructions}</p><a href="${url}" style="display:inline-block;padding:14px 25px;color:#fffaf2;background:#45151e;border-radius:30px;text-decoration:none">${action}</a>
    <p style="font-size:14px">Verify with your checkout email and order number.</p><p style="font-size:13px">${terms}</p></div>
    <div style="padding:22px;background:#f2efeb;font-size:12px;line-height:1.6;color:#61534e">You requested this email. Your marketing preferences are unchanged.<br>${footer}</div></div></body></html>`;
    const id = digest + "-" + (friend ? "friend" : Math.floor(at / 600000));
    // The primary key reserves this gift once, even across simultaneous requests.
    // Fail closed on uncertain queue outcomes. Buyer can always copy the same code.
    if (friend) {
      const reservation = await db.from("email_send_log").insert({
        id: digest.slice(0, 32),
        message_id: id,
        template_name: label,
        recipient_email: to,
        status: "pending",
        metadata: { request: "buyer_confirmed_friend_requested_v1" },
      });
      if (reservation.error) return reservation.error.code === "23505" ? reply("recent") : reply("unavailable", 503);
    }
    const content = friend ? friendEmail(code, expiry) : { subject, html, text };
    const { error } = await db.rpc("enqueue_email", {
      queue_name: "transactional_emails",
      payload: {
        message_id: id,
        to,
        from: "Furniture100 <noreply@notify.furniture100.co.uk>",
        sender_domain: "notify.furniture100.co.uk",
        ...content,
        purpose: "transactional",
        label,
        idempotency_key: id,
        unsubscribe_token: saved.data.token,
        queued_at: new Date().toISOString(),
      },
    });
    if (error) return reply("unavailable", 503);
    if (!friend)
      await db
        .from("email_send_log")
        .insert({ message_id: id, template_name: label, recipient_email: to, status: "pending" });
    return reply("queued");
  } catch {
    return reply("unavailable", 503);
  }
});
