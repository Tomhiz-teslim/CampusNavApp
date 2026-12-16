// lib/legalContent.ts
// ─────────────────────────────────────────────────────────────────────────────
// CampusNav legal documents, rendered by app/legal/[doc].tsx on web + Android.
//
// These drafts describe what the CampusNav code ACTUALLY does (audited
// December 2026). They are NOT a substitute for legal advice: every document
// must be reviewed by a qualified Nigerian technology / data-protection lawyer
// before launch. Text in [SQUARE BRACKETS] is a placeholder or a decision that
// Even Tech must make — do not publish while any remain.
//
// Formatting: each paragraph is a string. A string starting with "• " renders
// as a bullet point.
// ─────────────────────────────────────────────────────────────────────────────
import {
  COMPANY,
  CONTACT,
  POLICY_EFFECTIVE_DATE,
  POLICY_VERSIONS,
  UNILAG_DISCLAIMER,
} from "./legal";
import { SUBSCRIPTION_FEE } from "./serviceShared";

export type LegalSection = { h: string; p: string[] };
export type LegalDoc = {
  id: LegalDocId;
  title: string;
  short: string; // one-line description for the hub list
  version: string;
  sections: LegalSection[];
};
export type LegalDocId =
  | "privacy"
  | "terms"
  | "community"
  | "provider"
  | "disclaimer"
  | "copyright";

const CO = COMPANY.name;
const APP = COMPANY.product;
const fee = `₦${SUBSCRIPTION_FEE.toLocaleString()}`;

const contactBlock = [
  COMPANY.legalStatus ? `${CO} — ${COMPANY.legalStatus}` : CO,
  `Address: ${COMPANY.address}`,
  `Privacy enquiries: ${CONTACT.privacyEmail}`,
  `General support: ${CONTACT.supportEmail}`,
  ...(CONTACT.dpoName ? [`Data Protection Officer: ${CONTACT.dpoName}`] : []),
];

// ═════════════════════════════════════════════════════════════════════════════
// PRIVACY POLICY
// ═════════════════════════════════════════════════════════════════════════════
const privacy: LegalDoc = {
  id: "privacy",
  title: "Privacy Policy",
  short: "What we collect, why, who sees it and your rights",
  version: POLICY_VERSIONS.privacy,
  sections: [
    {
      h: "1. About this policy",
      p: [
        `This Privacy Policy explains how ${CO} ("we", "us") collects, uses, stores and shares personal data when you use ${APP} on the web or on Android. ${CO} is the data controller for the personal data described here.`,
        `We aim to process personal data in line with the Nigeria Data Protection Act 2023 (NDPA) and guidance issued by the Nigeria Data Protection Commission (NDPC). This policy does not claim that ${APP} has been certified or approved by the NDPC.`,
        UNILAG_DISCLAIMER,
        `Last updated: ${POLICY_EFFECTIVE_DATE} (version ${POLICY_VERSIONS.privacy}).`,
      ],
    },
    {
      h: "2. Information you give us",
      p: [
        "• Account details: your full name and email address. Your password is handled by Google Firebase Authentication; we never see or store it.",
        "• Optional profile details: matriculation number, faculty, phone number and a profile picture. You can leave these blank and edit or remove them at any time from your Account page.",
        "• Google sign-in (web only): if you choose it, we receive the name and email address on your Google account.",
        "• Messages you send to friends, including replies, reactions, edits, pinned messages and read (\"seen\") status.",
        "• Friends: friend requests you send or receive, your friends list and the people you block.",
        "• Lost & Found posts: item name, category, description, where and when it was found, your phone number and an optional photo.",
        "• Campus location suggestions: the place name, description, category and coordinates you submit.",
        "• Service listings (marketplace): business name, your name, category, description, phone, WhatsApp and Instagram details, location, photos, prices, services offered, tags and opening hours.",
        "• Listing payments: payments are processed by Paystack. You enter your card, bank or USSD details on Paystack's secure page — we never see or store your full card number, PIN or banking passwords. From Paystack we receive the payment reference, amount, status, payment method type (for example card or bank transfer) and the name and email address used for the payment. Records of earlier bank-transfer payments (account name and bank you paid from, amount, note and reference) are kept as payment records.",
        "• Your university, which you choose when you create your account.",
        "• Ratings, bookmarks and recently viewed listings.",
        "• Reports you submit about content or users, and messages you send to our support team.",
        "• Records of when you accepted our Terms, Privacy Policy, Community Guidelines and (if you list a service) the Service Provider Agreement.",
      ],
    },
    {
      h: "3. Location information",
      p: [
        "With your permission, the app reads your device's precise location while it is open so it can show you on the map, give walking or driving directions, sort nearby places and support navigation features. We only request location permission while you are using the app. We do not request background location.",
        "Your device location stays on your device unless one of the following applies:",
        "• Live location sharing with your accepted friends (see section 4). Your latest position and the time it was updated are saved so that your accepted friends — and only them — can see it.",
        "• You ask for directions. The start and destination coordinates are sent to Google Maps Platform to calculate a route.",
        "• You choose \"Use my current location\" when submitting a campus location, creating a service listing or (for administrators) creating an event or place.",
        "The camera-based AR walking view and voice guidance run on your device. Camera images are not recorded, stored or uploaded.",
      ],
    },
    {
      h: "4. Live location sharing",
      p: [
        "• On while you use the app. Each time you open CampusNav, sharing with your accepted friends is switched on. You can switch it off at any time from the Friends panel or Settings; it switches back on the next time you open the app.",
        "• Only friends who have accepted your friend request can see your shared location. People you block, and people who are not your friends, cannot.",
        "• You can stop sharing at any time from the Friends panel or Settings. When you stop, your shared location is deleted immediately.",
        "• Your friends can see your most recent shared position — including after you close the app or sign out — until you switch sharing off or delete your account.",
        "• Your position is updated as you move. Only the latest position is stored; we do not keep a history of where you have been.",
        "• The \"Live\" / \"Hidden\" indicator at the top of the map always shows whether you are sharing.",
      ],
    },
    {
      h: "5. Information collected automatically",
      p: [
        "• Online status and \"last seen\" time, shown to your friends.",
        "• A push-notification token for your device, if you allow notifications, so we can alert you to messages, friend requests and campus events.",
        "• Basic technical information (such as IP address, device and browser type) that our service providers — Google Firebase, Expo and our web host — process to deliver and secure the service.",
        "• Some preferences (recent searches, preferred travel mode) are stored only on your device.",
        `${APP} does not currently use advertising or analytics trackers. [TO BE CONFIRMED BEFORE LAUNCH: update this sentence if analytics or crash-reporting tools are added.]`,
      ],
    },
    {
      h: "6. How we use your information",
      p: [
        "• To create and secure your account and keep you signed in.",
        "• To provide maps, directions, events, Lost & Found, the services marketplace, friends, chat and location sharing.",
        "• To show your name and profile picture to other signed-in users so they can find and recognise you.",
        "• To send notifications you have allowed.",
        "• To send you emails about new campus events and CampusNav updates. Email updates are on when you create an account; you can switch them off at any time in Settings → Email updates, and every email explains how.",
        "• To process and record service-listing payments, and to review and approve campus location suggestions and events.",
        "• To keep the community safe: investigating reports, removing content, suspending or banning accounts, and preventing fraud and abuse.",
        "• To respond to support requests and privacy requests.",
        "• To meet legal obligations, such as keeping payment records.",
        "We do not sell your personal data, and we do not use it for advertising.",
      ],
    },
    {
      h: "7. Legal bases",
      p: [
        "Depending on the activity, we rely on: your consent (for example live location sharing, optional profile details, notifications and email updates — you can withdraw consent at any time); the performance of our agreement with you (providing the features you sign up for); our legitimate interests in keeping the platform safe and secure; and compliance with legal obligations.",
        "[LAWYER REVIEW: confirm the lawful basis for each processing activity under section 25 of the NDPA 2023.]",
      ],
    },
    {
      h: "8. Who can see your information",
      p: [
        "• Other signed-in users: your name and profile picture (so friends can find you).",
        "• Your accepted friends: your online status, last-seen time and your live location (unless you have switched sharing off); plus the messages you exchange.",
        "• Everyone using the app: service listings (including the contact details you put in them), approved campus locations and events. Lost & Found posts, including the finder's phone number, are visible to all signed-in users.",
        `• Authorised ${CO} administrators: account records, reports, submissions and payment confirmations, only as needed to run and moderate the service.`,
        "• Service providers that host or process data for us (section 9).",
        "• Authorities, where we are legally required to disclose information or need to protect someone's safety.",
      ],
    },
    {
      h: "9. Third-party service providers",
      p: [
        "• Google Firebase (Authentication and Realtime Database) — accounts and app data. [TO BE CONFIRMED: database region shown in the Firebase console; the default instance is hosted in the United States.]",
        "• Google Maps Platform — maps, place search and directions.",
        "• Google Sign-In — optional sign-in on the web.",
        "• Cloudinary — hosting of service-listing photos.",
        "• Paystack Payments Limited — processing listing payments by card, bank transfer, USSD and bank apps. Paystack handles your payment details under its own privacy policy.",
        "• Brevo — sending CampusNav emails such as event announcements and listing reminders.",
        "• Expo (650 Industries) — push-notification delivery and app updates.",
        "• Vercel — hosting of the CampusNav website and our server functions (sending emails and confirming payments with Paystack).",
        "• WhatsApp, phone and email apps — only when you choose to open a contact link.",
        "These providers may process data outside Nigeria. Where they do, we rely on the transfer safeguards permitted by the NDPA. [LAWYER REVIEW: cross-border transfer basis under Part VIII of the NDPA 2023.]",
      ],
    },
    {
      h: "10. How long we keep information",
      p: [
        "• Account and profile data: until you delete your account.",
        "• Live location: only your latest position, and only while sharing is on (see section 4).",
        "• Chat messages: hidden 48 hours after the recipient has seen them and deleted from our database the next time the conversation is opened or by our automated clean-up job. Unseen messages remain until seen or until either account is deleted.",
        "• Lost & Found posts: until you remove them or an administrator removes them. [TO BE DECIDED: automatic expiry period, e.g. 90 days.]",
        "• Service listings: until you delete them or your account.",
        "• Payment records (online and bank-transfer): kept for as long as Nigerian tax and accounting rules require. Paystack keeps its own transaction records under its privacy policy.",
        "• Reports and moderation records: kept only as long as needed, with restricted access, to deal with repeat abuse and disputes.",
        "• Consent records: for the life of your account and [TO BE PROVIDED] afterwards, to show that consent was obtained.",
      ],
    },
    {
      h: "11. Deleting your account",
      p: [
        "You can delete your account at any time from Settings → Delete Account on the web or in the Android app. We will ask you to confirm and to re-enter your password (or re-confirm your Google account).",
        "When you delete your account we remove your profile, profile picture, friends, friend requests, blocks, shared location, presence, unread counts, bookmarks, recently viewed items, ratings, Lost & Found posts, pending location suggestions, service listings and your conversations with your friends, and then delete your sign-in account.",
        "Some records are kept where we have a legal or safety reason, with restricted access: payment confirmation records (for accounting), reports made by or about you and moderation records (to prevent repeat abuse), and consent records. Where possible these are separated from your name.",
        "Photos uploaded to Cloudinary for service listings are removed by our clean-up process. [TO BE CONFIRMED: deploy the server clean-up function described in the launch notes.]",
      ],
    },
    {
      h: "12. Your rights under the NDPA 2023",
      p: [
        "Subject to the NDPA, you have the right to:",
        "• be informed about how your data is used (this policy);",
        "• access the personal data we hold about you — contact us and we will send you a copy;",
        "• correct inaccurate data — most details can be edited on your Account page;",
        "• have your data deleted;",
        "• restrict or object to certain processing;",
        "• withdraw consent at any time, without affecting earlier processing;",
        "• receive your data in a commonly used format (data portability);",
        "• complain to the Nigeria Data Protection Commission (NDPC).",
        `To make a request, email ${CONTACT.privacyEmail} from the address on your account, or use Help & Support → Privacy request. We may need to verify your identity. We will respond without undue delay and within the period required by the NDPA.`,
      ],
    },
    {
      h: "13. Security",
      p: [
        "We use Firebase Authentication and server-enforced database security rules so that, for example, only you and your accepted friends can read your shared location, only conversation participants can read messages, and only authorised administrators can perform administrative actions. Data is encrypted in transit.",
        "No system is perfectly secure. Keep your password private and tell us immediately if you suspect unauthorised access to your account.",
      ],
    },
    {
      h: "14. Personal data breaches",
      p: [
        "If we become aware of a breach that is likely to put your rights at risk, we will contain it, investigate, notify the NDPC within the period required by the NDPA (72 hours after becoming aware, where notification is required) and inform affected users without undue delay where the breach is likely to result in a high risk, explaining what happened and what you can do.",
        "[LAWYER REVIEW: confirm notification duties under section 40 of the NDPA 2023 and any NDPC guidance.]",
      ],
    },
    {
      h: "15. Children",
      p: [
        `${APP} is intended for university students, staff and visitors. You must be at least 18 years old, or have the consent of a parent or guardian, to create an account. If we learn that we hold data about a child without appropriate consent, we will delete it.`,
        "[LAWYER REVIEW: confirm the age threshold and parental-consent mechanism required by section 31 of the NDPA 2023.]",
      ],
    },
    {
      h: "16. Changes to this policy",
      p: [
        "If we change this policy materially, we will update the version and date above and ask you to review and accept the new version the next time you open the app.",
      ],
    },
    { h: "17. Contact us", p: contactBlock },
  ],
};
// ═════════════════════════════════════════════════════════════════════════════
// TERMS AND CONDITIONS
// ═════════════════════════════════════════════════════════════════════════════
const terms: LegalDoc = {
  id: "terms",
  title: "Terms and Conditions",
  short: "The rules for using CampusNav",
  version: POLICY_VERSIONS.terms,
  sections: [
    {
      h: "1. Acceptance of these terms",
      p: [
        `These Terms govern your use of ${APP} on the web and on Android, provided by ${CO}. By creating an account or using ${APP} you agree to these Terms, our Privacy Policy and our Community Guidelines. If you do not agree, do not use ${APP}.`,
        `Last updated: ${POLICY_EFFECTIVE_DATE} (version ${POLICY_VERSIONS.terms}).`,
      ],
    },
    { h: "2. Independence from the University of Lagos", p: [UNILAG_DISCLAIMER] },
    {
      h: "3. Eligibility and registration",
      p: [
        "• You must be at least 18 years old, or have the consent of a parent or guardian. [LAWYER REVIEW]",
        "• You must give accurate information and keep it up to date.",
        "• One person, one account. You may not create an account for someone else or on behalf of a business you are not authorised to represent.",
        "• Guests can view some public information without an account.",
      ],
    },
    {
      h: "4. Account security",
      p: [
        "You are responsible for activity on your account. Keep your password confidential, sign out on shared devices and contact us immediately if you suspect unauthorised use.",
      ],
    },
    {
      h: "5. Your responsibilities",
      p: [
        "You agree to use CampusNav lawfully, respectfully and in line with the Community Guidelines, and to obey University of Lagos regulations and security instructions while on campus.",
      ],
    },
    {
      h: "6. Prohibited activities",
      p: [
        "You must not:",
        "• create fake accounts or impersonate any person, organisation or university office;",
        "• harass, bully, threaten, stalk or sexually harass anyone, or send abusive messages;",
        "• use location sharing or any other feature to track someone without their knowledge;",
        "• post hateful, violent, sexually explicit, false or misleading content;",
        "• share someone else's personal information without permission;",
        "• run scams, fraud, fake listings or misleading advertisements;",
        "• send spam or unsolicited promotions;",
        "• upload content you do not have the right to share;",
        "• interfere with, scrape, reverse-engineer or attempt to bypass the security of the service, or access data you are not authorised to access;",
        "• use the service for anything unlawful.",
      ],
    },
    {
      h: "7. Your content",
      p: [
        "You keep ownership of the content you post (messages, photos, listings, Lost & Found posts, location suggestions). You grant us a non-exclusive, royalty-free licence to host, display and distribute it within CampusNav for as long as it is on the service, so we can operate the features you use.",
        "You confirm that you have the right to post it and that it does not break these Terms or the law. We may remove content that does.",
      ],
    },
    {
      h: "8. Our role as a platform",
      p: [
        `${APP} connects students, staff, visitors and service providers. We do not create, check or guarantee most user content, and we are not a party to arrangements between users. We moderate content reported to us but cannot review everything in advance.`,
      ],
    },
    {
      h: "9. Services marketplace",
      p: [
        "Service providers must accept the Service Provider Agreement before publishing a listing. CampusNav does not guarantee the quality, safety, legality or availability of any service or the identity of any provider, and is not responsible for transactions between users and providers. A \"verified\" label, where shown, only means we have carried out the limited checks described in the Service Provider Agreement.",
        "Report suspicious providers through the listing's Report option or Help & Support.",
      ],
    },
    {
      h: "10. Third-party services",
      p: [
        "CampusNav uses services such as Google Maps, Firebase, Cloudinary, Paystack, Expo and WhatsApp. Your use of those services may also be governed by their own terms (for example the Google Maps / Google Earth Additional Terms of Service and Google Privacy Policy). We are not responsible for third-party services.",
      ],
    },
    {
      h: "11. Location and navigation",
      p: [
        "Maps, routes, building information and GPS positions may be inaccurate, incomplete or out of date. CampusNav is not an emergency service. Always use your own judgement, follow university security instructions and do not enter restricted or unsafe areas because the app suggests a route. See the Location & Navigation Disclaimer.",
      ],
    },
    {
      h: "12. Suspension and termination",
      p: [
        "We may remove content, restrict features, suspend or permanently ban an account that breaks these Terms or the Community Guidelines, or where needed to protect users or comply with the law. Where appropriate we will tell you why. You can stop using CampusNav and delete your account at any time.",
        "To appeal a moderation decision, contact us through Help & Support.",
      ],
    },
    {
      h: "13. Intellectual property",
      p: [
        `The CampusNav name, logo, software and design belong to ${CO} or its licensors. You may not copy, modify, distribute or create derivative works from them without permission. Map data is provided by Google and its licensors and is subject to their terms.`,
      ],
    },
    {
      h: "14. Disclaimers and limitation of liability",
      p: [
        "CampusNav is provided \"as is\" and \"as available\". To the extent permitted by Nigerian law, including the Federal Competition and Consumer Protection Act 2018, we do not give any warranty that the service will be uninterrupted, error-free or accurate, and we are not liable for indirect or consequential loss, or for loss caused by other users, service providers, third-party services or your reliance on navigation information.",
        "Nothing in these Terms excludes or limits any liability or consumer right that cannot be excluded or limited under Nigerian law.",
        "[LAWYER REVIEW: confirm enforceability and any liability cap.]",
      ],
    },
    {
      h: "15. Disputes and governing law",
      p: [
        "These Terms are governed by the laws of the Federal Republic of Nigeria. If you have a complaint, please contact us first so we can try to resolve it informally. [LAWYER REVIEW: dispute-resolution process and jurisdiction, e.g. the courts of Lagos State.]",
      ],
    },
    {
      h: "16. Changes to these Terms",
      p: [
        "We may update these Terms. If a change is material, we will ask you to review and accept the new version in the app before you continue using it.",
      ],
    },
    { h: "17. Contact", p: contactBlock },
  ],
};

// ═════════════════════════════════════════════════════════════════════════════
// COMMUNITY GUIDELINES
// ═════════════════════════════════════════════════════════════════════════════
const community: LegalDoc = {
  id: "community",
  title: "Community Guidelines",
  short: "How we keep CampusNav safe and respectful",
  version: POLICY_VERSIONS.community,
  sections: [
    {
      h: "Be respectful",
      p: [
        "CampusNav is for the whole campus community. Treat people the way you would want to be treated, online and in person.",
      ],
    },
    {
      h: "Not allowed on CampusNav",
      p: [
        "• Bullying or harassment, including repeated unwanted messages.",
        "• Threats of violence or encouraging harm.",
        "• Sexual harassment or unwanted sexual content.",
        "• Hate-based abuse targeting anyone's ethnicity, religion, gender, disability or any other characteristic.",
        "• Impersonating another person, a student body or a university office.",
        "• Scams, fraud, fake service listings or misleading advertisements.",
        "• Sharing someone's private information (phone number, location, photos, documents) without permission.",
        "• Tracking or monitoring someone through location sharing without their knowledge.",
        "• Spam and unsolicited promotion.",
        "• Abusive messages.",
        "• Malicious, false or misleading content, including fake events and fake Lost & Found posts.",
      ],
    },
    {
      h: "Location sharing etiquette",
      p: [
        "Only share your location with people you trust. Never pressure someone into sharing theirs. If someone makes you feel unsafe, stop sharing, block them and report them.",
      ],
    },
    {
      h: "How to report",
      p: [
        "• A user or message: open the chat, tap the menu, then Report or Block. You can also report from Manage Friends.",
        "• A service listing: open the listing and tap \"Report this listing\".",
        "• A Lost & Found post or event: tap Report on the post.",
        "• An incorrect campus location: tap \"Report incorrect location\" on the place card.",
        "• Anything else: Help & Support.",
        "Reports are confidential. The reported person is not told who reported them.",
      ],
    },
    {
      h: "What happens next",
      p: [
        "Our moderators review reports and may dismiss the report, remove content, issue a warning, suspend an account temporarily or ban it permanently. Serious or repeated violations lead to a ban. If someone is in immediate danger, contact campus security or the emergency services — do not rely on a report in the app.",
      ],
    },
  ],
};

// ═════════════════════════════════════════════════════════════════════════════
// SERVICE PROVIDER AGREEMENT
// ═════════════════════════════════════════════════════════════════════════════
const provider: LegalDoc = {
  id: "provider",
  title: "Service Provider Agreement",
  short: "Rules for advertising services in the marketplace",
  version: POLICY_VERSIONS.serviceProvider,
  sections: [
    {
      h: "1. About this agreement",
      p: [
        `This agreement applies to anyone who publishes a service listing on ${APP} ("you", "provider"). It forms part of our Terms and Conditions. You must accept it before your listing is published.`,
        `Version ${POLICY_VERSIONS.serviceProvider}. Last updated: ${POLICY_EFFECTIVE_DATE}.`,
      ],
    },
    {
      h: "2. Requirements for listing",
      p: [
        "• You must have a CampusNav account in good standing.",
        "• You must be legally able to offer the service and hold any licence or permission it requires, including any permission needed to trade on university premises.",
        "• Each listing must describe one real business or service that you own or are authorised to represent.",
        "• At least one working contact method (phone or WhatsApp) is required.",
      ],
    },
    {
      h: "3. Accurate information",
      p: [
        "Your business name, description, prices, opening hours, location, photos and contact details must be accurate and kept up to date. Photos must show your actual products or premises and must be yours or used with permission.",
      ],
    },
    {
      h: "4. Your responsibilities",
      p: [
        "• Deliver services as described and honour advertised prices.",
        "• Treat customers respectfully and handle their personal data lawfully, only for the purpose they gave it to you.",
        "• Respond to complaints and resolve disputes with customers in good faith.",
        "• Comply with all applicable laws, including consumer protection law.",
      ],
    },
    {
      h: "5. Prohibited services",
      p: [
        "• Anything illegal, including drugs, weapons, stolen or counterfeit goods.",
        "• Academic dishonesty, such as writing assignments, projects or exams for others to submit, or selling exam questions.",
        "• Adult or sexual services.",
        "• Gambling, betting, investment, \"doubling\" or pyramid schemes, and loans or financial services without the required licence.",
        "• Selling or trading personal data, accounts or identity documents.",
        "• Anything that breaches university regulations or our Community Guidelines.",
      ],
    },
    {
      h: "6. Fraud and misleading advertising",
      p: [
        "Fake listings, bait pricing, fake reviews or ratings, impersonating another business and requesting advance payment for services you do not intend to provide are strictly prohibited and will lead to removal and a permanent ban. We may share information with law-enforcement authorities where fraud is suspected.",
      ],
    },
    {
      h: "7. Listing fees",
      p: [
        `• A listing is shown to students once it has been paid for.`,
        `• Your first payment from an account gives 60 days (30 days plus a free bonus month). After that, keeping a listing active costs ${fee} for each 30-day period.`,
        "• Listings created before this change keep any free trial they already had.",
        "• Fees are paid online through Paystack by card, bank transfer, USSD or bank app. Your listing is activated or extended automatically as soon as Paystack confirms the payment. Paystack may charge its own processing fee, which is included in the price shown.",
        "• You can pay before your current period (including the free trial) ends. The new 30 days are added on top of the time you have left, so you do not lose any days.",
        "• Listings are not renewed automatically and your card is never charged without you paying. When a period ends, the listing stops being shown until you pay for the next period.",
        "• Your payment reference is shown after payment and in your listing's payment record. Keep it if you need to contact us about a payment.",
        "[TO BE PROVIDED: any receipts / invoicing arrangements.]",
      ],
    },
    {
      h: "8. Refunds",
      p: [
        "• If you were charged twice for the same listing, or you paid but your listing could not be shown because of a fault on our side, contact us with your payment reference and we will refund you or add the missing time to your listing.",
        "• Fees are not refunded for a listing removed because it breached this agreement.",
        "• Nothing in this section limits your rights under the Federal Competition and Consumer Protection Act 2018.",
      ],
    },
    {
      h: "9. Complaints and disputes",
      p: [
        "Customers can report a listing from the listing page. We may contact you to investigate. Disputes about the service itself are between you and the customer, but we may remove listings or suspend providers that receive credible complaints of fraud, unsafe practices or repeated poor conduct.",
      ],
    },
    {
      h: "10. Suspension and removal",
      p: [
        "We may hide, remove or refuse any listing, or suspend or ban a provider, that breaks this agreement, our Terms or the Community Guidelines, or that we reasonably believe puts users at risk.",
      ],
    },
    {
      h: "11. CampusNav's role",
      p: [
        `${APP} is a platform that connects users and providers. We do not employ providers, do not take part in transactions, and do not automatically verify, endorse or guarantee every provider, service or transaction. Users should take normal precautions before paying for any service.`,
      ],
    },
  ],
};

// ═════════════════════════════════════════════════════════════════════════════
// LOCATION AND NAVIGATION DISCLAIMER
// ═════════════════════════════════════════════════════════════════════════════
const disclaimer: LegalDoc = {
  id: "disclaimer",
  title: "Location & Navigation Disclaimer",
  short: "Please read before relying on directions",
  version: POLICY_VERSIONS.terms,
  sections: [
    {
      h: "Use directions with care",
      p: [
        "• Routes, building names and campus locations may be inaccurate, incomplete or out of date.",
        "• GPS positions are not always precise, especially between tall buildings, indoors or under trees.",
        "• Roads, paths, gates and buildings may be closed, under construction or temporarily inaccessible.",
        "• Always use your own judgement and pay attention to your surroundings, especially when walking near traffic.",
        "• Obey University of Lagos security personnel, signage and instructions at all times.",
        "• Do not enter restricted, private or unsafe areas just because the app shows a route through them.",
      ],
    },
    {
      h: "Not an emergency service",
      p: [
        "CampusNav is not an emergency response service and does not contact security or emergency services for you. In an emergency, contact campus security or the national emergency number directly. Emergency contact details shown in the app are provided for convenience and may change; please verify them.",
      ],
    },
    {
      h: "Help us improve",
      p: [
        "If a location is wrong, tap \"Report incorrect location\" on the place card, or suggest a new place with Submit a Location.",
      ],
    },
    { h: "Independence", p: [UNILAG_DISCLAIMER] },
  ],
};

// ═════════════════════════════════════════════════════════════════════════════
// COPYRIGHT AND CONTENT POLICY
// ═════════════════════════════════════════════════════════════════════════════
const copyright: LegalDoc = {
  id: "copyright",
  title: "Copyright & Content Policy",
  short: "Ownership, uploads and takedown requests",
  version: POLICY_VERSIONS.terms,
  sections: [
    {
      h: "1. CampusNav's software and branding",
      p: [
        `The CampusNav name, logos, app design and software are owned by ${CO} or its licensors and are protected by the Copyright Act 2022 and other intellectual-property laws. You may not copy, modify, redistribute or reuse them without written permission.`,
        "CampusNav does not use University of Lagos logos or crests in a way that suggests endorsement. Photographs of campus buildings are used for identification only.",
      ],
    },
    {
      h: "2. Your content",
      p: [
        "You own the photos, text and other material you upload. By uploading, you confirm that you created it or have permission to use it, and you grant us the limited licence described in our Terms so we can display it in CampusNav.",
      ],
    },
    {
      h: "3. Photographs and uploaded materials",
      p: [
        "• Only upload photos you took yourself or have permission to use.",
        "• Do not upload photos of other people in a way that invades their privacy, or that shows them without consent where consent is needed.",
        "• Do not upload copyrighted material such as book scans, past-question papers you do not own, logos, music or film content.",
      ],
    },
    {
      h: "4. Maps and third-party data",
      p: [
        "Maps, imagery and directions are provided by Google Maps Platform and remain the property of Google and its licensors. Google attribution is always shown on the map. CampusNav does not copy, cache or redistribute Google map data outside what Google's terms allow, and users must not scrape or extract it.",
      ],
    },
    {
      h: "5. Reporting copyright infringement",
      p: [
        `If you believe content on CampusNav infringes your copyright, send a notice to ${CONTACT.copyrightEmail} (or Help & Support → Copyright complaint) including:`,
        "• your name and contact details;",
        "• a description of the copyrighted work;",
        "• where the content appears in CampusNav (screenshot or description);",
        "• a statement that you believe in good faith that the use is not authorised; and",
        "• a statement that the information in your notice is accurate and that you are the owner or authorised to act for the owner.",
        "[LAWYER REVIEW: align this procedure with the notice-and-takedown provisions of the Copyright Act 2022.]",
      ],
    },
    {
      h: "6. Removal and repeat infringers",
      p: [
        "We will review valid notices promptly and may remove or disable access to the content and inform the person who posted it, who may respond with a counter-notice. Accounts that repeatedly infringe will be suspended or banned.",
      ],
    },
    {
      h: "7. Other intellectual-property complaints",
      p: [
        "Trademark or other intellectual-property complaints (for example a listing using your business name) can be sent to the same address.",
      ],
    },
  ],
};

// Internal drafting notes in [SQUARE BRACKETS] (lawyer review, things to
// confirm or decide) are never shown to users. Sections left empty are dropped.
const NOTE_RE = /\s*\[(?:LAWYER REVIEW|TO BE [A-Z ]+)[^\]]*\]\.?/g;
function clean(doc: LegalDoc): LegalDoc {
  return {
    ...doc,
    sections: doc.sections
      .map((s) => ({ ...s, p: s.p.map((x) => x.replace(NOTE_RE, "").trim()).filter(Boolean) }))
      .filter((s) => s.p.length > 0),
  };
}

export const LEGAL_DOCS: Record<LegalDocId, LegalDoc> = {
  privacy: clean(privacy),
  terms: clean(terms),
  community: clean(community),
  provider: clean(provider),
  disclaimer: clean(disclaimer),
  copyright: clean(copyright),
};

export const LEGAL_DOC_ORDER: LegalDocId[] = [
  "privacy",
  "terms",
  "community",
  "provider",
  "disclaimer",
  "copyright",
];