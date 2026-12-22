function normalizeKeywords(keywords = []) {
  return keywords
    .map((keyword) => String(keyword).trim().toLocaleLowerCase())
    .filter(Boolean);
}

export function matchesAlert(preference, solicitation) {
  const searchableText = [
    solicitation.title,
    solicitation.scope,
    solicitation.extractedText,
  ]
    .filter(Boolean)
    .join(" ")
    .toLocaleLowerCase();

  const commodityCodes = new Set(solicitation.commodityCodes ?? []);
  const hasCommodityMatch = (preference.commodityCodes ?? []).some((code) =>
    commodityCodes.has(code),
  );
  const includeKeywords = normalizeKeywords(preference.includeKeywords);
  const hasKeywordMatch = includeKeywords.some((keyword) =>
    searchableText.includes(keyword),
  );
  const hasIncludeRules = includeKeywords.length > 0;

  if (!(hasCommodityMatch || (hasIncludeRules && hasKeywordMatch))) return false;

  const hasExcludedKeyword = normalizeKeywords(preference.excludeKeywords).some(
    (keyword) => searchableText.includes(keyword),
  );
  if (hasExcludedKeyword) return false;

  const budget =
    solicitation.estimatedBudget == null
      ? null
      : Number(solicitation.estimatedBudget);
  if (preference.minBudget != null && (budget == null || budget < Number(preference.minBudget))) {
    return false;
  }
  if (preference.maxBudget != null && (budget == null || budget > Number(preference.maxBudget))) {
    return false;
  }

  return true;
}
