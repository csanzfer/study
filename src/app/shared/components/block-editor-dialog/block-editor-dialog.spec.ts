import { TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_BLOCK_COLOR,
  DEFAULT_SCHOOL_BLOCK_COLOR,
  StudyBlock,
} from '../../../core/models/study.models';
import { STUDY_MODE_STORAGE_KEY } from '../../../core/services/study-mode.service';
import {
  BlockEditorDialog,
  BlockEditorDialogData,
  suggestBlockCode,
} from './block-editor-dialog';

describe('suggestBlockCode', () => {
  it('should generate clean short codes from single-word and multi-word titles', () => {
    expect(suggestBlockCode('Redes')).toBe('REDE');
    expect(suggestBlockCode('Historia Contemporánea')).toBe('HC');
    expect(suggestBlockCode('Organización del Estado')).toBe('OE');
    expect(suggestBlockCode('AWS Cloud Practitioner')).toBe('ACP');
    expect(suggestBlockCode('   ')).toBe('');
  });
});

describe('BlockEditorDialog (StudyMode defaults)', () => {
  beforeEach(() => {
    localStorage.removeItem(STUDY_MODE_STORAGE_KEY);
    TestBed.resetTestingModule();
  });

  afterEach(() => {
    localStorage.removeItem(STUDY_MODE_STORAGE_KEY);
  });

  function createDialog(data: BlockEditorDialogData = {}) {
    TestBed.configureTestingModule({
      imports: [BlockEditorDialog],
      providers: [
        { provide: MatDialogRef, useValue: { close: vi.fn() } },
        { provide: MAT_DIALOG_DATA, useValue: data },
      ],
    });
    const fixture = TestBed.createComponent(BlockEditorDialog);
    fixture.detectChanges();
    return fixture.componentInstance as unknown as {
      color: () => string;
      dialogTitle: () => string;
    };
  }

  it('uses DEFAULT_BLOCK_COLOR and standard title in standard mode', () => {
    const dialog = createDialog();
    expect(dialog.color()).toBe(DEFAULT_BLOCK_COLOR);
    expect(dialog.dialogTitle()).toBe('Nueva asignatura / bloque');
  });

  it('uses DEFAULT_SCHOOL_BLOCK_COLOR and school title when creating a subject in School Mode', () => {
    localStorage.setItem(STUDY_MODE_STORAGE_KEY, 'school');
    const dialog = createDialog();
    expect(dialog.color()).toBe(DEFAULT_SCHOOL_BLOCK_COLOR);
    expect(dialog.dialogTitle()).toBe('Nueva asignatura');
  });

  it('preserves existing block color when editing in School Mode', () => {
    localStorage.setItem(STUDY_MODE_STORAGE_KEY, 'school');
    const existing: StudyBlock = {
      id: 'b-1',
      code: 'MAT',
      title: 'Matemáticas',
      shortTitle: 'Mates',
      description: '',
      color: '#2563eb',
      icon: 'calculate',
      order: 1,
    };
    const dialog = createDialog({ block: existing });
    expect(dialog.color()).toBe('#2563eb');
    expect(dialog.dialogTitle()).toBe('Editar asignatura');
  });
});
