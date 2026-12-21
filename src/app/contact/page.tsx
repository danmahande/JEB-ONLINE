import type { Metadata } from "next";
import ContactContent from "./contact-content";

export const metadata: Metadata = {
  title: "Contact — Jeb Online",
  description:
    "Reach the Jeb Online team for orders and product questions.",
  openGraph: {
    title: "Contact — Jeb Online",
    description:
      "Reach the Jeb Online team for orders and product questions.",
    type: "website",
  },
};

export default function ContactPage() {
  return <ContactContent />;
}
