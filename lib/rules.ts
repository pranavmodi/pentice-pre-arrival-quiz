export const formatRules = (source: string) =>
  source
    .replaceAll('**', '')
    .replace(/^\s*[-*]\s+/gm, '')
    .replace(/\n +/g, ' ')

export const normalize = (s: string) => formatRules(s).replace(/\s+/g, ' ').trim()

export const quotesOption = (quote: string, option: string) =>
  quote.toLowerCase().includes(normalize(option).toLowerCase().replace(/[.!]$/, ''))
