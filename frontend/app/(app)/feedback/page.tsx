import type { Metadata } from "next";
import { FeedbackForm } from "@/components/feedback/feedback-form";
import { FEEDBACK_WHATSAPP_DISPLAY } from "@/lib/config";

export const metadata: Metadata = {
  title: "Complaints & commendations",
  description: "Report a problem or tell us what you like. Your message goes straight to WhatsApp.",
};

export default function FeedbackPage() {
  return (
    <div className="mx-auto max-w-xl">
      <h1 className="text-2xl font-bold tracking-[-0.02em] text-[var(--text-primary)] text-balance">
        Complaints &amp; commendations
      </h1>
      <p className="mt-2 text-sm leading-relaxed text-[var(--text-secondary)]">
        Something not working, or something you love? Write it below and tap send. WhatsApp opens with your
        message ready, addressed to <span className="tabular font-semibold">{FEEDBACK_WHATSAPP_DISPLAY}</span>.
      </p>
      <FeedbackForm />
    </div>
  );
}
