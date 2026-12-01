// â”€â”€ AI Model Definitions â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

export interface AIModel {
  id: string;
  name: string;
  provider: "openai" | "google" | "anthropic" | "groq" | "mock";
  description: string;
  badge?: string;
  badgeColor?: string;
  requiresKey?: boolean;
}

export const AI_MODELS: AIModel[] = [
  {
    id: "groq-gpt-oss-120b",
    name: "GPT-OSS 120B (Groq)",
    provider: "groq",
    description: "Gratis via Groq, cerdas untuk analisis data",
    badge: "Free",
    badgeColor: "bg-green-100 text-green-700",
    requiresKey: false,
  },
  {
    id: "groq-gpt-oss-20b",
    name: "GPT-OSS 20B (Groq)",
    provider: "groq",
    description: "Gratis via Groq, sangat cepat",
    badge: "Free",
    badgeColor: "bg-green-100 text-green-700",
    requiresKey: false,
  },
  {
    id: "mock",
    name: "SMRT Mock AI",
    provider: "mock",
    description: "Simulasi lokal, tidak butuh API key",
    badge: "Free",
    badgeColor: "bg-green-100 text-green-700",
    requiresKey: false,
  },
  {
    id: "gpt-4o",
    name: "GPT-4o",
    provider: "openai",
    description: "Model terbaru OpenAI, paling cerdas",
    badge: "OpenAI",
    badgeColor: "bg-emerald-100 text-emerald-700",
    requiresKey: true,
  },
  {
    id: "gpt-4o-mini",
    name: "GPT-4o Mini",
    provider: "openai",
    description: "Lebih cepat & hemat dari GPT-4o",
    badge: "OpenAI",
    badgeColor: "bg-emerald-100 text-emerald-700",
    requiresKey: true,
  },
  {
    id: "gpt-3.5-turbo",
    name: "GPT-3.5 Turbo",
    provider: "openai",
    description: "Model cepat untuk tugas ringan",
    badge: "OpenAI",
    badgeColor: "bg-emerald-100 text-emerald-700",
    requiresKey: true,
  },
  {
    id: "gemini-2.0-flash",
    name: "Gemini 2.0 Flash",
    provider: "google",
    description: "Model Google terbaru, multimodal",
    badge: "Google",
    badgeColor: "bg-blue-100 text-blue-700",
    requiresKey: true,
  },
  {
    id: "gemini-1.5-pro",
    name: "Gemini 1.5 Pro",
    provider: "google",
    description: "Context window sangat besar (1M token)",
    badge: "Google",
    badgeColor: "bg-blue-100 text-blue-700",
    requiresKey: true,
  },
  {
    id: "claude-3-5-sonnet",
    name: "Claude 3.5 Sonnet",
    provider: "anthropic",
    description: "Terbaik untuk analisis & penulisan",
    badge: "Anthropic",
    badgeColor: "bg-orange-100 text-orange-700",
    requiresKey: true,
  },
  {
    id: "claude-3-haiku",
    name: "Claude 3 Haiku",
    provider: "anthropic",
    description: "Claude tercepat & paling ringan",
    badge: "Anthropic",
    badgeColor: "bg-orange-100 text-orange-700",
    requiresKey: true,
  },
];
