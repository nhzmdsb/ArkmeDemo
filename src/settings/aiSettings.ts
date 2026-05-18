export type AiSettings = {
  enabled: boolean;
  baseUrl: string;
  apiKey: string;
  model: string;
  recognitionMode: "automatic" | "manual";
};

const storageKey = "arkme-demo.ai-settings";
export const ARRANGEMENT_CANDIDATE_CONFIDENCE_THRESHOLD = 0.7;

export const defaultAiSettings: AiSettings = {
  enabled: false,
  baseUrl: "https://api.deepseek.com",
  apiKey: "",
  model: "deepseek-v4-pro",
  recognitionMode: "automatic",
};

export function loadAiSettings(): AiSettings {
  if (typeof window === "undefined") return defaultAiSettings;

  try {
    const rawValue = window.localStorage.getItem(storageKey);
    if (!rawValue) return defaultAiSettings;
    const parsed = JSON.parse(rawValue) as Partial<AiSettings>;
    return {
      enabled: typeof parsed.enabled === "boolean" ? parsed.enabled : defaultAiSettings.enabled,
      baseUrl:
        typeof parsed.baseUrl === "string" && parsed.baseUrl.trim()
          ? parsed.baseUrl.trim()
          : defaultAiSettings.baseUrl,
      apiKey: typeof parsed.apiKey === "string" ? parsed.apiKey : defaultAiSettings.apiKey,
      model:
        typeof parsed.model === "string" && parsed.model.trim()
          ? parsed.model.trim()
          : defaultAiSettings.model,
      recognitionMode:
        parsed.recognitionMode === "manual" || parsed.recognitionMode === "automatic"
          ? parsed.recognitionMode
          : defaultAiSettings.recognitionMode,
    };
  } catch {
    return defaultAiSettings;
  }
}

export function saveAiSettings(settings: AiSettings) {
  if (typeof window === "undefined") return;

  try {
    window.localStorage.setItem(storageKey, JSON.stringify(settings));
  } catch {
    // Ignore storage failures in restricted browsers.
  }
}

export function hasUsableAiSettings(settings: AiSettings) {
  return Boolean(
    settings.enabled &&
      settings.baseUrl.trim() &&
      settings.apiKey.trim() &&
      settings.model.trim()
  );
}
