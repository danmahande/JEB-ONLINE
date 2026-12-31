import { CONTACT_PHONE, CONTACT_WHATSAPP } from "@/lib/site-config";

/* The floating help pill — bottom right, one tap from a human. Rendered
   ONLY when the owner has configured a WhatsApp number (wa.me link) or a
   phone number (tel: link); with neither set it renders nothing at all —
   no fake number is ever shown. Icon only on phones, icon + "Chat with
   us" from sm. Forest fill, white icon, white focus ring (the .ms-tap
   after-element extends the hit area to 44px). */

export default function HelpPill({
  /* True while the cart bar is docked at the bottom (shop view): the
     pill lifts above it and never covers the Checkout button. */
  raised = false,
}: {
  raised?: boolean;
}) {
  if (CONTACT_WHATSAPP) {
    const digits = CONTACT_WHATSAPP.replace(/[^\d]/g, "");
    return (
      <a
        href={`https://wa.me/${digits}`}
        target="_blank"
        rel="noopener noreferrer"
        aria-label="Chat with us on WhatsApp"
        className={`ms-help-pill ms-tap fixed right-3 z-30 flex h-12 items-center gap-2 rounded-full bg-forest-deep px-4 text-[15px] font-semibold text-white shadow-[0_8px_24px_-8px_rgba(11,46,28,0.5)] transition-colors hover:bg-ink-soft focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white ${
          raised ? "bottom-[118px]" : "bottom-4"
        }`}
      >
        <svg
          width="20"
          height="20"
          viewBox="0 0 24 24"
          fill="currentColor"
          aria-hidden="true"
        >
          <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.297-.347.446-.52.149-.174.198-.298.297-.497.1-.198.05-.371-.025-.52-.074-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 0 1-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 0 1-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 0 1 2.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0 0 12.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 0 0 5.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 0 0-3.48-8.413Z" />
        </svg>
        <span className="hidden sm:inline">Chat with us</span>
      </a>
    );
  }
  if (CONTACT_PHONE) {
    return (
      <a
        href={`tel:${CONTACT_PHONE.replace(/[^\d+]/g, "")}`}
        aria-label={`Call us on ${CONTACT_PHONE}`}
        className={`ms-help-pill ms-tap fixed right-3 z-30 flex h-12 items-center gap-2 rounded-full bg-forest-deep px-4 text-[15px] font-semibold text-white shadow-[0_8px_24px_-8px_rgba(11,46,28,0.5)] transition-colors hover:bg-ink-soft focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white ${
          raised ? "bottom-[118px]" : "bottom-4"
        }`}
      >
        <svg
          width="20"
          height="20"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z" />
        </svg>
        <span className="hidden sm:inline">Call us</span>
      </a>
    );
  }
  return null;
}
