export const SMTP_PROVIDERS = ["resend", "postmark"] as const;
export type SmtpProvider = (typeof SMTP_PROVIDERS)[number];

/** Canonical travel & tour email categories. */
export const EMAIL_CATEGORIES = [
  "otp_security",
  "booking_payment",
  "visa_documents",
  "trip_concierge",
  "post_trip",
  "marketing",
  "internal_ops",
] as const;

export type EmailCategory = (typeof EMAIL_CATEGORIES)[number];

/** Legacy category aliases used by earlier SMTP routing. */
export const LEGACY_EMAIL_CATEGORY_MAP = {
  otp: "otp_security",
  transactional: "booking_payment",
} as const;

export type LegacyEmailCategory = keyof typeof LEGACY_EMAIL_CATEGORY_MAP;

/** Accepts canonical categories plus legacy aliases. */
export type EmailCategoryInput = EmailCategory | LegacyEmailCategory;

export type EmailCategoryRoute = {
  /** Explicit provider assignment — every category must choose Resend or Postmark. */
  provider: SmtpProvider;
  fromEmail: string;
  fromName: string;
  replyTo: string;
};

export type EmailCategoryRouting = Record<EmailCategory, EmailCategoryRoute>;

export type SmtpProviderSettings = {
  enabled: boolean;
  fromEmail: string;
  fromName: string;
  replyTo: string;
  /** Postmark message stream (ignored for Resend). */
  messageStream: string;
  apiKeyConfigured: boolean;
  maskedApiKey: string | null;
  lastTestAt: string | null;
  lastTestOk: boolean | null;
  lastTestMessage: string | null;
};

export type SmtpSettings = {
  resend: SmtpProviderSettings;
  postmark: SmtpProviderSettings;
  fallbackEnabled: boolean;
  categories: EmailCategoryRouting;
  updatedAt: string | null;
};

export const EMAIL_CATEGORY_META: Record<
  EmailCategory,
  { label: string; description: string; shortLabel: string }
> = {
  otp_security: {
    label: "Authentication & Security",
    shortLabel: "Auth & OTP",
    description: "OTPs, login verification, password resets, security alerts.",
  },
  booking_payment: {
    label: "Booking & Payment Lifecycle",
    shortLabel: "Booking",
    description: "Booking confirmations, e-tickets/vouchers, invoices, refunds.",
  },
  visa_documents: {
    label: "Visa & Document Processing",
    shortLabel: "Visa",
    description: "Document upload confirmations, missing/blurry alerts, e-Visa approvals.",
  },
  trip_concierge: {
    label: "Pre-Trip & On-Trip Concierge",
    shortLabel: "Concierge",
    description: "Pickup reminders, driver/guide details, weather/schedule advisories.",
  },
  post_trip: {
    label: "Post-Trip & Retention",
    shortLabel: "Post-trip",
    description: "Review requests and destination cross-sell recommendations.",
  },
  marketing: {
    label: "Promotional & Marketing",
    shortLabel: "Marketing",
    description: "Seasonal deals, abandoned cart reminders, newsletters.",
  },
  internal_ops: {
    label: "Internal / Admin & Supplier Alerts",
    shortLabel: "Internal",
    description: "New booking alerts, urgent visa notices, supplier manifests.",
  },
};

/** Sensible first-time assignments — every category is explicit (no global default). */
export function createDefaultCategoryRouting(): EmailCategoryRouting {
  const blank = (provider: SmtpProvider): EmailCategoryRoute => ({
    provider,
    fromEmail: "",
    fromName: "",
    replyTo: "",
  });
  return {
    otp_security: blank("postmark"),
    booking_payment: blank("resend"),
    visa_documents: blank("resend"),
    trip_concierge: blank("resend"),
    post_trip: blank("resend"),
    marketing: blank("postmark"),
    internal_ops: blank("resend"),
  };
}

export const DEFAULT_SMTP_PROVIDER_SETTINGS: SmtpProviderSettings = {
  enabled: false,
  fromEmail: "",
  fromName: "",
  replyTo: "",
  messageStream: "outbound",
  apiKeyConfigured: false,
  maskedApiKey: null,
  lastTestAt: null,
  lastTestOk: null,
  lastTestMessage: null,
};

export const DEFAULT_SMTP_SETTINGS: SmtpSettings = {
  resend: { ...DEFAULT_SMTP_PROVIDER_SETTINGS },
  postmark: { ...DEFAULT_SMTP_PROVIDER_SETTINGS, messageStream: "outbound" },
  fallbackEnabled: true,
  categories: createDefaultCategoryRouting(),
  updatedAt: null,
};

export function isSmtpProvider(value: string): value is SmtpProvider {
  return (SMTP_PROVIDERS as readonly string[]).includes(value);
}

export function isEmailCategory(value: string): value is EmailCategory {
  return (EMAIL_CATEGORIES as readonly string[]).includes(value);
}

export function normalizeEmailCategory(input: string): EmailCategory | null {
  if (isEmailCategory(input)) return input;
  if (input in LEGACY_EMAIL_CATEGORY_MAP) {
    return LEGACY_EMAIL_CATEGORY_MAP[input as LegacyEmailCategory];
  }
  return null;
}

export function smtpProviderLabel(provider: SmtpProvider | "none"): string {
  switch (provider) {
    case "resend":
      return "Resend";
    case "postmark":
      return "Postmark";
    default:
      return "Not assigned";
  }
}

export function resolveCategoryProvider(
  categories: EmailCategoryRouting,
  category: EmailCategory,
): SmtpProvider {
  const assignment = categories[category]?.provider;
  return isSmtpProvider(assignment) ? assignment : "resend";
}

export function otherSmtpProvider(provider: SmtpProvider): SmtpProvider {
  return provider === "resend" ? "postmark" : "resend";
}

export function categoriesUsingProvider(
  categories: EmailCategoryRouting,
  provider: SmtpProvider,
): EmailCategory[] {
  return EMAIL_CATEGORIES.filter(
    (category) => resolveCategoryProvider(categories, category) === provider,
  );
}
