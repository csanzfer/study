export type SummaryLength = 'short' | 'medium' | 'long';
export type SummaryStyle = 'key-points' | 'tldr';

export interface ExtractiveSummaryOptions {
  length?: SummaryLength;
  style?: SummaryStyle;
  title?: string;
}

export interface ExtractiveSummaryResult {
  markdown: string;
  sectionCount: number;
  selectedItemCount: number;
  hasContent: boolean;
}

export interface TopicSectionChunk {
  heading: string;
  level: number;
  text: string;
}

interface TipTapMark {
  type?: string;
}

interface TipTapNode {
  type?: string;
  text?: string;
  attrs?: Record<string, unknown>;
  marks?: TipTapMark[];
  content?: TipTapNode[];
}

interface SummaryCandidate {
  text: string;
  order: number;
  isExamCallout: boolean;
  isListItem: boolean;
  isFirstInParagraph: boolean;
  hasBold: boolean;
  score: number;
}

interface InternalSection {
  heading: string;
  level: number;
  candidates: SummaryCandidate[];
  rawChunks: string[];
}

const STOPWORDS = new Set([
  'a', 'al', 'algo', 'algunas', 'algunos', 'ante', 'antes', 'asi', 'así', 'aun', 'aún',
  'bajo', 'bien', 'cada', 'casi', 'como', 'cómo', 'con', 'contra', 'cual', 'cuál',
  'cuando', 'cuándo', 'de', 'del', 'desde', 'donde', 'dónde', 'dos', 'el', 'él', 'ella',
  'ellas', 'ellos', 'en', 'entre', 'era', 'eran', 'es', 'esa', 'esas', 'ese', 'eso',
  'esos', 'esta', 'está', 'están', 'estas', 'este', 'esto', 'estos', 'fue', 'fueron',
  'ha', 'han', 'hasta', 'hay', 'la', 'las', 'le', 'les', 'lo', 'los', 'mas', 'más',
  'me', 'mi', 'mis', 'mucho', 'muy', 'nada', 'ni', 'no', 'nos', 'nosotros', 'nuestra',
  'nuestro', 'o', 'otra', 'otras', 'otro', 'otros', 'para', 'pero', 'poco', 'por',
  'porque', 'puede', 'pueden', 'que', 'qué', 'quien', 'quién', 'se', 'sea', 'según',
  'segun', 'ser', 'si', 'sí', 'sido', 'siempre', 'sin', 'sobre', 'solo', 'sólo', 'son',
  'su', 'sus', 'tal', 'también', 'tambien', 'tan', 'tanto', 'te', 'tener', 'tiene',
  'tienen', 'toda', 'todas', 'todo', 'todos', 'tras', 'tu', 'tus', 'un', 'una', 'unas',
  'uno', 'unos', 'usted', 'ustedes', 'va', 'van', 'ya', 'y',
  // Common English stopwords for mixed technical notes
  'the', 'and', 'for', 'with', 'that', 'this', 'from', 'are', 'was', 'were', 'have',
  'has', 'not', 'but', 'you', 'your', 'can', 'will', 'all', 'into', 'its',
]);

const DEFINITION_PATTERN =
  /\b(es un|es una|son los|son las|se define como|consiste en|significa|corresponde a|permite|establece que|regula)\b/i;

const KEY_DATA_PATTERN =
  /\b(art\.?|artículo|articulo|ley|real decreto|plazo|días|dias|meses|años|anos|horas|%\b|\d{4}|\d+\/\d+)\b/i;

const ABBREVIATION_PLACEHOLDER = '__DOT__';
const ABBREVIATIONS_REGEX = /\b(art|arts|núm|num|pág|pag|págs|pags|p\.ej|ej|etc|cap|sec|ap|disp|rd|lo|ce|vol|vs)\./gi;

const MAX_CANDIDATE_CHARS = 320;

const LIMITS_BY_LENGTH: Record<
  SummaryLength,
  { perSection: number; totalFlat: number; totalMax: number }
> = {
  short: { perSection: 2, totalFlat: 4, totalMax: 8 },
  medium: { perSection: 4, totalFlat: 8, totalMax: 18 },
  long: { perSection: 6, totalFlat: 14, totalMax: 30 },
};

/**
 * Extracts logical sections from a topic's TipTap JSON (or plainText fallback).
 * Reused by both the extractive summarizer and the Chrome Built-in AI chunker.
 */
export function extractTopicSections(
  contentJson: unknown,
  plainText = '',
  fallbackTitle = '',
): TopicSectionChunk[] {
  const sections = buildInternalSections(contentJson, plainText, fallbackTitle);
  return sections
    .map((sec) => ({
      heading: sec.heading,
      level: sec.level,
      text: sec.rawChunks.join('\n').trim(),
    }))
    .filter((sec) => sec.text.length > 0);
}

/**
 * Generates an offline, deterministic extractive summary in Markdown from TipTap JSON / plainText.
 */
export function tiptapJsonToExtractiveSummary(
  contentJson: unknown,
  plainText = '',
  options: ExtractiveSummaryOptions = {},
): ExtractiveSummaryResult {
  const length: SummaryLength = options.length ?? 'medium';
  const style: SummaryStyle = options.style ?? 'key-points';
  const sections = buildInternalSections(contentJson, plainText, options.title ?? '');

  const allCandidates = sections.flatMap((section) => section.candidates);
  if (allCandidates.length === 0) {
    return {
      markdown: '',
      sectionCount: 0,
      selectedItemCount: 0,
      hasContent: false,
    };
  }

  // Build document term frequencies across all candidates
  const termFreq = new Map<string, number>();
  for (const candidate of allCandidates) {
    for (const token of tokenize(candidate.text)) {
      termFreq.set(token, (termFreq.get(token) ?? 0) + 1);
    }
  }
  const maxFreq = Math.max(1, ...termFreq.values());

  // Score every candidate
  for (const candidate of allCandidates) {
    candidate.score = scoreCandidate(candidate, termFreq, maxFreq);
  }

  const limits = LIMITS_BY_LENGTH[length];
  const hasMultipleSections =
    sections.filter((s) => s.candidates.length > 0).length > 1 ||
    (sections.length === 1 && sections[0].heading.trim().length > 0);

  const selectedPerSection: { heading: string; items: SummaryCandidate[] }[] = [];
  let totalSelected = 0;

  const nonEmptySections = sections.filter((s) => s.candidates.length > 0);
  const perSectionBudget = hasMultipleSections
    ? Math.max(1, Math.min(limits.perSection, Math.ceil(limits.totalMax / nonEmptySections.length)))
    : limits.totalFlat;

  const seenNormalized = new Set<string>();

  for (const section of nonEmptySections) {
    if (totalSelected >= limits.totalMax) {
      break;
    }

    const ranked = [...section.candidates].sort((a, b) => b.score - a.score || a.order - b.order);
    const chosen: SummaryCandidate[] = [];

    for (const candidate of ranked) {
      if (chosen.length >= perSectionBudget || totalSelected + chosen.length >= limits.totalMax) {
        break;
      }
      const norm = normalizeForDedup(candidate.text);
      if (!norm || seenNormalized.has(norm)) {
        continue;
      }
      seenNormalized.add(norm);
      chosen.push(candidate);
    }

    // Restore reading order inside each section
    chosen.sort((a, b) => a.order - b.order);

    if (chosen.length > 0) {
      selectedPerSection.push({ heading: section.heading, items: chosen });
      totalSelected += chosen.length;
    }
  }

  if (totalSelected === 0) {
    return {
      markdown: '',
      sectionCount: 0,
      selectedItemCount: 0,
      hasContent: false,
    };
  }

  const markdown = renderMarkdown(selectedPerSection, style, hasMultipleSections);
  return {
    markdown,
    sectionCount: selectedPerSection.length,
    selectedItemCount: totalSelected,
    hasContent: true,
  };
}

function buildInternalSections(
  contentJson: unknown,
  plainText: string,
  fallbackTitle: string,
): InternalSection[] {
  const sections: InternalSection[] = [];
  let orderCounter = 0;

  const ensureCurrentSection = (): InternalSection => {
    if (sections.length === 0) {
      sections.push({
        heading: '',
        level: 2,
        candidates: [],
        rawChunks: [],
      });
    }
    return sections[sections.length - 1];
  };

  const root =
    contentJson && typeof contentJson === 'object' ? (contentJson as TipTapNode) : null;
  const topNodes = root && Array.isArray(root.content) ? root.content : [];

  if (topNodes.length > 0) {
    for (const node of topNodes) {
      if (!node || typeof node !== 'object') {
        continue;
      }

      if (node.type === 'heading') {
        const headingText = extractPlainText(node).trim();
        if (!headingText) {
          continue;
        }
        const rawLevel = Number(node.attrs?.['level'] ?? 2);
        const level = Number.isFinite(rawLevel) ? Math.min(Math.max(rawLevel, 1), 6) : 2;

        // Avoid creating an empty top-level section that duplicates the topic title
        if (
          sections.length === 0 &&
          level === 1 &&
          fallbackTitle &&
          headingText.toLowerCase() === fallbackTitle.trim().toLowerCase()
        ) {
          continue;
        }

        sections.push({
          heading: headingText,
          level,
          candidates: [],
          rawChunks: [],
        });
        continue;
      }

      const current = ensureCurrentSection();

      if (node.type === 'examCallout') {
        const text = extractPlainText(node).trim();
        if (text) {
          current.rawChunks.push(`Ojo examen: ${text}`);
          current.candidates.push({
            text: truncateCandidate(text),
            order: orderCounter++,
            isExamCallout: true,
            isListItem: false,
            isFirstInParagraph: true,
            hasBold: true,
            score: 0,
          });
        }
        continue;
      }

      if (node.type === 'paragraph' || node.type === 'blockquote') {
        const text = extractPlainText(node).trim();
        if (!text) {
          continue;
        }
        current.rawChunks.push(text);
        const hasBold = nodeContainsBold(node);
        const sentences = splitIntoSentences(text);
        sentences.forEach((sentence, idx) => {
          if (sentence.length >= 15) {
            current.candidates.push({
              text: truncateCandidate(sentence),
              order: orderCounter++,
              isExamCallout: false,
              isListItem: false,
              isFirstInParagraph: idx === 0,
              hasBold,
              score: 0,
            });
          }
        });
        continue;
      }

      if (node.type === 'bulletList' || node.type === 'orderedList' || node.type === 'taskList') {
        const items: { text: string; hasBold: boolean }[] = [];
        collectListItems(node, items);
        for (const item of items) {
          current.rawChunks.push(`- ${item.text}`);
          if (item.text.length >= 10) {
            current.candidates.push({
              text: truncateCandidate(item.text),
              order: orderCounter++,
              isExamCallout: false,
              isListItem: true,
              isFirstInParagraph: false,
              hasBold: item.hasBold,
              score: 0,
            });
          }
        }
        continue;
      }

      if (node.type === 'table') {
        const rows = collectTableRowTexts(node);
        for (const rowText of rows) {
          current.rawChunks.push(rowText);
          if (rowText.length >= 12) {
            current.candidates.push({
              text: truncateCandidate(rowText),
              order: orderCounter++,
              isExamCallout: false,
              isListItem: true,
              isFirstInParagraph: false,
              hasBold: false,
              score: 0,
            });
          }
        }
      }
    }
  }

  // Fallback to plainText when contentJson had no extractable content
  const hasAny = sections.some((s) => s.candidates.length > 0);
  if (!hasAny && plainText.trim()) {
    const fallbackSection: InternalSection = {
      heading: '',
      level: 2,
      candidates: [],
      rawChunks: [],
    };
    const paragraphs = plainText
      .split(/\n+/)
      .map((p) => p.trim())
      .filter((p) => p.length > 0);

    for (const paragraph of paragraphs) {
      fallbackSection.rawChunks.push(paragraph);
      const sentences = splitIntoSentences(paragraph);
      sentences.forEach((sentence, idx) => {
        if (sentence.length >= 12) {
          fallbackSection.candidates.push({
            text: truncateCandidate(sentence),
            order: orderCounter++,
            isExamCallout: false,
            isListItem: false,
            isFirstInParagraph: idx === 0,
            hasBold: false,
            score: 0,
          });
        }
      });
    }
    return [fallbackSection];
  }

  return sections;
}

function scoreCandidate(
  candidate: SummaryCandidate,
  termFreq: Map<string, number>,
  maxFreq: number,
): number {
  let score = 0;

  if (candidate.isExamCallout) {
    score += 6;
  }
  if (candidate.hasBold) {
    score += 2.2;
  }
  if (candidate.isFirstInParagraph) {
    score += 1.4;
  }
  if (candidate.isListItem) {
    score += 0.9;
  }
  if (DEFINITION_PATTERN.test(candidate.text)) {
    score += 2.0;
  }
  if (KEY_DATA_PATTERN.test(candidate.text)) {
    score += 1.6;
  }

  const tokens = tokenize(candidate.text);
  if (tokens.length > 0) {
    let tfSum = 0;
    for (const token of tokens) {
      tfSum += (termFreq.get(token) ?? 0) / maxFreq;
    }
    // Average normalized TF rewards dense domain sentences without over-favoring very long ones
    score += (tfSum / Math.sqrt(tokens.length)) * 2.5;
  }

  // Ideal study bullet/sentence length: 35–220 chars
  if (candidate.text.length >= 35 && candidate.text.length <= 220) {
    score += 0.8;
  } else if (candidate.text.length < 20) {
    score -= 1.0;
  }

  return score;
}

function renderMarkdown(
  sections: { heading: string; items: SummaryCandidate[] }[],
  style: SummaryStyle,
  showHeadings: boolean,
): string {
  const blocks: string[] = [];

  for (const section of sections) {
    const lines: string[] = [];
    if (showHeadings && section.heading.trim()) {
      lines.push(`### ${section.heading.trim()}`);
      lines.push('');
    }

    if (style === 'tldr') {
      const paragraph = section.items
        .map((item) => {
          const clean = item.text.trim();
          const endsWithPunctuation = /[.!?…]$/.test(clean);
          const text = endsWithPunctuation ? clean : `${clean}.`;
          return item.isExamCallout ? `**Clave de examen:** ${text}` : text;
        })
        .join(' ');
      lines.push(paragraph);
    } else {
      for (const item of section.items) {
        const prefix = item.isExamCallout ? '⚠️ **Ojo examen:** ' : '';
        lines.push(`- ${prefix}${item.text.trim()}`);
      }
    }

    blocks.push(lines.join('\n').trim());
  }

  return blocks.filter(Boolean).join('\n\n');
}

function splitIntoSentences(text: string): string[] {
  const protectedText = text.replace(
    ABBREVIATIONS_REGEX,
    (match) => `${match.slice(0, -1)}${ABBREVIATION_PLACEHOLDER}`,
  );
  const rawParts = protectedText.split(/(?<=[.!?])\s+/);
  return rawParts
    .map((part) => part.replaceAll(ABBREVIATION_PLACEHOLDER, '.').replace(/\s+/g, ' ').trim())
    .filter((part) => part.length > 0);
}

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9ñ\s]/g, ' ')
    .split(/\s+/)
    .filter((word) => word.length >= 3 && !STOPWORDS.has(word));
}

function normalizeForDedup(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]/g, '');
}

function truncateCandidate(text: string): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (clean.length <= MAX_CANDIDATE_CHARS) {
    return clean;
  }
  return `${clean.slice(0, MAX_CANDIDATE_CHARS - 1).trimEnd()}…`;
}

function extractPlainText(node: TipTapNode): string {
  if (node.type === 'text') {
    return node.text ?? '';
  }
  if (node.type === 'hardBreak') {
    return ' ';
  }
  if (!Array.isArray(node.content)) {
    return '';
  }
  return node.content
    .map((child) => extractPlainText(child))
    .join('')
    .replace(/\s+/g, ' ');
}

function nodeContainsBold(node: TipTapNode): boolean {
  if (Array.isArray(node.marks) && node.marks.some((mark) => mark.type === 'bold')) {
    return true;
  }
  if (!Array.isArray(node.content)) {
    return false;
  }
  return node.content.some((child) => nodeContainsBold(child));
}

function collectListItems(
  listNode: TipTapNode,
  out: { text: string; hasBold: boolean }[],
): void {
  const items = Array.isArray(listNode.content) ? listNode.content : [];
  for (const item of items) {
    if (!item || (item.type !== 'listItem' && item.type !== 'taskItem')) {
      continue;
    }
    const children = Array.isArray(item.content) ? item.content : [];
    const textParts: string[] = [];
    let hasBold = false;

    for (const child of children) {
      if (
        child.type === 'bulletList' ||
        child.type === 'orderedList' ||
        child.type === 'taskList'
      ) {
        if (textParts.length > 0) {
          out.push({ text: textParts.join(' ').trim(), hasBold });
          textParts.length = 0;
          hasBold = false;
        }
        collectListItems(child, out);
      } else {
        const t = extractPlainText(child).trim();
        if (t) {
          textParts.push(t);
          if (nodeContainsBold(child)) {
            hasBold = true;
          }
        }
      }
    }

    if (textParts.length > 0) {
      out.push({ text: textParts.join(' ').trim(), hasBold });
    }
  }
}

function collectTableRowTexts(tableNode: TipTapNode): string[] {
  const rows = Array.isArray(tableNode.content) ? tableNode.content : [];
  const results: string[] = [];

  for (const row of rows) {
    if (!row || row.type !== 'tableRow') {
      continue;
    }
    const cells = Array.isArray(row.content) ? row.content : [];
    // Skip header-only rows if all cells are tableHeader
    if (cells.length > 0 && cells.every((c) => c.type === 'tableHeader')) {
      continue;
    }
    const cellTexts = cells
      .map((cell) => extractPlainText(cell).trim())
      .filter((t) => t.length > 0);
    if (cellTexts.length >= 2) {
      results.push(`${cellTexts[0]}: ${cellTexts.slice(1).join(' · ')}`);
    } else if (cellTexts.length === 1) {
      results.push(cellTexts[0]);
    }
  }

  return results;
}
