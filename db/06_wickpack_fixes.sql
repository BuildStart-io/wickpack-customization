-- ============================================================================
-- 06_wickpack_fixes.sql
-- Targets ONLY the isolated wickpack_customization schema for owner
-- b9de89fc-02b8-4db0-bfde-3d5e7750579c (wickpack@buildstart.io).
-- Idempotent: safe to re-run without touching public or any other schema.
-- ============================================================================

BEGIN;

-- 1. Shortened, typo-free welcome message with logo FIRST in sequence + bypass triggers
INSERT INTO wickpack_customization.settings (user_id, key, value)
VALUES (
  'b9de89fc-02b8-4db0-bfde-3d5e7750579c',
  'welcome_message',
  '{
    "text": "Hello! Welcome to Wickramarachchi Print & Packaging (Pvt) Ltd!\nWe are an ISO 9001 Certified company in Sri Lanka.\n\nThank you for reaching out to us. How can we help you today?\nPlease share the packaging product you need, along with your size and quantity, for a quick quotation.\n\nHotline: +94 33 22 57592 / +94 71 777 6010\nEmail: saleswickpack@gmail.com",
    "media_url": null,
    "media_urls": [
      "https://supabase.buildstart.io/storage/v1/object/public/biz-b9de89fc-02b8-4db0-bfde-3d5e7750579c/welcome/45e5098f-65af-4aad-97ed-05219e1699e7.jpg"
    ],
    "bypass_triggers": [
      "hello prasanga",
      "new reply from",
      "welcome to lb finance",
      "sharing my pickme flash"
    ],
    "welcome_sequence": [
      {
        "type": "media",
        "url": "https://supabase.buildstart.io/storage/v1/object/public/biz-b9de89fc-02b8-4db0-bfde-3d5e7750579c/welcome/45e5098f-65af-4aad-97ed-05219e1699e7.jpg"
      },
      {
        "type": "text"
      }
    ]
  }'::jsonb
)
ON CONFLICT (user_id, key) DO UPDATE
SET value = EXCLUDED.value,
    updated_at = now();

-- Guarantee inactivity_followup and order_followup_message are OFF
INSERT INTO wickpack_customization.settings (user_id, key, value)
VALUES
  (
    'b9de89fc-02b8-4db0-bfde-3d5e7750579c',
    'inactivity_followup',
    '{"enabled": false, "text": "", "hours": 24}'::jsonb
  ),
  (
    'b9de89fc-02b8-4db0-bfde-3d5e7750579c',
    'order_followup_message',
    '{"enabled": false, "text": ""}'::jsonb
  )
ON CONFLICT (user_id, key) DO UPDATE
SET value = EXCLUDED.value,
    updated_at = now();

-- 2. Fix product prices, names, descriptions, and variations
UPDATE wickpack_customization.products
SET price = 0,
    description = 'Custom-manufactured 3-ply, 5-ply, printed, and die-cut corrugated shipping and commercial cartons. Custom-quoted based on L × W × H dimensions, ply/strength, packed weight, printing colours, and quantity.',
    updated_at = now()
WHERE id = '878095d8-0e58-40a2-b13a-0701a71a232e'
  AND user_id = 'b9de89fc-02b8-4db0-bfde-3d5e7750579c';

UPDATE wickpack_customization.products
SET price = 0,
    description = 'Offset-printed and digitally printed custom product boxes in tailored sizes, board grades, printing colours, and finishing options. Custom-quoted based on specs and artwork.',
    updated_at = now()
WHERE id = '37e3308d-df55-4359-a65b-18dfdcbec465'
  AND user_id = 'b9de89fc-02b8-4db0-bfde-3d5e7750579c';

UPDATE wickpack_customization.products
SET price = 0,
    description = 'Customized food-grade lunch and food boxes with optional oil-resistant/water-resistant coatings and logo printing. Custom-quoted based on box size, food application, quantity, and artwork.',
    updated_at = now()
WHERE id = '1ec2fa11-a0d8-4586-80a4-8455d7201c07'
  AND user_id = 'b9de89fc-02b8-4db0-bfde-3d5e7750579c';

UPDATE wickpack_customization.products
SET price = 0,
    description = 'Custom cake boxes, cupcake boxes (with inserts/holes), and cake base boards with custom sizing and bakery logo printing. Custom-quoted based on dimensions, quantity, and artwork.',
    updated_at = now()
WHERE id = '1e1094e2-bc41-46be-b700-00206d2825a8'
  AND user_id = 'b9de89fc-02b8-4db0-bfde-3d5e7750579c';

UPDATE wickpack_customization.products
SET price = 0,
    description = 'Plain and custom-printed e-commerce courier bags in tailored width × length dimensions and thicknesses. Custom-quoted based on size, quantity, thickness, and printing colours.',
    updated_at = now()
WHERE id = '01ae8b4e-55d2-42f1-865a-f7d591fbfb06'
  AND user_id = 'b9de89fc-02b8-4db0-bfde-3d5e7750579c';

UPDATE wickpack_customization.products
SET description = 'Customized packaging bags for garments and textiles in standard D-series and W-series size/cut options or custom sizes. Indicative base rates apply to standard cuts; final quote depends on quantity and printing.',
    updated_at = now()
WHERE id = 'a8f676bd-f013-4d7f-9ca8-3aadf11a7ea6'
  AND user_id = 'b9de89fc-02b8-4db0-bfde-3d5e7750579c';

UPDATE wickpack_customization.products
SET price = 0,
    description = 'Plain and custom-printed reusable non-woven bags in various bag colours, GSM weights, and dimensions. Custom-quoted based on size, GSM, bag colour, printing colours, and quantity.',
    updated_at = now()
WHERE id = 'ed67c3e7-547b-41b6-a13e-0e2bedc9eba4'
  AND user_id = 'b9de89fc-02b8-4db0-bfde-3d5e7750579c';

UPDATE wickpack_customization.products
SET price = 0,
    description = 'Durable e-commerce and delivery mailer boxes made to custom sizes and printing specs. Custom-quoted based on dimensions, quantity, and artwork.',
    updated_at = now()
WHERE id = '6d935a2e-07b1-4628-9e07-ed8b6dcf388d'
  AND user_id = 'b9de89fc-02b8-4db0-bfde-3d5e7750579c';

UPDATE wickpack_customization.products
SET price = 0,
    description = 'Flexographic custom-printed BOPP, LDPE, and HDPE bags for food, rice, garments, and retail packaging. Custom-quoted based on width × length, gusset, micron thickness, quantity, and printing colours.',
    updated_at = now()
WHERE id = '5317feec-a9e9-4410-a77c-d9ea4edd6626'
  AND user_id = 'b9de89fc-02b8-4db0-bfde-3d5e7750579c';

UPDATE wickpack_customization.products
SET price = 0,
    description = 'Premium custom gift packaging and rigid boxes with tailored sizes, board grades, inserts, and branding finishes. Custom-quoted based on specifications and artwork.',
    updated_at = now()
WHERE id = '196938c0-9ea7-4042-8663-750c2b284fde'
  AND user_id = 'b9de89fc-02b8-4db0-bfde-3d5e7750579c';

UPDATE wickpack_customization.products
SET name = 'Paper Bags',
    price = 0,
    description = 'Custom printed and plain retail, shopping, food, and corporate paper bags in custom sizes (Width × Height × Gusset), paper grades, and handle options. Custom-quoted based on specs and artwork.',
    variations = '[]'::jsonb,
    updated_at = now()
WHERE id = '2164221d-821e-40d6-bf60-2d2e14a5a2ed'
  AND user_id = 'b9de89fc-02b8-4db0-bfde-3d5e7750579c';

UPDATE wickpack_customization.products
SET name = 'Zipper Pouches / Zip-Lock Pouches',
    description = 'Stand-up and flat zip-lock pouches in Kraft, Black, or White for spices, food, tea, coffee, and snacks with 1-side or 2-side custom printing. Indicative prices shown for standard 1-colour prints; final quote depends on quantity and artwork.',
    variations = '[
      {
        "name": "ZIPPER POUCH (Kraft / Black / White)",
        "options": [
          {"label": "10 x 15 cm 50G pouch with 1 colour print one side only", "price": 25.5},
          {"label": "12 x 20 cm 100G pouch with 1 colour print one side only", "price": 33.5},
          {"label": "16 x 24 cm 250G pouch with 1 colour print one side only", "price": 35.5},
          {"label": "18 x 26 cm 500G pouch with 1 colour print one side only", "price": 45.5},
          {"label": "20 x 30 cm 1kg pouch with 1 colour print one side only", "price": 54.5},
          {"label": "10 x 15 cm 50G pouch with 1 colour both side print", "price": 31.5},
          {"label": "12 x 20 cm 50G pouch with 1 colour both side print", "price": 39.5},
          {"label": "16 x 24 cm 250G pouch with 1 colour both side print", "price": 41.5},
          {"label": "18 x 26 cm 500G pouch with 1 colour both side print", "price": 51.5},
          {"label": "20 x 30 cm 1kg pouch with 1 colour both side print", "price": 60.5}
        ]
      }
    ]'::jsonb,
    updated_at = now()
WHERE id = '41143c67-04cf-4072-827d-46f415fb7381'
  AND user_id = 'b9de89fc-02b8-4db0-bfde-3d5e7750579c';

-- Insert missing 13th PRD product: PP & Polyester Cord
INSERT INTO wickpack_customization.products (name, description, price, product_type, delivery_price, is_active, user_id)
SELECT
  'PP & Polyester Cord',
  'PP and polyester cords for paper bag handles, garment tags, and packaging applications in custom diameters, lengths, and colours. Custom-quoted based on material, diameter, colour, and total metres/yards or kg.',
  0,
  'physical',
  0,
  true,
  'b9de89fc-02b8-4db0-bfde-3d5e7750579c'
WHERE NOT EXISTS (
  SELECT 1 FROM wickpack_customization.products
  WHERE user_id = 'b9de89fc-02b8-4db0-bfde-3d5e7750579c'
    AND name ILIKE '%PP%Polyester Cord%'
);

-- 3. Fix FAQ typo and add missing PRD & strict-escalation FAQs
UPDATE wickpack_customization.faqs
SET answer = replace(answer, 'lease provide the product,', 'Please provide the product,'),
    updated_at = now()
WHERE id = '59f9c35c-f833-47cf-a759-849dabcfe374'
  AND user_id = 'b9de89fc-02b8-4db0-bfde-3d5e7750579c';

INSERT INTO wickpack_customization.faqs (question, answer, is_active, user_id)
SELECT v.question, v.answer, true, 'b9de89fc-02b8-4db0-bfde-3d5e7750579c'::uuid
FROM (
  VALUES
    (
      'What artwork file formats do you prefer?',
      'Original vector artwork files such as AI, EPS, or print-ready PDF are preferred where available. Other files (such as JPG/PNG) can be reviewed by our artwork team — please contact +94 33 22 57592, +94 71 777 6010, or saleswickpack@gmail.com.'
    ),
    (
      'What is your minimum order quantity (MOQ)?',
      'Minimum order quantity (MOQ) depends on the product type, size, material, and printing method. Please share your required quantity or talk directly with our sales agent on +94 33 22 57592 or +94 71 777 6010 for exact MOQ details.'
    ),
    (
      'What are your production lead times and delivery options?',
      'Production lead time and delivery arrangements depend on order quantity, material availability, and artwork approval. For exact timelines and delivery details, please talk directly with our sales agent on +94 33 22 57592 or +94 71 777 6010.'
    ),
    (
      'Can you send a full price list for all products?',
      'Because most packaging is custom-manufactured to your exact size, material, quantity, and printing requirements, we provide custom quotations rather than a fixed price sheet. Indicative starting rates are available only for standard Zipper Pouches and Garment Bags. Share your specs or talk with our agent on +94 33 22 57592 / +94 71 777 6010.'
    ),
    (
      'Do you print stickers, labels, calendars, visiting cards, or other unlisted items?',
      'Our standard catalog covers corrugated boxes, custom printed boxes, lunch/food boxes, paper bags, cake packaging, courier bags, garment bags, non-woven bags, zipper pouches, mailer boxes, BOPP/LDPE/HDPE printed bags, gift/rigid boxes, and PP/polyester cords. For any other printing requirements, please talk directly with our sales agent on +94 33 22 57592 or +94 71 777 6010.'
    ),
    (
      'How do I report a complaint or quality issue?',
      'For any complaint or quality-related inquiry, please contact our sales team directly on +94 33 22 57592, +94 71 777 6010, or saleswickpack@gmail.com with your company name, PO/invoice reference, product description, affected quantity, and photos/videos.'
    ),
    (
      'How can I check my existing order or quotation status?',
      'For updates on an existing quotation or order status, please talk directly with our sales agent on +94 33 22 57592 or +94 71 777 6010, or email saleswickpack@gmail.com.'
    )
) AS v(question, answer)
WHERE NOT EXISTS (
  SELECT 1 FROM wickpack_customization.faqs f
  WHERE f.user_id = 'b9de89fc-02b8-4db0-bfde-3d5e7750579c'
    AND lower(trim(f.question)) = lower(trim(v.question))
);

-- 4. Mark known automated bots and overseas supplier numbers as taken over in wickpack_customization
INSERT INTO wickpack_customization.chat_takeovers (user_id, phone_number, is_taken_over)
VALUES
  ('b9de89fc-02b8-4db0-bfde-3d5e7750579c', '8615372598293', true),
  ('b9de89fc-02b8-4db0-bfde-3d5e7750579c', '94762200500', true),
  ('b9de89fc-02b8-4db0-bfde-3d5e7750579c', '94759328000', true),
  ('b9de89fc-02b8-4db0-bfde-3d5e7750579c', '8618566576273', true),
  ('b9de89fc-02b8-4db0-bfde-3d5e7750579c', '8618745058861', true),
  ('b9de89fc-02b8-4db0-bfde-3d5e7750579c', '8613246656241', true),
  ('b9de89fc-02b8-4db0-bfde-3d5e7750579c', '8613223018559', true),
  ('b9de89fc-02b8-4db0-bfde-3d5e7750579c', '8615869422275', true),
  ('b9de89fc-02b8-4db0-bfde-3d5e7750579c', '8613302990743', true)
ON CONFLICT (user_id, phone_number) DO UPDATE
SET is_taken_over = true,
    updated_at = now();

COMMIT;
