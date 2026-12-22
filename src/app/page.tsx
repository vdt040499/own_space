import { messages } from "@/messages/vi";

export default function HomePage() {
  return (
    <main id="main" className="p-6">
      <h1 className="font-heading text-4xl">{messages.siteName}</h1>
    </main>
  );
}
