import { Injectable, signal } from '@angular/core';
import {
  SummaryLength,
  SummaryStyle,
  extractTopicSections,
  tiptapJsonToExtractiveSummary,
} from '../../../shared/utils/tiptap-summary.util';

export type SummaryEnginePreference = 'auto' | 'chrome-ai' | 'extractive';
export type SummaryEngineUsed = 'chrome-ai' | 'extractive';
export type ChromeAiAvailability = 'available' | 'downloadable' | 'downloading' | 'unavailable';

export interface SummaryProgress {
  stage: 'checking' | 'downloading' | 'summarizing';
  percent?: number;
  message: string;
}

export interface GenerateSummaryRequest {
  title: string;
  contentJson: unknown;
  plainText: string;
  length: SummaryLength;
  style: SummaryStyle;
  engine: SummaryEnginePreference;
  onProgress?: (progress: SummaryProgress) => void;
}

export interface GenerateSummaryResult {
  markdown: string;
  engineUsed: SummaryEngineUsed;
  fallbackReason?: string;
}

interface ChromeSummarizerMonitor {
  addEventListener(
    type: 'downloadprogress',
    listener: (event: { loaded?: number; total?: number }) => void,
  ): void;
}

interface ChromeSummarizerCreateOptions {
  type?: 'key-points' | 'tldr' | 'teaser' | 'headline';
  format?: 'markdown' | 'plain-text';
  length?: 'short' | 'medium' | 'long';
  sharedContext?: string;
  expectedInputLanguages?: string[];
  outputLanguage?: string;
  monitor?: (monitor: ChromeSummarizerMonitor) => void;
}

interface ChromeSummarizerInstance {
  summarize(input: string, options?: { context?: string }): Promise<string>;
  destroy?: () => void;
}

interface ChromeSummarizerConstructor {
  availability(options?: ChromeSummarizerCreateOptions): Promise<string>;
  create(options?: ChromeSummarizerCreateOptions): Promise<ChromeSummarizerInstance>;
}

const MAX_CHUNK_CHARS = 7500;

@Injectable({ providedIn: 'root' })
export class TopicSummaryService {
  readonly chromeAiAvailability = signal<ChromeAiAvailability>('unavailable');
  readonly availabilityChecked = signal(false);

  async checkChromeAiAvailability(): Promise<ChromeAiAvailability> {
    const api = this.getChromeSummarizerApi();
    if (!api) {
      this.chromeAiAvailability.set('unavailable');
      this.availabilityChecked.set(true);
      return 'unavailable';
    }

    try {
      let rawStatus: string;
      try {
        rawStatus = await api.availability({
          type: 'key-points',
          format: 'markdown',
          length: 'medium',
          outputLanguage: 'es',
        });
      } catch {
        rawStatus = await api.availability({
          type: 'key-points',
          format: 'markdown',
          length: 'medium',
        });
      }

      const normalized = this.normalizeAvailability(rawStatus);
      this.chromeAiAvailability.set(normalized);
      this.availabilityChecked.set(true);
      return normalized;
    } catch {
      this.chromeAiAvailability.set('unavailable');
      this.availabilityChecked.set(true);
      return 'unavailable';
    }
  }

  async generateSummary(request: GenerateSummaryRequest): Promise<GenerateSummaryResult> {
    const hasPlainText = request.plainText.trim().length > 0;
    const sections = extractTopicSections(request.contentJson, request.plainText, request.title);
    if (sections.length === 0 && !hasPlainText) {
      return {
        markdown: '',
        engineUsed: 'extractive',
      };
    }

    if (request.engine === 'extractive') {
      return this.runExtractive(request);
    }

    request.onProgress?.({
      stage: 'checking',
      message: 'Comprobando disponibilidad de IA local de Chrome…',
    });

    const availability = await this.checkChromeAiAvailability();
    if (availability === 'unavailable') {
      return this.runExtractive(
        request,
        'La IA integrada de Chrome no está disponible en este navegador; se usó el motor extractivo local.',
      );
    }

    try {
      const markdown = await this.runChromeAi(request, sections);
      if (markdown.trim().length > 0) {
        this.chromeAiAvailability.set('available');
        return {
          markdown: markdown.trim(),
          engineUsed: 'chrome-ai',
        };
      }
      return this.runExtractive(
        request,
        'La IA local devolvió un resultado vacío; se usó el motor extractivo local.',
      );
    } catch {
      return this.runExtractive(
        request,
        'No se pudo completar el resumen con la IA de Chrome; se usó el motor extractivo local.',
      );
    }
  }

  private runExtractive(
    request: GenerateSummaryRequest,
    fallbackReason?: string,
  ): GenerateSummaryResult {
    const extractive = tiptapJsonToExtractiveSummary(request.contentJson, request.plainText, {
      length: request.length,
      style: request.style,
      title: request.title,
    });

    return {
      markdown: extractive.markdown,
      engineUsed: 'extractive',
      fallbackReason,
    };
  }

  private async runChromeAi(
    request: GenerateSummaryRequest,
    sections: { heading: string; level: number; text: string }[],
  ): Promise<string> {
    const api = this.getChromeSummarizerApi();
    if (!api) {
      throw new Error('Chrome Summarizer API unavailable');
    }

    const baseOptions: ChromeSummarizerCreateOptions = {
      type: request.style === 'tldr' ? 'tldr' : 'key-points',
      format: 'markdown',
      length: request.length,
      sharedContext: `Apuntes de estudio del tema "${request.title}". Responde siempre en español de forma clara y concisa para repasar.`,
      monitor: (monitor) => {
        monitor.addEventListener('downloadprogress', (event) => {
          const loaded = typeof event.loaded === 'number' ? event.loaded : 0;
          const total = typeof event.total === 'number' && event.total > 0 ? event.total : 1;
          const ratio = loaded > 1 && total > 1 ? loaded / total : loaded;
          const percent = Math.min(100, Math.max(0, Math.round(ratio * 100)));
          this.chromeAiAvailability.set('downloading');
          request.onProgress?.({
            stage: 'downloading',
            percent,
            message: `Descargando modelo local de Chrome (${percent}%)…`,
          });
        });
      },
    };

    let summarizer: ChromeSummarizerInstance;
    try {
      summarizer = await api.create({
        ...baseOptions,
        expectedInputLanguages: ['es'],
        outputLanguage: 'es',
      });
    } catch {
      summarizer = await api.create(baseOptions);
    }

    try {
      const fullText = sections
        .map((s) => (s.heading ? `${s.heading}\n${s.text}` : s.text))
        .join('\n\n')
        .trim();

      if (fullText.length <= MAX_CHUNK_CHARS) {
        request.onProgress?.({
          stage: 'summarizing',
          message: 'Generando resumen con IA local de Chrome…',
        });
        return await summarizer.summarize(fullText, {
          context: `Tema: ${request.title}`,
        });
      }

      // Chunk long topics by section so we stay within Gemini Nano's context window
      const chunks = this.buildChunks(sections);
      const renderedParts: string[] = [];

      for (let i = 0; i < chunks.length; i++) {
        const chunk = chunks[i];
        const percent = Math.round(((i + 1) / chunks.length) * 100);
        request.onProgress?.({
          stage: 'summarizing',
          percent,
          message: `Resumiendo bloque ${i + 1} de ${chunks.length} con IA local…`,
        });

        const partSummary = (
          await summarizer.summarize(chunk.text, {
            context: chunk.heading
              ? `Tema: ${request.title}. Sección: ${chunk.heading}`
              : `Tema: ${request.title}`,
          })
        ).trim();

        if (partSummary) {
          if (chunk.heading) {
            renderedParts.push(`### ${chunk.heading}\n\n${partSummary}`);
          } else {
            renderedParts.push(partSummary);
          }
        }
      }

      return renderedParts.join('\n\n');
    } finally {
      summarizer.destroy?.();
    }
  }

  private buildChunks(
    sections: { heading: string; level: number; text: string }[],
  ): { heading: string; text: string }[] {
    const chunks: { heading: string; text: string }[] = [];

    for (const section of sections) {
      if (section.text.length <= MAX_CHUNK_CHARS) {
        // Try to merge small consecutive unheaded or tiny chunks? Keep headings intact for clarity
        chunks.push({ heading: section.heading, text: section.text });
        continue;
      }

      // Split an oversized single section by paragraphs, breaking any oversized paragraph too
      const rawParagraphs = section.text.split(/\n+/).filter((p) => p.trim().length > 0);
      const paragraphs = rawParagraphs.flatMap((paragraph) =>
        paragraph.length > MAX_CHUNK_CHARS
          ? this.splitOversizedText(paragraph, MAX_CHUNK_CHARS)
          : [paragraph],
      );
      let buffer = '';
      let partIndex = 0;

      for (const paragraph of paragraphs) {
        if (buffer.length + paragraph.length + 1 > MAX_CHUNK_CHARS && buffer.length > 0) {
          partIndex += 1;
          chunks.push({
            heading: section.heading
              ? partIndex === 1
                ? section.heading
                : `${section.heading} (cont.)`
              : '',
            text: buffer.trim(),
          });
          buffer = paragraph;
        } else {
          buffer = buffer ? `${buffer}\n${paragraph}` : paragraph;
        }
      }

      if (buffer.trim()) {
        partIndex += 1;
        chunks.push({
          heading: section.heading
            ? partIndex === 1
              ? section.heading
              : `${section.heading} (cont.)`
            : '',
          text: buffer.trim(),
        });
      }
    }

    return chunks;
  }

  private splitOversizedText(text: string, maxChars: number): string[] {
    const sentences = text.split(/(?<=[.!?])\s+/).filter((s) => s.trim().length > 0);
    const pieces: string[] = [];
    let current = '';

    const pushHardSlices = (segment: string): void => {
      let remaining = segment.trim();
      while (remaining.length > maxChars) {
        let cut = remaining.lastIndexOf(' ', maxChars);
        if (cut < Math.floor(maxChars * 0.5)) {
          cut = maxChars;
        }
        pieces.push(remaining.slice(0, cut).trim());
        remaining = remaining.slice(cut).trim();
      }
      if (remaining) {
        pieces.push(remaining);
      }
    };

    for (const sentence of sentences) {
      if (sentence.length > maxChars) {
        if (current) {
          pieces.push(current);
          current = '';
        }
        pushHardSlices(sentence);
        continue;
      }

      if (current.length + sentence.length + 1 > maxChars && current.length > 0) {
        pieces.push(current);
        current = sentence;
      } else {
        current = current ? `${current} ${sentence}` : sentence;
      }
    }

    if (current) {
      pieces.push(current);
    }

    return pieces;
  }

  private getChromeSummarizerApi(): ChromeSummarizerConstructor | null {
    const scope = globalThis as unknown as {
      Summarizer?: ChromeSummarizerConstructor;
      ai?: { summarizer?: ChromeSummarizerConstructor };
    };
    const api = scope.Summarizer ?? scope.ai?.summarizer;
    if (api && typeof api.availability === 'function' && typeof api.create === 'function') {
      return api;
    }
    return null;
  }

  private normalizeAvailability(raw: string): ChromeAiAvailability {
    switch (raw) {
      case 'available':
      case 'readily':
        return 'available';
      case 'downloadable':
      case 'after-download':
        return 'downloadable';
      case 'downloading':
        return 'downloading';
      default:
        return 'unavailable';
    }
  }
}
