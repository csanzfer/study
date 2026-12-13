import { TestBed } from '@angular/core/testing';
import { STUDY_MODE_STORAGE_KEY, StudyModeService } from './study-mode.service';

describe('StudyModeService', () => {
  beforeEach(() => {
    localStorage.removeItem(STUDY_MODE_STORAGE_KEY);
    document.documentElement.classList.remove('school-mode');
    TestBed.resetTestingModule();
  });

  afterEach(() => {
    localStorage.removeItem(STUDY_MODE_STORAGE_KEY);
    document.documentElement.classList.remove('school-mode');
  });

  it('defaults to standard mode when localStorage is empty', () => {
    const service = TestBed.inject(StudyModeService);
    TestBed.flushEffects();

    expect(service.mode()).toBe('standard');
    expect(service.isSchoolMode()).toBe(false);
    expect(service.labels().subjectsSection).toBe('Asignaturas / Bloques');
    expect(document.documentElement.classList.contains('school-mode')).toBe(false);
  });

  it('restores school mode from localStorage on initialization', () => {
    localStorage.setItem(STUDY_MODE_STORAGE_KEY, 'school');

    const service = TestBed.inject(StudyModeService);
    TestBed.flushEffects();

    expect(service.mode()).toBe('school');
    expect(service.isSchoolMode()).toBe(true);
    expect(service.labels().subjectsSection).toBe('Mis Asignaturas');
    expect(service.labels().navTests).toBe('Ejercicios y Tests');
    expect(service.labels().timerName).toBe('Reloj de estudio');
    expect(service.labels().flashcardsName).toBe('Tarjetas de repaso');
    expect(document.documentElement.classList.contains('school-mode')).toBe(true);
  });

  it('toggles mode and persists the change to localStorage', () => {
    const service = TestBed.inject(StudyModeService);
    TestBed.flushEffects();

    service.toggle();
    TestBed.flushEffects();

    expect(service.mode()).toBe('school');
    expect(localStorage.getItem(STUDY_MODE_STORAGE_KEY)).toBe('school');
    expect(document.documentElement.classList.contains('school-mode')).toBe(true);

    service.toggle();
    TestBed.flushEffects();

    expect(service.mode()).toBe('standard');
    expect(localStorage.getItem(STUDY_MODE_STORAGE_KEY)).toBe('standard');
    expect(document.documentElement.classList.contains('school-mode')).toBe(false);
  });
});
