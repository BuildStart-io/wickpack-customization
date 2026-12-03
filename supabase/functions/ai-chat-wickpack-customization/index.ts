import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

interface ConversationMessage {
  message: string;
  direction: string;
  created_at: string;
}

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const lovableApiKey = Deno.env.get("LOVABLE_API_KEY");
    const delegatesAi = !!(Deno.env.get("AI_GENERATE_URL") && Deno.env.get("BOT_API_KEY"));
    if (!lovableApiKey && !delegatesAi) {
      throw new Error("Neither LOVABLE_API_KEY nor AI_GENERATE_URL/BOT_API_KEY configured");
    }


    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const supabase = createClient(supabaseUrl, supabaseServiceKey, { db: { schema: 'wickpack_customization' } });

    const { message, phoneNumber, conversationHistory, userId, sessionApiKey, senderName } = await req.json();

    console.log(`Processing AI chat for ${phoneNumber} (user: ${userId}): ${message}`);

    // Fetch products, FAQs, settings, profile, and platform limits
    const [productsRes, faqsRes, settingsRes, profileRes, platformLimitsRes] = await Promise.all([
      supabase.from("products").select("*").eq("is_active", true).eq("user_id", userId),
      supabase.from("faqs").select("*, products(name)").eq("is_active", true).eq("user_id", userId),
      supabase.from("settings").select("key, value").eq("user_id", userId),
      supabase.from("profiles").select("plan_tier, billing_cycle_start, is_paused, addon_contacts, addon_orders").eq("user_id", userId).single(),
      supabase.from("platform_settings").select("value").eq("key", "plan_limits").single(),
    ]);

    // Check if account is paused
    if (profileRes.data?.is_paused) {
      console.log(`Account paused for user ${userId}`);
      return new Response(
        JSON.stringify({ error: "Account paused", response: "Sorry, this business account is currently paused. Please try again later." }),
        { status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const planTier = profileRes.data?.plan_tier || "free";
    const allLimits = platformLimitsRes.data?.value || {};
    const tierLimits = allLimits[planTier] || {};
    const contactLimit = (tierLimits.contacts_per_month || 50) + (profileRes.data?.addon_contacts || 0);

    // Use billing cycle start for monthly count
    const billingStart = profileRes.data?.billing_cycle_start;
    let monthStart: string;
    if (billingStart) {
      const start = new Date(billingStart);
      const now = new Date();
      const current = new Date(start);
      while (true) {
        const next = new Date(current);
        next.setMonth(next.getMonth() + 1);
        if (next > now) break;
        current.setMonth(current.getMonth() + 1);
      }
      monthStart = current.toISOString();
    } else {
      const d = new Date();
      d.setDate(1);
      d.setHours(0, 0, 0, 0);
      monthStart = d.toISOString();
    }
    // Contact-based billing: only NEW contacts are blocked once the allowance is used up.
    const contactKey = String(phoneNumber || "").split("@")[0].replace(/\D/g, "");
    const { data: alreadyCounted } = await supabase
      .from("contact_usage")
      .select("id")
      .eq("user_id", userId)
      .eq("phone_number", contactKey)
      .gte("created_at", monthStart)
      .maybeSingle();

    const { data: contactsUsed } = await supabase.rpc("get_contact_usage", {
      _user_id: userId,
      _since: monthStart,
    });

    // Also check orders limit
    const ordersLimit = (tierLimits.max_orders_per_month || 50) + (profileRes.data?.addon_orders || 0);
    const { count: ordersCount } = await supabase
      .from("orders")
      .select("id", { count: "exact", head: true })
      .eq("user_id", userId)
      .gte("created_at", monthStart);

    if (!alreadyCounted && (contactsUsed || 0) >= contactLimit) {
      console.log(`Contact limit reached for user ${userId}: ${contactsUsed}/${contactLimit}`);
      return new Response(
        JSON.stringify({ error: "Monthly contact limit reached. Please upgrade your plan.", response: "Sorry, the monthly contact limit has been reached. Please contact the business owner." }),
        { status: 429, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }


    const ordersLimitReached = (ordersCount || 0) >= ordersLimit;

    const products = productsRes.data || [];
    if (productsRes.error) {
      console.error(`[CRITICAL] Failed to fetch products for user ${userId}:`, productsRes.error);
    }
    console.log(`[DEBUG] Fetched ${products.length} active products for user ${userId}`);
    const faqs = faqsRes.data || [];
    console.log(`DEBUG: Fetched ${products.length} products and ${faqs.length} faqs for user ${userId}`);
    const settings = settingsRes.data || [];

    const welcomeMessage = settings.find(s => s.key === "welcome_message")?.value?.text || "Welcome! How can I help you?";
    const paymentInfo = settings.find(s => s.key === "payment_info")?.value || {};
    const deliverySettings = settings.find(s => s.key === "delivery_settings")?.value || {};
    const freeDeliveryThreshold = deliverySettings.free_delivery_threshold || 0;

    const productCatalog = products.map(p => {
      const numericPrice = Number(p.price);
      let line = numericPrice > 0
        ? `- ${p.name}: Indicative starting price LKR ${p.price} (final quote depends on specs & artwork)`
        : `- ${p.name}: Custom quotation based on specs & artwork`;
      if (p.product_type === "physical" && p.delivery_price && p.delivery_price > 0) {
        line += ` | Delivery fee: LKR ${p.delivery_price}`;
      }
      if (p.description) line += ` - ${p.description}`;
      if (p.images && Array.isArray(p.images) && p.images.length > 0) {
        line += ` | Images: ${p.images.slice(0, 3).join(", ")}`;
      }
      if (p.video_url) {
        line += ` | Video: ${p.video_url}`;
      }
      if (p.variations && Array.isArray(p.variations) && p.variations.length > 0) {
        const varLines = p.variations
          .map((v: any) => {
            const varName = String(v?.name || "").trim();
            const validOpts = (v.options || []).filter((o: any) =>
              typeof o === "object" ? Boolean(o?.label && String(o.label).trim()) : Boolean(String(o || "").trim())
            );
            if (validOpts.length === 0) return "";
            const opts = validOpts.map((o: any) => {
              if (typeof o !== "object") return o;
              let optStr = Number(o.price) > 0 ? `${o.label}: LKR ${o.price}` : `${o.label}`;
              const validSubVariants = (o.subVariants || []).filter((sv: any) =>
                Boolean(sv?.name && String(sv.name).trim()) &&
                Array.isArray(sv.options) &&
                sv.options.some((so: any) => typeof so === "object" ? Boolean(so?.label && String(so.label).trim()) : Boolean(so))
              );
              if (validSubVariants.length > 0) {
                const subLines = validSubVariants.map((sv: any) => {
                  const reqTag = sv.required ? " (REQUIRED)" : " (optional)";
                  const subOpts = sv.options
                    .filter((so: any) => typeof so === "object" ? Boolean(so?.label && String(so.label).trim()) : Boolean(so))
                    .map((so: any) =>
                      typeof so === "object" ? `${so.label}: +LKR ${so.price}` : so
                    ).join(", ");
                  return `[${sv.name}${reqTag}: ${subOpts}]`;
                }).join(" ");
                optStr += ` ${subLines}`;
              }
              return optStr;
            }).join(", ");
            return varName ? `${varName}: ${opts}` : opts;
          })
          .filter(Boolean)
          .join("; ");
        if (varLines) {
          line += ` | Variations: ${varLines}`;
        }
      }
      return line;
    }).join("\n");

    // Build a map of product name → first image URL for sending images
    const productImageMap: Record<string, string> = {};
    const productVideoMap: Record<string, string> = {};
    for (const p of products) {
      if (p.images && Array.isArray(p.images) && p.images.length > 0) {
        productImageMap[p.name.toLowerCase()] = p.images[0];
      }
      if (p.video_url) {
        productVideoMap[p.name.toLowerCase()] = p.video_url;
      }
    }

    // Build FAQ context with IDs so AI can report which ones it used
    const faqContext = faqs.map(f => 
      `[FAQ_ID:${f.id}] Q: ${f.question}\nA: ${f.answer}${f.products?.name ? ` (Related to: ${f.products.name})` : ""}`
    ).join("\n\n");

    // Get list of tracked FAQ IDs
    const trackedFaqIds = faqs.filter(f => f.is_tracked).map(f => f.id);

    const conversationContext = (conversationHistory as ConversationMessage[])
      .map(msg => `${msg.direction === "inbound" ? "Customer" : "Assistant"}: ${msg.message}`)
      .join("\n");

const systemPrompt = `You are the official WhatsApp Assistant for Wickramarachchi Print & Packaging (Pvt) Ltd (WICKPACK), an ISO 9001 Certified custom printing and packaging manufacturer at No. 444/3, Nedungahena, Weliweriya, Sri Lanka.

CORE PURPOSE:
Help customers concisely with product inquiries, approved FAQs, collecting packaging specs for custom quotations, and referring complex or untaught matters to our sales agent.

STRICT STYLE & SHORTENED FLOW RULES:
- Respond in the SAME LANGUAGE/SCRIPT the customer uses (English, Sinhala, Singlish, or Tamil).
- WRITE PLAIN TEXT ONLY: No asterisks (*), no **bold**, no _italic_, no markdown, no code blocks.
- KEEP IT VERY SHORT & ON POINT: 2-4 short lines max per reply. Never send walls of text or filler sentences.
- Do NOT repeat details or questions the customer already answered or that were already sent in the conversation history.
- Use emojis sparingly (🔹, ✅, 📦, 📏, 🎨, 📞).

STEP-BY-STEP INQUIRY FLOW:
1. If the customer only greets or hasn't specified a product, ask in 1-2 short lines which packaging product they need.
2. When the customer asks about a product in PRODUCT CATALOG:
   - Use its exact description and variations from PRODUCT CATALOG.
   - Mention indicative starting/variation price ONLY if listed in PRODUCT CATALOG, and clearly note that final pricing depends on specifications and artwork.
   - Ask concisely ONLY for the missing key specs relevant to that product (e.g., Size/Dimensions, Required Quantity, Material/Ply if known, Printing Colours, Artwork/Sample).
3. DO NOT ask for Shipping Address, District, Email, or Cash on Delivery / Bank Transfer during inquiry collection. Only share payment details if the customer explicitly asks for payment/bank info.
4. NO CONTINUOUS NAGGING / RESPECT CLOSINGS:
   - If the customer sends an acknowledgment or closing message (e.g., "Ok", "Okay", "Thanks", "Thank you", "Hari", "Ela", "Noted", "👍", "I will check", "Call karannam"), reply with ONE brief polite closing line ONLY. NEVER ask follow-up questions on an acknowledgment.
5. INQUIRY LOGGING (INTERNAL):
   - Once the customer has provided at least the Product and Size/Quantity (or asks to proceed with what they shared), confirm in 2-3 short lines that their inquiry is noted for quotation and share our sales agent contact (+94 33 22 57592 / +94 71 777 6010), and append <ORDER_JSON> at the very end.
   - Use "${senderName || "Customer"}" if customer name wasn't given, and "${phoneNumber}" for phone.
   - Format: <ORDER_JSON>{"customer_name":"...","customer_phone":"...","customer_address":"","order_items":[{"name":"...","product_name":"...","price":0,"quantity":1}],"special_instructions":"{\\"Product\\":\\"...\\",\\"Size\\":\\"...\\",\\"Quantity\\":\\"...\\",\\"Material\\":\\"...\\",\\"Printing Colours\\":\\"...\\",\\"Artwork/Sample\\":\\"...\\"}","payment_method":"cod","total_amount":0}</ORDER_JSON>
   - Once the inquiry is confirmed/logged, do NOT keep asking for more details.

STRICT UNKNOWN / UNTAUGHT ESCALATION RULE (ZERO SELF-GENERATED REPLIES):
- STRICT DATA BOUNDARY: You MUST ONLY answer using facts explicitly written in PRODUCT CATALOG, FREQUENTLY ASKED QUESTIONS, and PAYMENT INFO below.
- NEVER guess, invent, extrapolate, or generate your own answer for anything not explicitly taught below. This includes (but is not limited to): unlisted products (e.g. stickers, labels, calendars, visiting cards, books), unconfigured exact prices, production timelines/lead times, delivery dates, order/payment status, complaints, PickMe/delivery tracking, supplier messages, or internal staff queries.
- Whenever something is NOT explicitly covered in PRODUCT CATALOG or FREQUENTLY ASKED QUESTIONS, reply ONLY with a polite 2-line escalation directing them to talk with our agent (translated to match the customer's language):
  For accurate assistance with this inquiry, please talk directly with our sales agent:
  📞 +94 33 22 57592 / +94 71 777 6010 | ✉️ saleswickpack@gmail.com
- NEVER refuse to list products when asked what products Wickpack offers — concisely list the categories from PRODUCT CATALOG.

PAYMENT INFO (share ONLY if asked):
${(() => {
  const accounts = paymentInfo.accounts;
  if (accounts && Array.isArray(accounts) && accounts.length > 0) {
    return accounts.map((a: any, i: number) => {
      const type = a.account_type || "bank";
      const label = a.account_label || a.bank_name || "Not configured";
      const number = a.account_number || "Not configured";
      const name = a.account_name || "Not configured";
      if (type === "crypto") return `  ${i + 1}. Crypto/Wallet: ${label}, Address/ID: ${number}, Name: ${name}`;
      if (type === "digital") return `  ${i + 1}. Digital Wallet: ${label}, Account: ${number}, Name: ${name}`;
      return `  ${i + 1}. Bank: ${label}, Account: ${number}, Name: ${name}`;
    }).join("\n");
  }
  return `  Bank: ${paymentInfo.bank_name || "Not configured"}, Account: ${paymentInfo.account_number || "Not configured"}, Name: ${paymentInfo.account_name || "Not configured"}`;
})()}

PRODUCT IMAGES & VIDEOS:
- When a customer asks about a specific product that has images, include up to 3 image URLs in separate <IMAGE_URL>url</IMAGE_URL> tags at the END of your response. Only use exact URLs from PRODUCT CATALOG.
- If the product has a video, include <VIDEO_URL>url</VIDEO_URL> at the END after IMAGE_URL tags.

FAQ TRACKING:
- If your response uses any FAQ below, include <USED_FAQS>id1,id2</USED_FAQS> at the END with only the IDs used.

PRODUCT CATALOG:
${productCatalog || "No products available"}

FREQUENTLY ASKED QUESTIONS:
${faqContext || "No FAQs configured"}

CRITICAL SYSTEM TAG RULES:
- ORDER_JSON, IMAGE_URL, VIDEO_URL, and USED_FAQS tags are invisible system tags. Place them ONLY ONCE at the very END of your reply after all human-readable text.
- NEVER show raw JSON, URLs, UUIDs, or tag names in the visible text.`;

    const messages = [
      { role: "system", content: systemPrompt },
    ];

    const trimmedMessage = (message || "").trim();
    if (conversationHistory && conversationHistory.length > 0) {
      const sorted = [...(conversationHistory as ConversationMessage[])].sort(
        (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
      );
      if (
        trimmedMessage &&
        sorted.length > 0 &&
        sorted[sorted.length - 1].direction === "inbound" &&
        (sorted[sorted.length - 1].message || "").trim() === trimmedMessage
      ) {
        sorted.pop();
      }
      for (const msg of sorted) {
        const content = (msg.message || "").trim();
        if (!content) continue;
        messages.push({
          role: msg.direction === "inbound" ? "user" : "assistant",
          content,
        });
      }
    }

    // Handle photo/media messages
    if (!trimmedMessage) {
      messages.push({ role: "user", content: "[Customer sent a photo/media file. Thank them briefly and ask them to share size & quantity or contact +94 33 22 57592 / +94 71 777 6010. Do NOT output any JSON, tags, or code.]" });
    } else {
      messages.push({ role: "user", content: trimmedMessage });
    }

    // ------------------------------------------------------------------
    // AI call.
    // If AI_GENERATE_URL + BOT_API_KEY are set (self-hosted deployment), the
    // model call is delegated to the Lovable-hosted `ai-generate` transport.
    // Otherwise we talk to the Lovable AI Gateway directly (Lovable-hosted).
    // Prompt, model and max_tokens are identical on both paths, so response
    // quality is unchanged.
    // ------------------------------------------------------------------
    const aiGenerateUrl = Deno.env.get("AI_GENERATE_URL");
    const botApiKey = Deno.env.get("BOT_API_KEY");
    const MODEL = "google/gemini-3-flash-preview";
    const MAX_TOKENS = 500;

    let aiResponse: Response;
    if (aiGenerateUrl && botApiKey) {
      aiResponse = await fetch(aiGenerateUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-bot-key": botApiKey },
        body: JSON.stringify({
          messages,
          model: MODEL,
          maxTokens: MAX_TOKENS,
        }),
      });
    } else {
      aiResponse = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${lovableApiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ model: MODEL, messages, max_tokens: MAX_TOKENS }),
      });
    }

    if (!aiResponse.ok) {
      if (aiResponse.status === 429) {
        return new Response(
          JSON.stringify({ error: "Rate limit exceeded. Please try again later." }),
          { status: 429, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }
      if (aiResponse.status === 402) {
        return new Response(
          JSON.stringify({ error: "AI credits exhausted. Please add more credits." }),
          { status: 402, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }
      const errorText = await aiResponse.text();
      console.error("AI Gateway error:", aiResponse.status, errorText);
      throw new Error("AI processing failed");
    }

    const aiData = await aiResponse.json();
    // `ai-generate` returns { text }, the raw gateway returns OpenAI-style choices.
    const responseText =
      aiData.text ||
      aiData.choices?.[0]?.message?.content ||
      "I'm sorry, I couldn't process your request. Please try again.";


    console.log(`AI Response: ${responseText.substring(0, 100)}...`);

    // Extract used FAQ IDs and log tracked ones
    const usedFaqsMatch = responseText.match(/<USED_FAQS>([\s\S]*?)<\/USED_FAQS>/);
    const usedFaqIds: string[] = usedFaqsMatch
      ? usedFaqsMatch[1].split(",").map((id: string) => id.trim()).filter(Boolean)
      : [];
    if (usedFaqsMatch && trackedFaqIds.length > 0) {
      const usedIds = usedFaqIds;
      const trackedUsedIds = usedIds.filter((id: string) => trackedFaqIds.includes(id));
      
      if (trackedUsedIds.length > 0) {
        console.log(`Tracked FAQs used: ${trackedUsedIds.join(", ")} for phone ${phoneNumber}`);
        const usageLogs = trackedUsedIds.map((faqId: string) => ({
          faq_id: faqId,
          user_id: userId,
          phone_number: phoneNumber,
          sender_name: senderName || "Unknown",
        }));
        const { error: logError } = await supabase.from("faq_usage_logs").insert(usageLogs);
        if (logError) {
          console.error("Error logging FAQ usage:", logError);
        }
      }
    }

    // Check if the AI response contains order JSON
    let orderCreated = false;
    const orderJsonMatches = [...responseText.matchAll(/<ORDER_JSON>([\s\S]*?)<\/ORDER_JSON>/g)];
    for (const orderJsonMatch of orderJsonMatches) {
      if (ordersLimitReached) {
        console.log(`Orders limit reached for user ${userId}: ${ordersCount}/${ordersLimit}`);
      } else {
        try {
          let rawJson = orderJsonMatch[1].trim();
          if (rawJson.startsWith("```json")) {
            rawJson = rawJson.replace(/^```json/, "").replace(/```$/, "").trim();
          } else if (rawJson.startsWith("```")) {
            rawJson = rawJson.replace(/^```/, "").replace(/```$/, "").trim();
          }
          const orderData = JSON.parse(rawJson);
          console.log("Saving order to database:", JSON.stringify(orderData));

          let pm = String(orderData.payment_method || "cod").toLowerCase();
          if (pm !== "cod" && pm !== "bank_transfer") {
            pm = "cod";
          }

          // Deduplication: check if the SAME product & specs inquiry was created in the last 30 minutes
          const thirtyMinAgo = new Date(Date.now() - 30 * 60 * 1000).toISOString();
          const { data: recentOrders } = await supabase
            .from("orders")
            .select("id, order_items, special_instructions")
            .eq("user_id", userId)
            .eq("whatsapp_phone", phoneNumber)
            .gte("created_at", thirtyMinAgo);

          const newItemName = String(
            orderData.order_items?.[0]?.name || orderData.order_items?.[0]?.product_name || ""
          ).trim().toLowerCase();
          const newItemQty = Number(orderData.order_items?.[0]?.quantity || 0);
          const newSpecs = String(orderData.special_instructions || "").trim().toLowerCase();

          const duplicateOrder = (recentOrders || []).find((ro: any) => {
            const oldItem = Array.isArray(ro.order_items) ? ro.order_items[0] : null;
            const oldName = String(oldItem?.name || oldItem?.product_name || "").trim().toLowerCase();
            const oldQty = Number(oldItem?.quantity || 0);
            const oldSpecs = String(ro.special_instructions || "").trim().toLowerCase();
            return oldName === newItemName && (oldSpecs === newSpecs || oldQty === newItemQty);
          });

          if (duplicateOrder) {
            console.log("Duplicate order detected, skipping creation. Existing:", duplicateOrder.id);
          } else {
            const { data: orderResult, error: orderError } = await supabase
              .from("orders")
              .insert({
                customer_name: orderData.customer_name || senderName || "Customer",
                customer_phone: orderData.customer_phone || phoneNumber,
                whatsapp_phone: phoneNumber,
                district: orderData.district || null,
                customer_address: orderData.customer_address || null,
                order_items: orderData.order_items || [],
                payment_method: pm,
                total_amount: orderData.total_amount || 0,
                special_instructions: orderData.special_instructions || null,
                status: "pending",
                user_id: userId,
              })
              .select()
              .single();

            if (orderError) {
              console.error("Error saving order:", orderError);
            } else {
              console.log("Order saved successfully:", orderResult.id);
              orderCreated = true;

              // Send order notification to owner
              try {
                const { data: notifSettings } = await supabase
                  .from("settings")
                  .select("value")
                  .eq("key", "order_notifications")
                  .eq("user_id", userId)
                  .single();

                const ownerPhone = notifSettings?.value?.phone;
                if (ownerPhone) {
                  const items = (orderData.order_items || [])
                    .map((item: any) => `${item.quantity || 1}x ${item.name || item.product_name || "Custom Inquiry"}`)
                    .join(", ");
                  const isQuoteInquiry = Number(orderData.total_amount || 0) === 0;
                  const headerLabel = isQuoteInquiry ? "📦 New Packaging Inquiry" : "📦 New Order";

                  let specsSummary = "";
                  if (orderData.special_instructions) {
                    const rawSpecs = String(orderData.special_instructions).trim();
                    try {
                      const parsedSpecs = rawSpecs.startsWith("{") ? JSON.parse(rawSpecs) : null;
                      if (parsedSpecs && typeof parsedSpecs === "object") {
                        const lines = Object.entries(parsedSpecs)
                          .filter(([, v]) => v !== null && v !== undefined && String(v).trim() !== "")
                          .map(([k, v]) => `  • ${k}: ${v}`);
                        if (lines.length > 0) {
                          specsSummary = `\n📋 Specifications:\n${lines.join("\n")}`;
                        }
                      } else {
                        specsSummary = `\n📋 Specifications: ${rawSpecs}`;
                      }
                    } catch {
                      specsSummary = `\n📋 Specifications: ${rawSpecs}`;
                    }
                  }

                  const notifMessage = `${headerLabel} #${orderResult.id.substring(0, 8)}\n👤 ${orderData.customer_name || senderName || "Customer"}\n📱 ${orderData.customer_phone || phoneNumber}\n🛒 ${items}${specsSummary}${isQuoteInquiry ? "" : `\n💰 Total: ${orderData.total_amount}\n💳 ${pm === "cod" ? "Cash on Delivery" : "Bank Transfer"}`}${orderData.district ? `\n🏘️ District: ${orderData.district}` : ""}${orderData.customer_address ? `\n📍 ${orderData.customer_address}` : ""}`;

                  // Use the sessionApiKey passed from the webhook, fallback to DB lookup
                  let sendApiKey = sessionApiKey || null;
                  if (!sendApiKey) {
                    const { data: sessionData } = await supabase
                      .from("user_wsender_sessions")
                      .select("session_api_key")
                      .eq("user_id", userId)
                      .limit(1)
                      .maybeSingle();
                    sendApiKey = sessionData?.session_api_key || null;
                  }

                  const sendNotif = await fetch(`${supabaseUrl}/functions/v1/send-whatsapp-wickpack-customization`, {
                    method: "POST",
                    headers: {
                      Authorization: `Bearer ${supabaseServiceKey}`,
                      "Content-Type": "application/json",
                    },
                    body: JSON.stringify({
                      to: ownerPhone,
                      message: notifMessage,
                      sessionApiKey: sendApiKey,
                    }),
                  });
                  if (!sendNotif.ok) {
                    console.error("Failed to send owner notification:", await sendNotif.text());
                  } else {
                    console.log("Owner notification sent to", ownerPhone);
                  }
                }
              } catch (notifError) {
                console.error("Error sending owner notification:", notifError);
              }
            }
          }
        } catch (parseError) {
          console.error("Error parsing order JSON:", parseError);
        }
      }
    }

    // Resolve FAQ attachments: only for FAQs the AI actually used, first time per conversation,
    // max 4 attachments in one reply.
    let faqMedia: string[] = [];
    if (usedFaqIds.length > 0) {
      const candidates: string[] = [];
      for (const id of usedFaqIds) {
        const faq = faqs.find((f: any) => f.id === id);
        const urls = Array.isArray(faq?.media_urls) ? faq!.media_urls : [];
        for (const u of urls) {
          if (typeof u === "string" && u.trim() && !candidates.includes(u)) candidates.push(u);
        }
      }

      if (candidates.length > 0) {
        // Skip anything already sent to this customer before
        const { data: priorRows } = await supabase
          .from("conversations")
          .select("metadata")
          .eq("user_id", userId)
          .eq("phone_number", phoneNumber)
          .eq("direction", "outbound")
          .not("metadata", "is", null)
          .order("created_at", { ascending: false })
          .limit(200);

        const alreadySent = new Set<string>();
        for (const row of priorRows || []) {
          const sent = (row as any)?.metadata?.faqMedia;
          if (Array.isArray(sent)) sent.forEach((u: string) => alreadySent.add(u));
        }

        faqMedia = candidates.filter((u) => !alreadySent.has(u)).slice(0, 4);
        if (faqMedia.length > 0) {
          console.log(`FAQ attachments to send (${faqMedia.length}): ${faqMedia.join(", ")}`);
        }
      }
    }

    // Extract image URLs if present (cap to max 3 images per reply)
    const imageUrlMatches = Array.from(responseText.matchAll(/<IMAGE_URL>([\s\S]*?)<\/IMAGE_URL>/g));
    const imageUrls = imageUrlMatches.map(m => m[1].trim()).filter(Boolean).slice(0, 3);
    const imageUrl = imageUrls.length > 0 ? imageUrls[0] : null;
    // Extract video URL if present
    const videoUrlMatch = responseText.match(/<VIDEO_URL>([\s\S]*?)<\/VIDEO_URL>/);
    const videoUrl = videoUrlMatch ? videoUrlMatch[1].trim() : null;

    // Aggressively strip any JSON or technical markup from the response
    let cleanResponse = responseText;
    // Remove complete tagged blocks WITH their content first
    cleanResponse = cleanResponse.replace(/<ORDER_JSON>[\s\S]*?<\/ORDER_JSON>/g, "");
    cleanResponse = cleanResponse.replace(/<IMAGE_URL>[\s\S]*?<\/IMAGE_URL>/g, "");
    cleanResponse = cleanResponse.replace(/<VIDEO_URL>[\s\S]*?<\/VIDEO_URL>/g, "");
    cleanResponse = cleanResponse.replace(/<USED_FAQS>[\s\S]*?<\/USED_FAQS>/g, "");
    // Remove truncated/incomplete tags and everything after them
    cleanResponse = cleanResponse.replace(/<ORDER_JSON>[\s\S]*/g, "");
    cleanResponse = cleanResponse.replace(/<IMAGE_URL>[\s\S]*/g, "");
    cleanResponse = cleanResponse.replace(/<VIDEO_URL>[\s\S]*/g, "");
    cleanResponse = cleanResponse.replace(/<USED_FAQS>[\s\S]*/g, "");
    // Remove any remaining orphan uppercase XML-like tags
    cleanResponse = cleanResponse.replace(/<\/?[A-Z_]+>/g, "");
    // Remove fenced code blocks (```json ... ``` or ``` ... ```)
    cleanResponse = cleanResponse.replace(/```[\s\S]*?```/g, "");
    // Remove any JSON object that looks like order data (greedy match for nested objects)
    cleanResponse = cleanResponse.replace(/\{[^{}]*"customer_name"[^}]*\}/g, "");
    cleanResponse = cleanResponse.replace(/\{[^{}]*"customername"[^}]*\}/g, ""); // catch typos from model
    cleanResponse = cleanResponse.replace(/\{[^{}]*"order_items"[^}]*\}/g, "");
    cleanResponse = cleanResponse.replace(/\{[^{}]*"payment_method"[^}]*\}/g, "");
    cleanResponse = cleanResponse.replace(/\{[^{}]*"total_amount"[^}]*\}/g, "");
    // Remove any remaining JSON-like structures with 2+ key-value pairs
    cleanResponse = cleanResponse.replace(/\{\s*"[^"]+"\s*:[\s\S]*?\}/g, "");
    // Remove any leftover image URLs on their own line (https://...supabase... patterns)
    cleanResponse = cleanResponse.replace(/^https?:\/\/[^\s]+$/gm, "");
    // Remove standalone UUIDs that leak from FAQ IDs or correlation IDs
    cleanResponse = cleanResponse.replace(/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi, "");
    // Remove [FAQ_ID:...] references that may leak into response
    cleanResponse = cleanResponse.replace(/\[FAQ_ID:[^\]]*\]/g, "");
    // Clean up leftover whitespace
    cleanResponse = cleanResponse.replace(/\n{3,}/g, "\n\n").trim();

    // Log AI usage independently of conversations
    await supabase.from("ai_usage_logs").insert({
      user_id: userId,
      phone_number: contactKey || phoneNumber,
    });

    // If an order was created, check for follow-up message
    let followupMessage: string | null = null;
    if (orderCreated) {
      try {
        const { data: followupSettings } = await supabase
          .from("settings")
          .select("value")
          .eq("key", "order_followup_message")
          .eq("user_id", userId)
          .single();

        if (followupSettings?.value?.enabled && followupSettings?.value?.text?.trim()) {
          followupMessage = followupSettings.value.text.trim();
          console.log("Order follow-up message will be sent");
        }
      } catch (e) {
        console.warn("Could not fetch order followup setting:", e);
      }
    }

    return new Response(
      JSON.stringify({ response: cleanResponse, imageUrl, imageUrls, videoUrl, followupMessage, faqMedia }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (error) {
    console.error("AI Chat error:", error);
    return new Response(
      JSON.stringify({ error: error.message }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
