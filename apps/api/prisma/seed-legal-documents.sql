-- TTPS Legal & Compliance Documents (PostgreSQL)
-- Creates additive table `legal_documents` if absent and seeds/upserts
-- all published bilingual (en, ta) legal & policy pages for Play Store,
-- Razorpay, and general platform compliance.
--
-- Grounded strictly in verified TTPS platform rules & live DB config:
--   - Support email: support@thathathotam.com
--   - Domain:        https://thathathotam.com
--   - Refund window: full refund >= 24h before visit; 50% refund 6h-24h before visit
--                    (matches live platform_commercial_configs row 'default').
--
-- Note: Update the `contact` document row to add your registered legal entity
-- name, GSTIN (if applicable), and physical grievance officer address once finalized.
--
-- Safe & idempotent:
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f apps/api/prisma/seed-legal-documents.sql

BEGIN;

CREATE TABLE IF NOT EXISTS legal_documents (
  id             UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
  slug           TEXT         NOT NULL,
  locale         TEXT         NOT NULL DEFAULT 'en',
  title          TEXT         NOT NULL,
  subtitle       TEXT,
  summary        TEXT,
  sections       JSONB        NOT NULL,
  effective_date TEXT,
  version        TEXT         NOT NULL DEFAULT '1.0',
  is_published   BOOLEAN      NOT NULL DEFAULT TRUE,
  sort_order     INTEGER      NOT NULL DEFAULT 0,
  created_at     TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  updated_at     TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  CONSTRAINT legal_documents_slug_locale_key UNIQUE (slug, locale)
);

CREATE INDEX IF NOT EXISTS legal_documents_published_sort_idx
  ON legal_documents (is_published, sort_order);

-- ---------------------------------------------------------------------------
-- 1. PRIVACY POLICY (en / ta)
-- ---------------------------------------------------------------------------
INSERT INTO legal_documents (slug, locale, title, subtitle, summary, effective_date, version, is_published, sort_order, sections, updated_at)
VALUES (
  'privacy',
  'en',
  'Privacy Policy',
  'How TTPS collects, protects, uses, and deletes personal data across web and Android.',
  'Clear explanation of personal data collection, optional location usage, Razorpay payments, farmer listing privacy, security safeguards, and account deletion.',
  'January 2027',
  '1.1',
  TRUE,
  1,
  $json$[
    {
      "heading": "1. Who This Policy Applies To",
      "body": [
        "This Privacy Policy covers the TTPS — Thatha Thottam · Patti Samayal customer website (thathathotam.com), partner and operations portals (identity.thathathotam.com), and Android mobile application (com.thathathotam.ttps).",
        "By creating an account, browsing farms, or making a booking, you agree to the practices described in this policy."
      ]
    },
    {
      "heading": "2. Information We Collect",
      "bullets": [
        "Account details: full name, email address, optional phone number, and preferred language (English or Tamil).",
        "Booking and visit records: selected farm, experience, visit date, guest count, booking status, and digital QR visit pass status.",
        "Optional Android location: foreground approximate or precise location (ACCESS_COARSE_LOCATION / ACCESS_FINE_LOCATION) only when you ask to find farms near you. Location is never tracked in the background.",
        "Discovery and contact-intent events: basic analytics such as farm views, search filters, or Call/WhatsApp button clicks. A Call or WhatsApp click records contact intent only and does not prove a call, message, or booking occurred.",
        "Technical and security logs: IP address, device/session metadata, and audit records needed to protect accounts and prevent abuse."
      ]
    },
    {
      "heading": "3. How We Use Your Information",
      "bullets": [
        "Create and secure your account, verify email ownership, and maintain authenticated sessions.",
        "Help you discover Admin-verified farms across LIVE Tamil Nadu districts.",
        "Process bookings, issue digital QR visit passes, handle cancellations/refunds, and share only necessary visit details with your confirmed farm host.",
        "Send transactional emails such as account verification, password resets, booking confirmations, and support replies.",
        "Operate fraud prevention, platform reliability, and legally required accounting records."
      ]
    },
    {
      "heading": "4. Payments & Third-Party Service Providers",
      "body": [
        "Online payments are processed through Razorpay. TTPS never stores your full debit/credit card number, CVV, UPI PIN, or banking password.",
        "We also use trusted infrastructure providers to deliver transactional email (Brevo) and secure cloud hosting. Providers may only process data as needed to deliver the service. We do not sell your personal data and we do not show third-party advertising."
      ]
    },
    {
      "heading": "5. Farmer Listing Privacy",
      "body": [
        "TTPS never exposes private farmer email addresses or private login phone numbers in public farm listings. Public call or WhatsApp contact buttons appear only when a farm host explicitly opts in to public contact display.",
        "Independent Network Partners retain their own business name and identity on the platform."
      ]
    },
    {
      "heading": "6. Security & Encryption",
      "bullets": [
        "All data between our website, Android app, and API is encrypted in transit using HTTPS/TLS.",
        "Passwords are hashed with Argon2id; opaque session tokens are stored only as SHA-256 hashes; MFA secrets are encrypted at rest with AES-256-GCM.",
        "Android automatic OS cloud backup is disabled (allowBackup: false) to reduce exposure of local session data."
      ]
    },
    {
      "heading": "7. Data Retention & Account Deletion",
      "body": [
        "You can permanently delete your account inside the TTPS Android app (Profile -> Legal & Privacy -> Delete Account) or follow the web instructions at https://thathathotam.com/en/delete-account.",
        "Account deletion immediately anonymizes your personal identifiers (name, email, phone, password hash, Google sign-in link, MFA secret) and revokes all active sessions. Anonymized booking, payment, refund, and audit ledger records may be retained strictly where required for tax, financial accounting, or legal compliance."
      ]
    },
    {
      "heading": "8. Children's Privacy",
      "body": [
        "TTPS is intended for adults (18+) and general family trip planning by parents or guardians. We do not knowingly collect personal account data directly from children under 13."
      ]
    },
    {
      "heading": "9. Your Rights & Contact",
      "body": [
        "You may request access, correction, or deletion of your personal data, or raise a privacy concern, by emailing support@thathathotam.com.",
        "If this policy is updated materially, we will update the version and effective date displayed on this page."
      ]
    }
  ]$json$::jsonb,
  NOW()
)
ON CONFLICT (slug, locale) DO UPDATE SET
  title = EXCLUDED.title,
  subtitle = EXCLUDED.subtitle,
  summary = EXCLUDED.summary,
  sections = EXCLUDED.sections,
  effective_date = EXCLUDED.effective_date,
  version = EXCLUDED.version,
  is_published = EXCLUDED.is_published,
  sort_order = EXCLUDED.sort_order,
  updated_at = NOW();

INSERT INTO legal_documents (slug, locale, title, subtitle, summary, effective_date, version, is_published, sort_order, sections, updated_at)
VALUES (
  'privacy',
  'ta',
  'தனியுரிமைக் கொள்கை',
  'வலைத்தளம் மற்றும் ஆண்ட்ராய்டு செயலியில் TTPS உங்கள் தனிப்பட்ட தரவை எவ்வாறு சேகரிக்கிறது, பாதுகாக்கிறது மற்றும் நீக்குகிறது.',
  'தனிப்பட்ட தரவு, இருப்பிட அனுமதி, Razorpay கட்டணம், விவசாயி தனியுரிமை, பாதுகாப்பு மற்றும் கணக்கு நீக்கம் பற்றிய விவரங்கள்.',
  'ஜனவரி 2027',
  '1.1',
  TRUE,
  1,
  $json$[
    {
      "heading": "1. சேகரிக்கப்படும் தகவல்கள்",
      "bullets": [
        "கணக்கு விவரங்கள்: முழுப் பெயர், மின்னஞ்சல், விருப்பத் தொலைபேசி எண் மற்றும் மொழித் தேர்வு (தமிழ் / ஆங்கிலம்).",
        "முன்பதிவு விவரங்கள்: தேர்ந்தெடுத்த பண்ணை, அனுபவம், வருகை தேதி, விருந்தினர் எண்ணிக்கை மற்றும் QR வருகை சீட்டு நிலை.",
        "ஆண்ட்ராய்டு இருப்பிட அனுமதி: அருகிலுள்ள பண்ணைகளைக் கண்டறிய நீங்கள் கேட்கும்போது மட்டுமே முன்-தள (foreground) இருப்பிடம் பயன்படுத்தப்படும். பின்னணியில் (background) கண்காணிக்கப்படாது."
      ]
    },
    {
      "heading": "2. கட்டணங்கள் & மூன்றாம் தரப்பு சேவைகள்",
      "body": [
        "ஆன்லைன் கட்டணங்கள் Razorpay மூலம் பாதுகாப்பாகச் செயலாக்கப்படுகின்றன. TTPS உங்கள் அட்டை எண், CVV, UPI PIN அல்லது வங்கி கடவுச்சொல்லைச் சேமிப்பதில்லை.",
        "உங்கள் தனிப்பட்ட தரவு விற்கப்படாது; மூன்றாம் தரப்பு விளம்பரங்கள் காட்டப்படாது."
      ]
    },
    {
      "heading": "3. விவசாயி விவரப் பாதுகாப்பு",
      "body": [
        "பொதுப் பண்ணை பட்டியல்களில் விவசாயிகளின் தனிப்பட்ட மின்னஞ்சல் அல்லது தனிப்பட்ட உள்நுழைவு எண்கள் ஒருபோதும் வெளியிடப்படாது. விவசாயி வெளிப்படையான அனுமதி அளித்தால் மட்டுமே அழைப்பு/WhatsApp பொத்தான்கள் தோன்றும்."
      ]
    },
    {
      "heading": "4. பாதுகாப்பு & குறியாக்கம்",
      "body": [
        "அனைத்துத் தகவல்களும் HTTPS/TLS மூலம் குறியாக்கம் செய்யப்பட்டுப் பரிமாறப்படுகின்றன. கடவுச்சொற்கள் Argon2id முறையிலும், அமர்வு டோக்கன்கள் SHA-256 ஹாஷ் ஆகவும், MFA ரகசியங்கள் AES-256-GCM முறையிலும் பாதுகாக்கப்படுகின்றன."
      ]
    },
    {
      "heading": "5. கணக்கு & தரவு நீக்கம்",
      "body": [
        "TTPS ஆண்ட்ராய்டு செயலியில் (சுயவிவரம் -> சட்டம் & தனியுரிமை -> Delete Account) அல்லது https://thathathotam.com/ta/delete-account பக்கத்தின் மூலம் உங்கள் கணக்கை நிரந்தரமாக நீக்கலாம்.",
        "தனிப்பட்ட அடையாளத் தகவல்கள் உடனடியாக நீக்கப்படும்/அநாமதேயமாக்கப்படும். வரி மற்றும் கணக்கியல் சட்டப்படி அவசியமான அநாமதேயக் கட்டணப் பதிவுகள் மட்டுமே பாதுகாக்கப்படலாம்."
      ]
    },
    {
      "heading": "6. தொடர்புக்கு",
      "body": [
        "தனியுரிமை அல்லது தரவு கோரிக்கைகளுக்கு support@thathathotam.com என்ற மின்னஞ்சலைத் தொடர்பு கொள்ளவும்."
      ]
    }
  ]$json$::jsonb,
  NOW()
)
ON CONFLICT (slug, locale) DO UPDATE SET
  title = EXCLUDED.title,
  subtitle = EXCLUDED.subtitle,
  summary = EXCLUDED.summary,
  sections = EXCLUDED.sections,
  effective_date = EXCLUDED.effective_date,
  version = EXCLUDED.version,
  is_published = EXCLUDED.is_published,
  sort_order = EXCLUDED.sort_order,
  updated_at = NOW();

-- ---------------------------------------------------------------------------
-- 2. TERMS OF SERVICE (en / ta)
-- ---------------------------------------------------------------------------
INSERT INTO legal_documents (slug, locale, title, subtitle, summary, effective_date, version, is_published, sort_order, sections, updated_at)
VALUES (
  'terms',
  'en',
  'Terms of Service',
  'Platform terms governing farm discovery, direct contact events, bookings, QR visit passes, and user conduct.',
  'Key terms for visitors, customers, farmers, and independent partners using TTPS.',
  'January 2027',
  '1.1',
  TRUE,
  2,
  $json$[
    {
      "heading": "1. Acceptance of Terms",
      "body": [
        "These Terms of Service govern your access to and use of TTPS — Thatha Thottam · Patti Samayal across thathathotam.com, identity.thathathotam.com, and the TTPS Android mobile app.",
        "By accessing or using the platform, you agree to comply with these terms and all applicable laws of India."
      ]
    },
    {
      "heading": "2. Role of the Platform & Partner Identity",
      "body": [
        "TTPS connects visitors with Admin-verified rural farms, agricultural learning experiences, farm stays, and Patti Samayal dining across LIVE Tamil Nadu districts.",
        "Independent Network Partners retain their own independent business name and brand identity. A District Development & Discovery Partner (DDDP) provides field verification and support and is distinct from Franchise or Independent Network Partners."
      ]
    },
    {
      "heading": "3. Farm Verification & Capacity Notices",
      "body": [
        "Public farm listings require Admin verification before appearing as approved on TTPS. Farmer-suggested visitor capacity is distinct from Admin-approved capacity.",
        "For discovery-only listings without scheduled booking slots, displayed capacity is informational only, does not reflect live availability, and does not reserve a place. A Call or WhatsApp click represents contact intent only and is not confirmation of a call, message, visit, or booking."
      ]
    },
    {
      "heading": "4. Accounts & Security",
      "bullets": [
        "Provide accurate account information and keep your login credentials confidential.",
        "You are responsible for activity conducted under your account. Notify support@thathathotam.com promptly if you suspect unauthorized access.",
        "We may suspend or restrict accounts involved in fraud, spam, abusive conduct, or policy violations."
      ]
    },
    {
      "heading": "5. Bookings, Payments & QR Visit Passes",
      "body": [
        "When a farm offers scheduled online booking slots, bookings are confirmed only upon verified payment settlement (or approved booking status).",
        "Confirmed bookings issue a signed QR visit pass for gate check-in and check-out. Do not share or duplicate your QR pass with unauthorized persons.",
        "Cancellations and refunds are governed by our Cancellation & Refund Policy (https://thathathotam.com/en/refund-policy)."
      ]
    },
    {
      "heading": "6. Visitor Safety & Conduct",
      "body": [
        "Farms are active rural environments with uneven ground, livestock, tools, cooking hearths, and weather variations. Visitors must follow host safety instructions, supervise accompanying children, respect animals and crops, and review our Visitor Conduct & Farm Safety Guidelines."
      ]
    },
    {
      "heading": "7. Intellectual Property",
      "body": [
        "The TTPS name, logos, software, interface design, and curated editorial content belong to TTPS or its licensors. Partner trademarks and farm photography remain the property of their respective owners."
      ]
    },
    {
      "heading": "8. Disclaimers & Limitation of Liability",
      "body": [
        "To the fullest extent permitted by law, TTPS provides the platform on an 'as is' and 'as available' basis. While TTPS verifies farm onboarding details in good faith, on-site rural conditions, weather, and host-delivered activities are managed by the respective farm host.",
        "Nothing in these terms limits statutory consumer rights that cannot be excluded under Indian law."
      ]
    },
    {
      "heading": "9. Governing Law & Updates",
      "body": [
        "These terms are governed by the laws of India, with courts in Tamil Nadu having jurisdiction over disputes, subject to applicable consumer protection law.",
        "We may update these terms periodically; continued use after updates take effect constitutes acceptance. Contact support@thathathotam.com with any questions."
      ]
    }
  ]$json$::jsonb,
  NOW()
)
ON CONFLICT (slug, locale) DO UPDATE SET
  title = EXCLUDED.title,
  subtitle = EXCLUDED.subtitle,
  summary = EXCLUDED.summary,
  sections = EXCLUDED.sections,
  effective_date = EXCLUDED.effective_date,
  version = EXCLUDED.version,
  is_published = EXCLUDED.is_published,
  sort_order = EXCLUDED.sort_order,
  updated_at = NOW();

INSERT INTO legal_documents (slug, locale, title, subtitle, summary, effective_date, version, is_published, sort_order, sections, updated_at)
VALUES (
  'terms',
  'ta',
  'சேவை விதிமுறைகள்',
  'பண்ணை தேடல், நேரடி தொடர்பு, முன்பதிவுகள் மற்றும் QR வருகை சீட்டுகளுக்கான TTPS தள விதிமுறைகள்.',
  'பார்வையாளர்கள், வாடிக்கையாளர்கள், விவசாயிகள் மற்றும் கூட்டாளர்களுக்கான முக்கிய விதிமுறைகள்.',
  'ஜனவரி 2027',
  '1.1',
  TRUE,
  2,
  $json$[
    {
      "heading": "1. தளத்தின் பங்கு",
      "body": [
        "LIVE தமிழ்நாடு மாவட்டங்களில் நிர்வாகத்தால் சரிபார்க்கப்பட்ட பண்ணைகள், கிராமப்புற அனுபவங்கள் மற்றும் பாட்டி சமையல் விருந்துகளைப் பார்வையாளர்களுடன் TTPS இணைக்கிறது.",
        "சுயாதீன நெட்வொர்க் கூட்டாளர்கள் தங்கள் சொந்த வணிகப் பெயரையும் அடையாளத்தையும் தக்கவைத்துக்கொள்வார்கள்."
      ]
    },
    {
      "heading": "2. சரிபார்ப்பு & இடத்திறன் அறிவிப்பு",
      "body": [
        "முன்பதிவு ஸ்லாட்கள் இல்லாத பண்ணைகளில் காட்டப்படும் இடத்திறன் தகவல் நோக்கத்திற்கு மட்டுமே; அது நேரடி இருப்பு அல்லது இட ஒதுக்கீடு அல்ல. அழைப்பு அல்லது WhatsApp கிளிக் என்பது தொடர்பு முயற்சி மட்டுமே."
      ]
    },
    {
      "heading": "3. முன்பதிவுகள், கட்டணம் & QR சீட்டு",
      "body": [
        "ஆன்லைன் முன்பதிவுகள் உறுதிசெய்யப்பட்ட கட்டணத்திற்குப் பிறகே செல்லுபடியாகும்; பின்னர் நுழைவுச் சோதனைக்கான QR வருகை சீட்டு வழங்கப்படும். ரத்து மற்றும் பணத் திரும்பப் பெறும் விதிகள் எங்கள் ரத்து & பணத் திரும்பக் கொள்கையின்படி நடைபெறும்."
      ]
    },
    {
      "heading": "4. பார்வையாளர் பாதுகாப்பு & நடத்தை",
      "body": [
        "பண்ணைகள் இயற்கையான கிராமப்புறச் சூழலாகும். பண்ணை உரிமையாளரின் பாதுகாப்பு அறிவுறுத்தல்களைப் பின்பற்றவும், குழந்தைகளைக் கவனமாகக் கண்காணிக்கவும், விலங்குகளையும் பயிர்களையும் மதிக்கவும்."
      ]
    },
    {
      "heading": "5. சட்டம் & தொடர்புக்கு",
      "body": [
        "இவ்விதிமுறைகள் இந்தியச் சட்டங்களுக்கு உட்பட்டவை. கேள்விகளுக்கு support@thathathotam.com என்ற மின்னஞ்சலைத் தொடர்பு கொள்ளவும்."
      ]
    }
  ]$json$::jsonb,
  NOW()
)
ON CONFLICT (slug, locale) DO UPDATE SET
  title = EXCLUDED.title,
  subtitle = EXCLUDED.subtitle,
  summary = EXCLUDED.summary,
  sections = EXCLUDED.sections,
  effective_date = EXCLUDED.effective_date,
  version = EXCLUDED.version,
  is_published = EXCLUDED.is_published,
  sort_order = EXCLUDED.sort_order,
  updated_at = NOW();

-- ---------------------------------------------------------------------------
-- 3. CANCELLATION & REFUND POLICY (en / ta) — matches live DB config (24h / 6h / 50%)
-- ---------------------------------------------------------------------------
INSERT INTO legal_documents (slug, locale, title, subtitle, summary, effective_date, version, is_published, sort_order, sections, updated_at)
VALUES (
  'refund-policy',
  'en',
  'Cancellation & Refund Policy',
  'Clear refund tiers, cancellation steps, host-cancelled protections, and Razorpay settlement timelines.',
  'Full refund 24+ hours before visit, 50% refund 6–24 hours before visit, non-refundable within 6 hours.',
  'January 2027',
  '1.0',
  TRUE,
  3,
  $json$[
    {
      "heading": "1. Standard Customer Cancellation Tiers",
      "body": [
        "Refund eligibility is calculated automatically using the notice period before your scheduled experience start time, based on TTPS's active commercial policy:"
      ],
      "bullets": [
        "24 hours or more before visit start: 100% refund of the eligible booking amount.",
        "Between 6 hours and 24 hours before visit start: 50% partial refund of the eligible booking amount.",
        "Less than 6 hours before visit start or no-show: non-refundable unless the farm host cancels or an exceptional review approves a refund."
      ]
    },
    {
      "heading": "2. How to Cancel a Booking",
      "bullets": [
        "Open My Bookings in the TTPS Android app or visit https://thathathotam.com/en/bookings.",
        "Select your confirmed booking and choose Cancel Booking.",
        "Review the displayed refund estimate before confirming cancellation."
      ]
    },
    {
      "heading": "3. Host or Weather-Related Cancellations",
      "body": [
        "If a verified farm host cancels your confirmed visit due to operational emergencies, safety concerns, or severe weather, you are eligible for a full refund or rescheduling support where available."
      ]
    },
    {
      "heading": "4. Refund Method & Processing Timeline",
      "body": [
        "Approved refunds for online payments are returned strictly to the original payment method via Razorpay. Once initiated by TTPS, banks and UPI/card networks typically settle refunds within 5–7 business days.",
        "You can track refund status inside your booking's Refund Details view in the app or web portal."
      ]
    },
    {
      "heading": "5. Refund Support & Disputes",
      "body": [
        "If a refund has not arrived after 7 business days from initiation, email support@thathathotam.com with your Booking Code so our operations team can share the Razorpay refund reference."
      ]
    }
  ]$json$::jsonb,
  NOW()
)
ON CONFLICT (slug, locale) DO UPDATE SET
  title = EXCLUDED.title,
  subtitle = EXCLUDED.subtitle,
  summary = EXCLUDED.summary,
  sections = EXCLUDED.sections,
  effective_date = EXCLUDED.effective_date,
  version = EXCLUDED.version,
  is_published = EXCLUDED.is_published,
  sort_order = EXCLUDED.sort_order,
  updated_at = NOW();

INSERT INTO legal_documents (slug, locale, title, subtitle, summary, effective_date, version, is_published, sort_order, sections, updated_at)
VALUES (
  'refund-policy',
  'ta',
  'ரத்து & பணத் திரும்பக் கொள்கை',
  'முன்பதிவு ரத்து விதிகள், பணத் திரும்பும் விகிதங்கள் மற்றும் Razorpay செயலாக்க காலக்கெடு.',
  '24 மணி நேரத்திற்கு முன் 100% திரும்பப் பெறலாம்; 6–24 மணி நேரத்தில் 50%; 6 மணி நேரத்திற்குள் திருப்பித் தரப்படாது.',
  'ஜனவரி 2027',
  '1.0',
  TRUE,
  3,
  $json$[
    {
      "heading": "1. ரத்து & பணத் திரும்பும் அடுக்குகள்",
      "bullets": [
        "வருகையின் 24 மணி நேரத்திற்கு முன்: 100% முழுப் பணத் திரும்பப் பெறலாம்.",
        "6 முதல் 24 மணி நேரத்திற்கு முன்: 50% பகுதி பணத் திரும்பப் பெறலாம்.",
        "6 மணி நேரத்திற்குள் அல்லது வராமல் போனால்: பணம் திருப்பித் தரப்படாது."
      ]
    },
    {
      "heading": "2. ரத்து செய்வது எப்படி",
      "body": [
        "TTPS செயலியில் 'My Bookings' பகுதியிலோ அல்லது https://thathathotam.com/ta/bookings பக்கத்திலோ உங்கள் முன்பதிவைத் தேர்ந்தெடுத்து ரத்து செய்யலாம்."
      ]
    },
    {
      "heading": "3. பணம் திரும்பும் காலக்கெடு",
      "body": [
        "அங்கீகரிக்கப்பட்ட பணத் திரும்பல்கள் Razorpay வழியாக மூலக் கட்டண முறைக்கே அனுப்பப்படும். வங்கி/UPI செயலாக்கத்திற்கு பொதுவாக 5–7 வேலை நாட்கள் ஆகும்.",
        "உதவிக்கு உங்கள் Booking Code உடன் support@thathathotam.com என்ற மின்னஞ்சலைத் தொடர்பு கொள்ளவும்."
      ]
    }
  ]$json$::jsonb,
  NOW()
)
ON CONFLICT (slug, locale) DO UPDATE SET
  title = EXCLUDED.title,
  subtitle = EXCLUDED.subtitle,
  summary = EXCLUDED.summary,
  sections = EXCLUDED.sections,
  effective_date = EXCLUDED.effective_date,
  version = EXCLUDED.version,
  is_published = EXCLUDED.is_published,
  sort_order = EXCLUDED.sort_order,
  updated_at = NOW();

-- ---------------------------------------------------------------------------
-- 4. DELETE ACCOUNT (en / ta)
-- ---------------------------------------------------------------------------
INSERT INTO legal_documents (slug, locale, title, subtitle, summary, effective_date, version, is_published, sort_order, sections, updated_at)
VALUES (
  'delete-account',
  'en',
  'Delete Your TTPS Account',
  'Request permanent deletion and anonymization of your personal account data.',
  'Step-by-step account deletion instructions for Android app and web email requests.',
  'January 2027',
  '1.0',
  TRUE,
  4,
  $json$[
    {
      "heading": "Option 1 — Inside the Android App",
      "bullets": [
        "Sign in to the TTPS Android app.",
        "Open the Profile tab.",
        "Scroll to Legal & Privacy and tap Delete Account.",
        "Enter your password (if applicable), type DELETE, and confirm."
      ]
    },
    {
      "heading": "Option 2 — Email Request (Web)",
      "body": [
        "If you no longer have access to the app, send an email from your registered email address to support@thathathotam.com with the subject 'TTPS Account Deletion Request'.",
        "We verify account ownership and process web deletion requests within 7 business days."
      ]
    },
    {
      "heading": "What Is Deleted vs. Retained",
      "bullets": [
        "Deleted / anonymized immediately: name, email address, phone number, password hash, Google sign-in link, MFA secret, and all active sessions.",
        "Retained strictly for legal compliance: anonymized booking, payment, refund, and audit ledger entries required for tax and financial accounting."
      ]
    }
  ]$json$::jsonb,
  NOW()
)
ON CONFLICT (slug, locale) DO UPDATE SET
  title = EXCLUDED.title,
  subtitle = EXCLUDED.subtitle,
  summary = EXCLUDED.summary,
  sections = EXCLUDED.sections,
  effective_date = EXCLUDED.effective_date,
  version = EXCLUDED.version,
  is_published = EXCLUDED.is_published,
  sort_order = EXCLUDED.sort_order,
  updated_at = NOW();

INSERT INTO legal_documents (slug, locale, title, subtitle, summary, effective_date, version, is_published, sort_order, sections, updated_at)
VALUES (
  'delete-account',
  'ta',
  'TTPS கணக்கை நீக்குதல்',
  'உங்கள் தனிப்பட்ட கணக்குத் தரவை நிரந்தரமாக நீக்க மற்றும் அநாமதேயமாக்க வழிமுறைகள்.',
  'ஆண்ட்ராய்டு செயலி மற்றும் மின்னஞ்சல் வழியாக கணக்கை நீக்குவது எப்படி.',
  'ஜனவரி 2027',
  '1.0',
  TRUE,
  4,
  $json$[
    {
      "heading": "வழி 1 — ஆண்ட்ராய்டு செயலியில்",
      "bullets": [
        "TTPS ஆண்ட்ராய்டு செயலியில் உள்நுழையவும்.",
        "சுயவிவரம் (Profile) தாவலைத் திறக்கவும்.",
        "சட்டம் & தனியுரிமை பகுதியில் 'Delete Account' என்பதைத் தட்டவும்.",
        "கடவுச்சொல்லை உள்ளிட்டு DELETE எனத் தட்டச்சு செய்து உறுதிப்படுத்தவும்."
      ]
    },
    {
      "heading": "வழி 2 — மின்னஞ்சல் கோரிக்கை",
      "body": [
        "செயலி அணுகல் இல்லையென்றால், பதிவுசெய்த மின்னஞ்சலில் இருந்து 'TTPS Account Deletion Request' என்ற தலைப்புடன் support@thathathotam.com க்கு மின்னஞ்சல் அனுப்பவும். 7 வேலை நாட்களுக்குள் செயலாக்கப்படும்."
      ]
    },
    {
      "heading": "நீக்கப்படும் vs பாதுகாக்கப்படும் தரவு",
      "bullets": [
        "உடனடியாக நீக்கப்படும்/அநாமதேயமாக்கப்படும்: பெயர், மின்னஞ்சல், தொலைபேசி எண், கடவுச்சொல் ஹாஷ், MFA ரகசியம் மற்றும் அனைத்து அமர்வுகளும்.",
        "சட்டப்படி பாதுகாக்கப்படக்கூடியவை: வரி மற்றும் கணக்கியலுக்கான அநாமதேய முன்பதிவு மற்றும் கட்டணப் பதிவுகள் மட்டுமே."
      ]
    }
  ]$json$::jsonb,
  NOW()
)
ON CONFLICT (slug, locale) DO UPDATE SET
  title = EXCLUDED.title,
  subtitle = EXCLUDED.subtitle,
  summary = EXCLUDED.summary,
  sections = EXCLUDED.sections,
  effective_date = EXCLUDED.effective_date,
  version = EXCLUDED.version,
  is_published = EXCLUDED.is_published,
  sort_order = EXCLUDED.sort_order,
  updated_at = NOW();

-- ---------------------------------------------------------------------------
-- 5. CONTACT & GRIEVANCE REDRESSAL (en / ta)
-- ---------------------------------------------------------------------------
INSERT INTO legal_documents (slug, locale, title, subtitle, summary, effective_date, version, is_published, sort_order, sections, updated_at)
VALUES (
  'contact',
  'en',
  'Contact & Grievance Redressal',
  'Support channels, response timelines, booking assistance, and grievance escalation.',
  'Reach TTPS support at support@thathathotam.com for bookings, refunds, privacy, and partner queries.',
  'January 2027',
  '1.0',
  TRUE,
  5,
  $json$[
    {
      "heading": "Customer & Booking Support",
      "body": [
        "Email: support@thathathotam.com",
        "Website: https://thathathotam.com",
        "Please include your Booking Code when writing about a reservation, cancellation, or refund."
      ]
    },
    {
      "heading": "Farmer, DDDP & Partner Portal",
      "body": [
        "Registered farmers, DDDP coordinators, franchise operators, and independent partners can manage onboarding, listings, and support tickets at https://identity.thathathotam.com."
      ]
    },
    {
      "heading": "Grievance Redressal & Response Timelines",
      "bullets": [
        "Acknowledgement: within 48 business hours of receiving your email at support@thathathotam.com.",
        "Resolution target: within 7 business days for account deletion, privacy requests, and general grievances.",
        "Escalation: include the word 'GRIEVANCE' in the email subject line for priority review."
      ]
    }
  ]$json$::jsonb,
  NOW()
)
ON CONFLICT (slug, locale) DO UPDATE SET
  title = EXCLUDED.title,
  subtitle = EXCLUDED.subtitle,
  summary = EXCLUDED.summary,
  sections = EXCLUDED.sections,
  effective_date = EXCLUDED.effective_date,
  version = EXCLUDED.version,
  is_published = EXCLUDED.is_published,
  sort_order = EXCLUDED.sort_order,
  updated_at = NOW();

INSERT INTO legal_documents (slug, locale, title, subtitle, summary, effective_date, version, is_published, sort_order, sections, updated_at)
VALUES (
  'contact',
  'ta',
  'தொடர்பு & குறைதீர்ப்பு',
  'ஆதரவுத் தொடர்புகள், முன்பதிவு உதவி, பணத் திரும்பப் புகார்கள் மற்றும் குறைதீர்ப்பு காலக்கெடு.',
  'support@thathathotam.com மின்னஞ்சல் வழியாக TTPS குழுவைத் தொடர்பு கொள்ளவும்.',
  'ஜனவரி 2027',
  '1.0',
  TRUE,
  5,
  $json$[
    {
      "heading": "வாடிக்கையாளர் & முன்பதிவு உதவி",
      "body": [
        "மின்னஞ்சல்: support@thathathotam.com",
        "வலைத்தளம்: https://thathathotam.com",
        "முன்பதிவு அல்லது பணத் திரும்பல் குறித்த மின்னஞ்சலில் உங்கள் Booking Code-ஐக் குறிப்பிடவும்."
      ]
    },
    {
      "heading": "பதிலளிப்பு காலக்கெடு",
      "bullets": [
        "ஒப்புகை: 48 வேலை மணி நேரத்திற்குள்.",
        "தீர்வு இலக்கு: கணக்கு நீக்கம், தனியுரிமை மற்றும் பொதுக் குறைகளுக்கு 7 வேலை நாட்கள்."
      ]
    }
  ]$json$::jsonb,
  NOW()
)
ON CONFLICT (slug, locale) DO UPDATE SET
  title = EXCLUDED.title,
  subtitle = EXCLUDED.subtitle,
  summary = EXCLUDED.summary,
  sections = EXCLUDED.sections,
  effective_date = EXCLUDED.effective_date,
  version = EXCLUDED.version,
  is_published = EXCLUDED.is_published,
  sort_order = EXCLUDED.sort_order,
  updated_at = NOW();

-- ---------------------------------------------------------------------------
-- 6. VISITOR CONDUCT & FARM SAFETY GUIDELINES (en / ta)
-- ---------------------------------------------------------------------------
INSERT INTO legal_documents (slug, locale, title, subtitle, summary, effective_date, version, is_published, sort_order, sections, updated_at)
VALUES (
  'community-guidelines',
  'en',
  'Visitor Conduct & Farm Safety Guidelines',
  'Shared respect and safety expectations for visiting rural farms and family hosts in Tamil Nadu.',
  'Respect farm families, livestock, crops, local customs, photography consent, and rural safety.',
  'January 2027',
  '1.0',
  TRUE,
  6,
  $json$[
    {
      "heading": "Respect Rural Families & Local Customs",
      "bullets": [
        "Follow host arrival times, dress modestly for village environments, and treat farm families with kindness and dignity.",
        "Ask permission before photographing or recording people, children, homes, or traditional recipes."
      ]
    },
    {
      "heading": "Safety Around Animals, Crops & Firewood Hearths",
      "bullets": [
        "Never feed, chase, or disturb farm animals without the host's guidance.",
        "Wear sturdy footwear, stay hydrated, and supervise children closely near wells, ponds, tools, and Patti Samayal cooking fires.",
        "Inform your host in advance about food allergies or dietary requirements."
      ]
    },
    {
      "heading": "Leave Farms Clean & Plastic-Free",
      "bullets": [
        "Avoid littering or bringing single-use plastics into fields.",
        "Zero tolerance for harassment, intoxication, property damage, or unsafe behavior. Hosts may end a visit early for safety reasons."
      ]
    }
  ]$json$::jsonb,
  NOW()
)
ON CONFLICT (slug, locale) DO UPDATE SET
  title = EXCLUDED.title,
  subtitle = EXCLUDED.subtitle,
  summary = EXCLUDED.summary,
  sections = EXCLUDED.sections,
  effective_date = EXCLUDED.effective_date,
  version = EXCLUDED.version,
  is_published = EXCLUDED.is_published,
  sort_order = EXCLUDED.sort_order,
  updated_at = NOW();

INSERT INTO legal_documents (slug, locale, title, subtitle, summary, effective_date, version, is_published, sort_order, sections, updated_at)
VALUES (
  'community-guidelines',
  'ta',
  'பார்வையாளர் நடத்தை & பண்ணை பாதுகாப்பு வழிகாட்டல்கள்',
  'தமிழ்நாடு கிராமப்புறப் பண்ணைகளைப் பார்வையிடும் போது பின்பற்ற வேண்டிய பாதுகாப்பு மற்றும் மரியாதை நெறிமுறைகள்.',
  'குடும்பங்கள், கால்நடைகள், பயிர்கள், புகைப்பட அனுமதி மற்றும் தூய்மைக்கான வழிகாட்டல்கள்.',
  'ஜனவரி 2027',
  '1.0',
  TRUE,
  6,
  $json$[
    {
      "heading": "கிராமப்புறக் குடும்பங்களை மதித்தல்",
      "bullets": [
        "குறிப்பிட்ட நேரத்தில் சென்று, பண்ணை உரிமையாளரின் அறிவுறுத்தல்களைப் பின்பற்றவும்.",
        "மக்கள், குழந்தைகள் அல்லது வீடுகளைப் புகைப்படம் எடுக்கும் முன் அனுமதி பெறவும்."
      ]
    },
    {
      "heading": "விலங்குகள், பயிர்கள் & அடுப்புப் பாதுகாப்பு",
      "bullets": [
        "உரிமையாளர் வழிகாட்டாமல் விலங்குகளுக்கு உணவளிக்கவோ தொந்தரவு செய்யவோ வேண்டாம்.",
        "குழந்தைகளைக் கிணறுகள், குளங்கள், கருவிகள் மற்றும் சமையல் அடுப்புப் பகுதிகளுக்கு அருகில் கவனமாகக் கண்காணிக்கவும்."
      ]
    },
    {
      "heading": "தூய்மையான & நெகிழி-இல்லா பண்ணைகள்",
      "body": [
        "பண்ணைகளில் குப்பை அல்லது நெகிழியைத் தவிர்க்கவும். தவறான நடத்தை அல்லது சேதத்திற்குச் சகிப்புத்தன்மை கிடையாது."
      ]
    }
  ]$json$::jsonb,
  NOW()
)
ON CONFLICT (slug, locale) DO UPDATE SET
  title = EXCLUDED.title,
  subtitle = EXCLUDED.subtitle,
  summary = EXCLUDED.summary,
  sections = EXCLUDED.sections,
  effective_date = EXCLUDED.effective_date,
  version = EXCLUDED.version,
  is_published = EXCLUDED.is_published,
  sort_order = EXCLUDED.sort_order,
  updated_at = NOW();

-- Quick sanity verification:
SELECT slug, locale, version, is_published, jsonb_array_length(sections) AS section_count, updated_at
FROM legal_documents
ORDER BY sort_order, locale;

COMMIT;
