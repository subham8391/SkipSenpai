// Decides what a skip button in the player skips: "intro", "recap", "credits" or "preview".
// Kept free of page access so it can be unit tested.

(() => {
  // Order matters: "générique de fin" (credits) must be tried before "générique" (intro).
  const KINDS = [
    ["preview", /preview|vorschau|aperçu|avance|prévia|anteprima|превью|анонс/i],
    ["recap", /recap|rückblick|résumé|resumen|resumo|riassunto|riepilogo|пересказ|özet/i],
    [
      "credits",
      /credits?\b|\bending\b|outro|abspann|crédit|générique de fin|titoli di coda|sigla finale|encerramento|титры|\bskip\s+(the\s+)?ed\b/i,
    ],
    [
      "intro",
      /intro|\bopening\b|vorspann|générique|apertura|abertura|\bsigla\b|вступлени|заставк|опенинг|\bskip\s+(the\s+)?op\b/i,
    ],
  ];

  // label: the button's text. hasSkipIcon: it carries Crunchyroll's own skip icon, which is the
  // same in every language. progress: how far into the video we are, from 0 to 1 (or null).
  function classifySkip(label, hasSkipIcon, progress) {
    const text = (label || "").replace(/\s+/g, " ").trim();
    if (text.length > 60) return null; // a big wrapper, not a button
    if (!hasSkipIcon && !/\bskip\b/i.test(text)) return null;
    const match = KINDS.find(([, re]) => re.test(text));
    if (match) return match[0];
    // A language we have no words for: an early skip button is the intro, a late one the credits.
    if (!hasSkipIcon || progress == null) return null;
    return progress < 0.5 ? "intro" : "credits";
  }

  globalThis.SkipSenpaiRules = { classifySkip };
})();
