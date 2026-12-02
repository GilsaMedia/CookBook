/** A WhatsApp link that opens a chat picker with `text` ready to send. */
export const whatsappLink = (text: string) =>
  `https://wa.me/?text=${encodeURIComponent(text.slice(0, 3_500))}`;
