import { describe, expect, it } from 'vitest';
import {
  extractTopicSections,
  tiptapJsonToExtractiveSummary,
} from './tiptap-summary.util';

describe('tiptap-summary.util', () => {
  const sampleDoc = {
    type: 'doc',
    content: [
      {
        type: 'heading',
        attrs: { level: 1 },
        content: [{ type: 'text', text: 'Ley 39/2015 del Procedimiento Administrativo' }],
      },
      {
        type: 'heading',
        attrs: { level: 2 },
        content: [{ type: 'text', text: 'Objeto y ámbito de aplicación' }],
      },
      {
        type: 'paragraph',
        content: [
          {
            type: 'text',
            text: 'La Ley 39/2015 regula los requisitos de validez y eficacia de los actos administrativos. ',
          },
          {
            type: 'text',
            text: 'Se aplica a todo el sector público institucional y a las Administraciones Públicas.',
          },
        ],
      },
      {
        type: 'examCallout',
        content: [
          {
            type: 'paragraph',
            content: [
              {
                type: 'text',
                text: 'El plazo general de resolución es de 3 meses si la norma no fija otro.',
              },
            ],
          },
        ],
      },
      {
        type: 'heading',
        attrs: { level: 2 },
        content: [{ type: 'text', text: 'Recursos administrativos' }],
      },
      {
        type: 'bulletList',
        content: [
          {
            type: 'listItem',
            content: [
              {
                type: 'paragraph',
                content: [
                  { type: 'text', marks: [{ type: 'bold' }], text: 'Recurso de alzada' },
                  { type: 'text', text: ': plazo de 1 mes si el acto es expreso.' },
                ],
              },
            ],
          },
          {
            type: 'listItem',
            content: [
              {
                type: 'paragraph',
                content: [
                  {
                    type: 'text',
                    text: 'Recurso potestativo de reposición ante el mismo órgano que dictó el acto.',
                  },
                ],
              },
            ],
          },
        ],
      },
    ],
  };

  it('extracts sections grouped by headings and ignores duplicate root H1 title', () => {
    const sections = extractTopicSections(
      sampleDoc,
      '',
      'Ley 39/2015 del Procedimiento Administrativo',
    );
    expect(sections.length).toBe(2);
    expect(sections[0].heading).toBe('Objeto y ámbito de aplicación');
    expect(sections[0].text).toContain('plazo general de resolución es de 3 meses');
    expect(sections[1].heading).toBe('Recursos administrativos');
    expect(sections[1].text).toContain('Recurso de alzada');
  });

  it('generates key-points markdown prioritizing examCallout and bold items', () => {
    const result = tiptapJsonToExtractiveSummary(sampleDoc, '', {
      length: 'short',
      style: 'key-points',
      title: 'Ley 39/2015 del Procedimiento Administrativo',
    });

    expect(result.hasContent).toBe(true);
    expect(result.sectionCount).toBe(2);
    expect(result.markdown).toContain('### Objeto y ámbito de aplicación');
    expect(result.markdown).toContain('⚠️ **Ojo examen:**');
    expect(result.markdown).toContain('3 meses');
    expect(result.markdown).toContain('### Recursos administrativos');
    expect(result.markdown).toContain('Recurso de alzada');
  });

  it('generates tldr paragraph style without bullet prefixes', () => {
    const result = tiptapJsonToExtractiveSummary(sampleDoc, '', {
      length: 'medium',
      style: 'tldr',
      title: 'Ley 39/2015 del Procedimiento Administrativo',
    });

    expect(result.hasContent).toBe(true);
    expect(result.markdown).toContain('**Clave de examen:**');
    expect(result.markdown).not.toMatch(/^- /m);
  });

  it('falls back to plainText when contentJson is empty', () => {
    const plain =
      'El modelo OSI define siete capas de comunicación en red. ' +
      'La capa física transmite bits por el medio. ' +
      'La capa de red gestiona el direccionamiento IP y el enrutamiento de paquetes.';

    const result = tiptapJsonToExtractiveSummary(null, plain, {
      length: 'short',
      style: 'key-points',
    });

    expect(result.hasContent).toBe(true);
    expect(result.selectedItemCount).toBeGreaterThan(0);
    expect(result.markdown).toContain('OSI');
  });

  it('returns empty result when topic has no content', () => {
    const result = tiptapJsonToExtractiveSummary({ type: 'doc', content: [] }, '   ');
    expect(result.hasContent).toBe(false);
    expect(result.markdown).toBe('');
    expect(result.selectedItemCount).toBe(0);
  });
});
