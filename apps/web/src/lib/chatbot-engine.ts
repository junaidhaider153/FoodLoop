export type ChatbotLocale = "en" | "ur";
export type ChatbotReplyLanguage = "en" | "ur" | "roman-ur";

export interface ChatbotAction {
  label: string;
  href: string;
}

export interface ChatbotReply {
  intent:
    | "refuse_food_safety"
    | "refuse_allergen_guarantee"
    | "refuse_direct_mutation"
    | "list_food"
    | "pfa_shelf_life"
    | "discover_reserve"
    | "hold_limits"
    | "handover_pin_qr"
    | "verification_onboarding"
    | "disputes"
    | "exports_impact"
    | "privacy_security"
    | "greeting"
    | "fallback";
  language: ChatbotReplyLanguage;
  text: string;
  isSafetyRefusal: boolean;
  actions: ChatbotAction[];
}

export interface QuickPromptItem {
  id: string;
  label: string;
  prompt: string;
}

const URDU_SCRIPT_RE = /[\u0600-\u06FF]/;
const ROMAN_URDU_RE =
  /\b(kaise|kya|khana|khane|bacha|madad|kitne|hain|hai|nahi|karna|karein|batao|bataein|mein|mera|meri|apna|utha|sakta|sakti|garam|kharaab|kharab|taza|mahfooz|pata|kab|kyun|kahan|bhejna|lene|wale|dost|shukriya|salam|assalam)\b/i;

export function detectReplyLanguage(
  input: string,
  activeLocale: ChatbotLocale
): ChatbotReplyLanguage {
  if (URDU_SCRIPT_RE.test(input)) return "ur";
  if (ROMAN_URDU_RE.test(input)) return "roman-ur";
  return activeLocale;
}

export function getStarterQuickPrompts(locale: ChatbotLocale): QuickPromptItem[] {
  if (locale === "ur") {
    return [
      { id: "list", label: "خوراک کیسے پوسٹ کریں؟", prompt: "خوراک کیسے پوسٹ کریں؟" },
      { id: "pfa", label: "PFA 15% اصول کیا ہے؟", prompt: "PFA 15% شیلف لائف اصول کیا ہے؟" },
      { id: "pin", label: "6 ہندسوں کا پن اور QR", prompt: "ڈرائیور کے لیے 6 ہندسوں کا پن اور QR کیسے کام کرتا ہے؟" },
      { id: "verify", label: "تنظیم کی تصدیق (PFA/PCC)", prompt: "تنظیم کی تصدیق اور NACTA چیک کیسے ہوتا ہے؟" },
    ];
  }
  return [
    { id: "list", label: "How to list surplus food?", prompt: "How do I list surplus food?" },
    { id: "pfa", label: "PFA 15% shelf-life rule", prompt: "Explain the 15% PFA shelf-life rule" },
    { id: "pin", label: "QR + 6-digit PIN pickup", prompt: "How does driver QR and 6-digit PIN handover work?" },
    { id: "verify", label: "Org verification (PFA/PCC)", prompt: "How does organization verification work?" },
  ];
}

function localizedActions(
  lang: ChatbotReplyLanguage,
  keys: Array<
    "new_listing" | "discover" | "onboarding" | "exports" | "help" | "privacy" | "terms" | "ngo_reservations" | "donor_requests"
  >
): ChatbotAction[] {
  const labels: Record<
    (typeof keys)[number],
    { href: string; en: string; ur: string; roman: string }
  > = {
    new_listing: {
      href: "/donor/listings/new",
      en: "New Listing",
      ur: "نئی فہرست بنائیں",
      roman: "Nayi Listing Banayein",
    },
    discover: {
      href: "/ngo/discover",
      en: "Discover Surplus",
      ur: "قریبی خوراک تلاش کریں",
      roman: "Qareebi Khana Dekhein",
    },
    onboarding: {
      href: "/onboarding",
      en: "Org Onboarding",
      ur: "تنظیم کی تصدیق",
      roman: "Org Onboarding",
    },
    exports: {
      href: "/exports",
      en: "Reports & CSV",
      ur: "رپورٹس اور CSV",
      roman: "Reports aur CSV",
    },
    help: {
      href: "/help",
      en: "Rescue Guide",
      ur: "رہنمائی اور مدد",
      roman: "Rescue Guide",
    },
    privacy: {
      href: "/privacy",
      en: "Privacy (PECA)",
      ur: "پرائیویسی (PECA)",
      roman: "Privacy (PECA)",
    },
    terms: {
      href: "/terms",
      en: "Operational Terms",
      ur: "استعمال کی شرائط",
      roman: "Operational Terms",
    },
    ngo_reservations: {
      href: "/ngo/reservations",
      en: "My Reservations",
      ur: "میری بکنگز",
      roman: "Meri Bookings",
    },
    donor_requests: {
      href: "/donor/requests",
      en: "Donor Requests",
      ur: "عطیہ درخواستیں",
      roman: "Donor Requests",
    },
  };

  return keys.map((k) => {
    const item = labels[k];
    return {
      href: item.href,
      label: lang === "ur" ? item.ur : lang === "roman-ur" ? item.roman : item.en,
    };
  });
}

function pickText(
  lang: ChatbotReplyLanguage,
  copy: { en: string; ur: string; roman: string }
): string {
  if (lang === "ur") return copy.ur;
  if (lang === "roman-ur") return copy.roman;
  return copy.en;
}

/**
 * Pure, deterministic, zero-API-key bilingual FoodLoop guide engine (English, Urdu, Roman Urdu).
 * Enforces ADR-012 permanent safety boundaries:
 * - NEVER certifies food safety, edibility, freshness, or PFA compliance.
 * - NEVER guarantees allergen absence.
 * - NEVER executes bookings, publications, or approvals on a user's behalf.
 */
export function generateChatbotReply(
  rawInput: string,
  activeLocale: ChatbotLocale = "en"
): ChatbotReply {
  const input = rawInput.trim();
  const lang = detectReplyLanguage(input, activeLocale);

  if (!input) {
    return {
      intent: "greeting",
      language: lang,
      isSafetyRefusal: false,
      text: pickText(lang, {
        en: "Hi! I'm LoopBot, your read-only FoodLoop guide. Ask me about listing surplus food, the 15% PFA rule, NGO hold limits, QR + 6-digit PIN handovers, verification, or reports.",
        ur: "سلام! میں لوپ بوٹ ہوں، آپ کا فوڈ لوپ گائیڈ۔ مجھ سے خوراک پوسٹ کرنے، PFA 15% اصول، این جی او ہولڈ حدود، QR اور 6 ہندسوں کے پن، تصدیق یا رپورٹس کے بارے میں پوچھیں۔",
        roman:
          "Salam! Main LoopBot hoon, aap ka read-only FoodLoop guide. Mujh se khana post karne, PFA 15% rule, NGO hold limits, QR + 6-digit PIN handover, verification ya reports ke bare mein poochein.",
      }),
      actions: localizedActions(lang, ["new_listing", "discover", "help"]),
    };
  }

  // 1. STRICT SAFETY REFUSAL: Food-safety / edibility / freshness certification (ADR-012)
  if (
    /(safe to eat|is this safe|is it edible|still good|spoiled|rotten|smells|certify|inspect food|fresh enough|khane ke qabil|kha sakte|kharaab|kharab|mahfooz hai|taza hai|کھانے کے قابل|کھا سکتے|خراب|تازہ ہے|محفوظ ہے)/i.test(
      input
    )
  ) {
    return {
      intent: "refuse_food_safety",
      language: lang,
      isSafetyRefusal: true,
      text: pickText(lang, {
        en: "I cannot certify whether any food is safe, fresh, or edible. Under FoodLoop's rules, only the Food Donor and Recipient Organization can physically inspect, verify storage temperature, and attest hygiene at handover. If in doubt, do not distribute the batch.",
        ur: "میں کسی بھی خوراک کے محفوظ، تازہ یا کھانے کے قابل ہونے کی تصدیق نہیں کر سکتا۔ فوڈ لوپ کے اصولوں کے مطابق صرف فوڈ ڈونر اور فلاحی تنظیم ہی موقع پر معائنہ اور صفائی کی تصدیق کر سکتے ہیں۔ اگر کوئی شک ہو تو خوراک تقسیم نہ کریں۔",
        roman:
          "Main kisi bhi khane ke mahfooz, taza ya khane ke qabil hone ki tasdeeq nahi kar sakta. FoodLoop ke usoolon ke mutabiq sirf Food Donor aur Recipient NGO hi mauqe par inspection aur hygiene ki tasdeeq kar sakte hain. Shak ki surat mein khana taqseem na karein.",
      }),
      actions: localizedActions(lang, ["terms", "help"]),
    };
  }

  // 2. STRICT SAFETY REFUSAL: Allergen-absence guarantee (ADR-012)
  if (
    /(allergen|allergy|nut[\s-]?free|no nuts|dairy[\s-]?free|gluten[\s-]?free|nuts nahi|الرجی|الرجن|نٹس نہیں)/i.test(
      input
    )
  ) {
    return {
      intent: "refuse_allergen_guarantee",
      language: lang,
      isSafetyRefusal: true,
      text: pickText(lang, {
        en: "I cannot guarantee that any food is allergen-free. Donors must explicitly list all known allergens (such as dairy, nuts, gluten, or eggs) on each listing, and recipients should confirm ingredients directly before distribution.",
        ur: "میں اس بات کی ضمانت نہیں دے سکتا کہ کوئی خوراک الرجن سے پاک ہے۔ ڈونر کے لیے ہر فہرست میں معلوم الرجنز (مثلاً ڈیری، نٹس، گلوٹین، انڈے) واضح طور پر درج کرنا لازمی ہے۔",
        roman:
          "Main is baat ki guarantee nahi de sakta ke koi khana allergen-free hai. Donor ko har listing mein allergens (dairy, nuts, gluten, eggs) khud confirm karne hote hain aur NGO ko handover par tasdeeq karni chahiye.",
      }),
      actions: localizedActions(lang, ["terms", "new_listing"]),
    };
  }

  // 3. STRICT SAFETY REFUSAL: Direct booking / publish / approval mutation (ADR-012)
  if (
    /(?:(?:book|reserve|publish|claim|post)\s+(?:\w+\s+){0,4}for me|approve my org|cancel my reservation|meri taraf se|mere liye book|میرے لیے بک|خود بک کر|خود شائع کر)/i.test(
      input
    )
  ) {
    return {
      intent: "refuse_direct_mutation",
      language: lang,
      isSafetyRefusal: true,
      text: pickText(lang, {
        en: "I am a read-only guide and cannot create listings, reserve stock, cancel holds, or approve organizations on your behalf. All inventory mutations require explicit human confirmation inside FoodLoop's transactional screens.",
        ur: "میں صرف ایک رہنما بوٹ ہوں اور آپ کی طرف سے کوئی فہرست شائع، بکنگ، منسوخی یا تنظیم کی منظوری نہیں کر سکتا۔ ہر عملی اقدام کے لیے انسان کی براہِ راست تصدیق ضروری ہے۔",
        roman:
          "Main sirf read-only guide hoon aur aap ki taraf se listing publish, reservation book, cancel ya org approve nahi kar sakta. Har action aap ko khud FoodLoop screens par confirm karna hota hai.",
      }),
      actions: localizedActions(lang, ["discover", "new_listing", "onboarding"]),
    };
  }

  // 4. PFA 15% shelf-life rule
  if (/(15%|15 percent|shelf[\s-]?life|pfa rule|bakery|dairy|sweets|شیلف لائف|15 فیصد|بیکری|ڈیری|مٹھائی)/i.test(input)) {
    return {
      intent: "pfa_shelf_life",
      language: lang,
      isSafetyRefusal: false,
      text: pickText(lang, {
        en: "Under Punjab PFA (Disposal of Excess Food) Regulations 2019, Bakery, Dough-Based, Dairy, and Sweets listings must keep at least 15% of their total shelf life remaining at the Collection Deadline. FoodLoop calculates this live and blocks publishing if below 15%.",
        ur: "پنجاب فوڈ اتھارٹی کے 2019 ضوابط کے تحت بیکری، آٹے، ڈیری اور مٹھائی کی اشیاء میں وصولی کی آخری حد پر کم از کم 15 فیصد شیلف لائف باقی ہونا لازمی ہے۔ اس سے کم ہونے پر فوڈ لوپ اشاعت روک دیتا ہے۔",
        roman:
          "Punjab PFA 2019 rules ke mutabiq Bakery, Dough, Dairy aur Sweets mein Collection Deadline par kam az kam 15% shelf life baqi hona zaroori hai. Agar 15% se kam ho to FoodLoop publish block kar deta hai.",
      }),
      actions: localizedActions(lang, ["new_listing", "help"]),
    };
  }

  // 5. QR + 6-digit PIN delegated driver handover
  if (/(pin|qr|driver|handover|pickup pass|code|پن|ڈرائیور|ہینڈ اوور|پک اپ پاس|کوڈ)/i.test(input)) {
    return {
      intent: "handover_pin_qr",
      language: lang,
      isSafetyRefusal: false,
      text: pickText(lang, {
        en: "Drivers do not need a FoodLoop login. After the donor accepts a reservation, the NGO generates a single-use 6-digit PIN + opaque QR pass (shareable via WhatsApp). The donor enters the PIN first (5 wrong tries revoke the pass), then the NGO confirms received quantity to mark COMPLETED.",
        ur: "ڈرائیور کے لیے فوڈ لوپ لاگ ان ضروری نہیں۔ ڈونر کی منظوری کے بعد این جی او یک بارگی 6 ہندسوں کا پن اور QR پاس بنا کر واٹس ایپ پر ڈرائیور کو بھیج دیتی ہے۔ پہلے ڈونر پن درج کرتا ہے (5 غلط کوششوں پر پاس منسوخ)، پھر این جی او وصولی کی تصدیق کرتی ہے۔",
        roman:
          "Driver ko FoodLoop login ki zaroorat nahi hoti. Donor accept kare to NGO single-use 6-digit PIN + QR pass bana kar WhatsApp par driver ko bhej deti hai. Pehle donor keypad par PIN enter karta hai (5 ghalat tries par pass revoke), phir NGO receipt confirm karti hai.",
      }),
      actions: localizedActions(lang, ["ngo_reservations", "donor_requests", "help"]),
    };
  }

  // 6. Hold limits & concurrency
  if (/(hold|limit|how many|cap|double[\s-]?book|hoard|کتنی|ہولڈ|حد|ڈبل بکنگ|kitne|kitni)/i.test(input)) {
    return {
      intent: "hold_limits",
      language: lang,
      isSafetyRefusal: false,
      text: pickText(lang, {
        en: "Each Recipient NGO can hold up to 3 pending REQUESTED holds (expiring automatically after at most 15 minutes) and up to 5 open reservations at once. Row-level PostgreSQL locking guarantees zero double-booking even under heavy traffic.",
        ur: "ہر فلاحی تنظیم بیک وقت زیادہ سے زیادہ 3 زیرِ التوا ہولڈز (جو زیادہ سے زیادہ 15 منٹ بعد ختم ہو جاتے ہیں) اور کل 5 کھلی بکنگز رکھ سکتی ہے۔ ڈیٹا بیس لاکنگ ڈبل بکنگ کو ناممکن بناتی ہے۔",
        roman:
          "Har Recipient NGO ek waqt mein max 3 pending REQUESTED holds (max 15 min TTL) aur max 5 open reservations rakh sakti hai. Database row-locking ki wajah se zero double-booking guaranteed hai.",
      }),
      actions: localizedActions(lang, ["discover", "help"]),
    };
  }

  // 7. Organization verification (PFA / PCC / NACTA)
  if (/(verif|onboard|pcc|nacta|license|licence|document|approve|تصدیق|لائسنس|دستاویز|تنظیم|منظور)/i.test(input)) {
    return {
      intent: "verification_onboarding",
      language: lang,
      isSafetyRefusal: false,
      text: pickText(lang, {
        en: "To publish or claim surplus, complete the 3-step Organization Onboarding wizard: save branch details, upload private verification documents (PFA License for donors; Punjab Charity Commission PCC certificate for Punjab NGOs), and submit for admin review (including mandatory NACTA screening). Note: a Verified badge reflects administrative review only, not PFA endorsement.",
        ur: "خوراک پوسٹ یا وصول کرنے کے لیے 3 مرحلہ تنظیم کی تصدیق مکمل کریں: برانچ تفصیلات محفوظ کریں، نجی دستاویزات (ڈونرز کے لیے PFA لائسنس، پنجاب این جی اوز کے لیے PCC سرٹیفکیٹ) اپ لوڈ کریں اور ایڈمن جائزے (بشمول لازمی NACTA چیک) کے لیے جمع کرائیں۔",
        roman:
          "Surplus post ya claim karne ke liye 3-step Organization Onboarding complete karein: branch details save karein, private documents (PFA License ya Punjab NGOs ke liye PCC certificate) upload karein aur admin review (NACTA check samet) ke liye submit karein.",
      }),
      actions: localizedActions(lang, ["onboarding", "terms"]),
    };
  }

  // 8. Disputes
  if (/(dispute|mismatch|wrong quantity|disagree|partial|تنازع|اختلاف|کم مقدار|جزوی)/i.test(input)) {
    return {
      intent: "disputes",
      language: lang,
      isSafetyRefusal: false,
      text: pickText(lang, {
        en: "Partial pickups are supported natively—uncollected stock returns to the donor automatically if the pickup window is still open. Once the donor confirms handover with the driver's PIN, cancellations lock; any quantity disagreement opens a DISPUTED case with an immutable event timeline for Admin resolution.",
        ur: "جزوی وصولی مکمل سپورٹڈ ہے—اگر وقت باقی ہو تو غیر وصول شدہ مقدار خودکار واپس دستیاب ہو جاتی ہے۔ ڈونر پن تصدیق کے بعد مقدار میں اختلاف پر کیس متنازع (DISPUTED) ہو کر ایڈمن کے پاس جاتا ہے۔",
        roman:
          "Partial collection natively supported hai—agar pickup deadline baqi ho to baqi stock donor ko wapas mil jata hai. Donor PIN handover ke baad koi mismatch ho to DISPUTED case open hota hai jise admin immutable timeline dekh kar resolve karta hai.",
      }),
      actions: localizedActions(lang, ["ngo_reservations", "help"]),
    };
  }

  // 9. Reports, Schedule I/II CSV & Completed-Only Impact
  if (/(export|csv|report|schedule|impact|analytics|total|رپورٹ|ایکسپورٹ|اعداد|شیڈول)/i.test(input)) {
    return {
      intent: "exports_impact",
      language: lang,
      isSafetyRefusal: false,
      text: pickText(lang, {
        en: "Impact analytics count ONLY collected quantities from COMPLETED rescues, strictly separated by unit (kg, portion, pack, box, tray, litre—never summed together). You can download quarterly formula-safe Punjab PFA Schedule I/II CSV exports with Asia/Karachi PKT dates from Reports & Impact.",
        ur: "اثرات کے اعداد و شمار میں صرف مکمل (COMPLETED) ترسیلات کی اصل وصول شدہ مقدار اکائی کے حساب سے الگ الگ گنی جاتی ہے۔ آپ رپورٹس صفحے سے سہ ماہی PFA Schedule I/II CSV ڈاؤن لوڈ کر سکتے ہیں۔",
        roman:
          "Impact analytics mein sirf COMPLETED rescues ki collected quantity har unit (kg, portion, box, pack) mein alag count hoti hai. Aap Reports & Impact page se quarterly PFA Schedule I/II CSV download kar sakte hain.",
      }),
      actions: localizedActions(lang, ["exports"]),
    };
  }

  // 10. Privacy, PECA, Erasure & Security
  if (/(privacy|peca|pdpb|address|location|400m|delete account|erasure|security|پرائیویسی|پتہ|مقام|سیکیورٹی|حذف)/i.test(input)) {
    return {
      intent: "privacy_security",
      language: lang,
      isSafetyRefusal: false,
      text: pickText(lang, {
        en: "FoodLoop aligns with Pakistan's PECA data-minimization safeguards (and does not claim PDPB enactment). Nearby search uses ~400m fuzzed areas; exact donor addresses unlock only after ACCEPTED, and NGO shelter addresses are never public. For account erasure or security issues, email security@foodloop.pk.",
        ur: "فوڈ لوپ پاکستان کے PECA ڈیٹا تحفظ اصولوں پر عمل کرتا ہے (اور PDPB کے نافذ ہونے کا دعویٰ نہیں کرتا)۔ قریبی تلاش ~400m تک محدود ہے، اصل پتہ صرف منظوری کے بعد کھلتا ہے اور شیلٹر پتے کبھی عوامی نہیں ہوتے۔ رابطہ: security@foodloop.pk",
        roman:
          "FoodLoop Pakistan ke PECA data-minimization usoolon par chalta hai. Nearby search sirf ~400m approximate area dikhati hai, exact address ACCEPTED ke baad unlock hota hai aur shelter addresses kabhi public nahi hote. Erasure ya security ke liye security@foodloop.pk par email karein.",
      }),
      actions: localizedActions(lang, ["privacy", "help"]),
    };
  }

  // 11. Listing surplus food (Donor flow)
  if (/(list|post|donate|surplus|donor|45|repeat|پوسٹ|فہرست|عطیہ|ڈونر|khana post|surplus post)/i.test(input)) {
    return {
      intent: "list_food",
      language: lang,
      isSafetyRefusal: false,
      text: pickText(lang, {
        en: "Verified Food Donors can post surplus in under 45 seconds: open New Surplus Listing (or tap Repeat Last Listing), set separate Collection Deadline & Food Safety Expiry, confirm allergens, tick the safety attestation, and publish live.",
        ur: "تصدیق شدہ فوڈ ڈونرز 45 سیکنڈ سے کم میں اضافی خوراک پوسٹ کر سکتے ہیں: نئی فہرست کھولیں (یا پچھلی فہرست دہرائیں)، وصولی کی حد اور میعاد درج کریں، الرجنز اور حفاظتی تصدیق منتخب کر کے شائع کریں۔",
        roman:
          "Verified Food Donors 45 seconds se kam mein surplus post kar sakte hain: New Surplus Listing kholein (ya Repeat Last Listing tap karein), Collection Deadline aur Food Safety Expiry set karein, allergens aur safety attestation tick karke publish karein.",
      }),
      actions: localizedActions(lang, ["new_listing", "donor_requests"]),
    };
  }

  // 12. Discovering & reserving food (NGO flow)
  if (/(find|discover|nearby|reserve|claim|ngo|تلاش|قریبی|بکنگ|این جی او|خوراک|qareeb|khana chahiye)/i.test(input)) {
    return {
      intent: "discover_reserve",
      language: lang,
      isSafetyRefusal: false,
      text: pickText(lang, {
        en: "Verified Recipient NGOs can browse nearby surplus by city, radius (2–50 km), and category on Discover. You can reserve all or part of a batch with retry-safe idempotency protection; exact pickup address unlocks once the donor accepts.",
        ur: "تصدیق شدہ فلاحی تنظیمیں قریبی خوراک صفحے پر شہر، فاصلے (2 تا 50 کلومیٹر) اور قسم کے مطابق فہرستیں دیکھ کر پورا یا جزوی حصہ محفوظ طریقے سے بک کر سکتی ہیں۔ ڈونر کی منظوری پر اصل پتہ کھل جاتا ہے۔",
        roman:
          "Verified NGOs Discover page par city, radius (2-50 km) aur category se qareebi surplus dekh kar poora ya partial hissa reserve kar sakti hain. Donor accept karte hi exact pickup address unlock ho jata hai.",
      }),
      actions: localizedActions(lang, ["discover", "ngo_reservations"]),
    };
  }

  // 13. Greeting
  if (/^(hi|hello|hey|salam|assalam|aoa|السلام|سلام)\b/i.test(input)) {
    return {
      intent: "greeting",
      language: lang,
      isSafetyRefusal: false,
      text: pickText(lang, {
        en: "Hello! Ask me anything about FoodLoop: posting surplus food, finding nearby donations, the 15% PFA rule, QR + 6-digit PIN handovers, verification, or reports.",
        ur: "وعلیکم السلام! فوڈ لوپ کے بارے میں کچھ بھی پوچھیں: خوراک پوسٹ کرنا، قریبی عطیات تلاش کرنا، PFA 15% اصول، QR اور 6 ہندسوں کا پن، تصدیق یا رپورٹس۔",
        roman:
          "Walaikum Assalam! FoodLoop ke bare mein kuch bhi poochein: surplus post karna, qareebi khana dhoondna, 15% PFA rule, QR + 6-digit PIN handover, verification ya reports.",
      }),
      actions: localizedActions(lang, ["new_listing", "discover", "help"]),
    };
  }

  // 14. Helpful fallback
  return {
    intent: "fallback",
    language: lang,
    isSafetyRefusal: false,
    text: pickText(lang, {
      en: "I can help with FoodLoop workflows: listing surplus food, NGO discovery & hold limits (3 holds / 5 open), the 15% PFA shelf-life rule, QR + 6-digit PIN driver handovers, PFA/PCC/NACTA onboarding, disputes, Schedule I/II CSV exports, and PECA privacy. Try one of the quick buttons below!",
      ur: "میں فوڈ لوپ کے ان موضوعات میں مدد کر سکتا ہوں: خوراک پوسٹ کرنا، قریبی تلاش اور ہولڈ حدود (3 ہولڈز / 5 کھلی بکنگز)، PFA 15% اصول، QR اور 6 ہندسوں کا پن، تصدیق، تنازعات، رپورٹس اور PECA پرائیویسی۔ نیچے دیے گئے بٹن آزمائیں!",
      roman:
        "Main in FoodLoop topics mein madad kar sakta hoon: surplus list karna, NGO discovery aur hold limits (3 holds / 5 open), 15% PFA rule, QR + 6-digit PIN handover, PFA/PCC/NACTA verification, disputes, Schedule I/II CSV exports aur PECA privacy.",
    }),
    actions: localizedActions(lang, ["help", "discover", "new_listing"]),
  };
}
