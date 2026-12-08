import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TopicSummaryService } from './topic-summary.service';

describe('TopicSummaryService', () => {
  let service: TopicSummaryService;
  const globalScope = globalThis as unknown as { Summarizer?: unknown };
  let originalSummarizer: unknown;

  const sampleDoc = {
    type: 'doc',
    content: [
      {
        type: 'heading',
        attrs: { level: 2 },
        content: [{ type: 'text', text: 'Principios básicos' }],
      },
      {
        type: 'paragraph',
        content: [
          {
            type: 'text',
            text: 'La arquitectura local-first almacena todos los datos en IndexedDB del navegador.',
          },
        ],
      },
    ],
  };

  beforeEach(() => {
    originalSummarizer = globalScope.Summarizer;
    delete globalScope.Summarizer;
    TestBed.configureTestingModule({});
    service = TestBed.inject(TopicSummaryService);
  });

  afterEach(() => {
    if (originalSummarizer === undefined) {
      delete globalScope.Summarizer;
    } else {
      globalScope.Summarizer = originalSummarizer;
    }
  });

  it('reports unavailable and falls back to extractive when Chrome Summarizer API is missing', async () => {
    const status = await service.checkChromeAiAvailability();
    expect(status).toBe('unavailable');

    const result = await service.generateSummary({
      title: 'Arquitectura',
      contentJson: sampleDoc,
      plainText: 'La arquitectura local-first almacena todos los datos en IndexedDB.',
      length: 'short',
      style: 'key-points',
      engine: 'auto',
    });

    expect(result.engineUsed).toBe('extractive');
    expect(result.fallbackReason).toBeTruthy();
    expect(result.markdown).toContain('IndexedDB');
  });

  it('uses Chrome Built-in AI when available and destroys the session afterwards', async () => {
    const destroySpy = vi.fn();
    const summarizeSpy = vi.fn().mockResolvedValue('- Punto generado por Gemini Nano');
    const createSpy = vi.fn().mockResolvedValue({
      summarize: summarizeSpy,
      destroy: destroySpy,
    });

    globalScope.Summarizer = {
      availability: vi.fn().mockResolvedValue('available'),
      create: createSpy,
    };

    const result = await service.generateSummary({
      title: 'Arquitectura',
      contentJson: sampleDoc,
      plainText: 'La arquitectura local-first almacena todos los datos en IndexedDB.',
      length: 'medium',
      style: 'key-points',
      engine: 'auto',
    });

    expect(result.engineUsed).toBe('chrome-ai');
    expect(result.fallbackReason).toBeUndefined();
    expect(result.markdown).toBe('- Punto generado por Gemini Nano');
    expect(createSpy).toHaveBeenCalledTimes(1);
    expect(summarizeSpy).toHaveBeenCalledTimes(1);
    expect(destroySpy).toHaveBeenCalledTimes(1);
  });

  it('uses extractive directly without invoking Chrome AI when engine is extractive', async () => {
    const availabilitySpy = vi.fn().mockResolvedValue('available');
    globalScope.Summarizer = {
      availability: availabilitySpy,
      create: vi.fn(),
    };

    const result = await service.generateSummary({
      title: 'Arquitectura',
      contentJson: sampleDoc,
      plainText: 'La arquitectura local-first almacena todos los datos en IndexedDB.',
      length: 'short',
      style: 'tldr',
      engine: 'extractive',
    });

    expect(result.engineUsed).toBe('extractive');
    expect(result.fallbackReason).toBeUndefined();
    expect(availabilitySpy).not.toHaveBeenCalled();
  });

  it('falls back to extractive if Chrome Summarizer throws during generation', async () => {
    globalScope.Summarizer = {
      availability: vi.fn().mockResolvedValue('available'),
      create: vi.fn().mockRejectedValue(new Error('Model crash')),
    };

    const result = await service.generateSummary({
      title: 'Arquitectura',
      contentJson: sampleDoc,
      plainText: 'La arquitectura local-first almacena todos los datos en IndexedDB.',
      length: 'medium',
      style: 'key-points',
      engine: 'chrome-ai',
    });

    expect(result.engineUsed).toBe('extractive');
    expect(result.fallbackReason).toBeTruthy();
    expect(result.markdown).toContain('IndexedDB');
  });

  it('chunks long topics across sections when using Chrome AI', async () => {
    const longTextA = 'A'.repeat(5000);
    const longTextB = 'B'.repeat(5000);
    const longDoc = {
      type: 'doc',
      content: [
        { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'Sección 1' }] },
        { type: 'paragraph', content: [{ type: 'text', text: longTextA }] },
        { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'Sección 2' }] },
        { type: 'paragraph', content: [{ type: 'text', text: longTextB }] },
      ],
    };

    const summarizeSpy = vi
      .fn()
      .mockResolvedValueOnce('- Resumen 1')
      .mockResolvedValueOnce('- Resumen 2');

    globalScope.Summarizer = {
      availability: vi.fn().mockResolvedValue('available'),
      create: vi.fn().mockResolvedValue({
        summarize: summarizeSpy,
        destroy: vi.fn(),
      }),
    };

    const result = await service.generateSummary({
      title: 'Tema largo',
      contentJson: longDoc,
      plainText: `${longTextA}\n${longTextB}`,
      length: 'short',
      style: 'key-points',
      engine: 'auto',
    });

    expect(result.engineUsed).toBe('chrome-ai');
    expect(summarizeSpy).toHaveBeenCalledTimes(2);
    expect(result.markdown).toContain('### Sección 1');
    expect(result.markdown).toContain('- Resumen 1');
    expect(result.markdown).toContain('### Sección 2');
    expect(result.markdown).toContain('- Resumen 2');
  });
});
