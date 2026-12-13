import { DOCUMENT } from '@angular/common';
import { Injectable, computed, effect, inject, signal } from '@angular/core';

export type StudyProfileMode = 'standard' | 'school';

export interface StudyModeLabels {
  subjectsSection: string;
  createSubjectTooltip: string;
  emptySubjects: string;
  createFirstSubject: string;
  navSchemas: string;
  navPlanner: string;
  navTests: string;
  navFlashcards: string;
  plannerBadge: string;
  plannerTitle: string;
  plannerSubtitle: string;
  plannerRoundsUnit: string;
  plannerRustyUnit: string;
  plannerTabKanban: string;
  plannerTabHeatmap: string;
  plannerTabWeekly: string;
  plannerTabPomodoro: string;
  timerName: string;
  timerUnits: string;
  flashcardsName: string;
  flashcardsShort: string;
  flashcardSingular: string;
  flashcardPlural: string;
  testsBadge: string;
  testsTitle: string;
  testsSubtitle: string;
  testsTabLauncher: string;
  testsTabBank: string;
  testsTabCases: string;
  testsTabAnalytics: string;
}

const STANDARD_LABELS: StudyModeLabels = {
  subjectsSection: 'Asignaturas / Bloques',
  createSubjectTooltip: 'Nueva asignatura o bloque',
  emptySubjects: 'Aún no hay asignaturas',
  createFirstSubject: 'Crear primera asignatura',
  navSchemas: 'Esquemas',
  navPlanner: 'Planificador',
  navTests: 'Tests y Simulacros',
  navFlashcards: 'Flashcards y Siglas',
  plannerBadge: 'Fase 2 · Control de avance y tiempo real',
  plannerTitle: 'Planificador y Vueltas',
  plannerSubtitle:
    'Organiza tus vueltas al temario, detecta temas oxidados, planifica la semana y registra tu tiempo real de estudio.',
  plannerRoundsUnit: 'vueltas',
  plannerRustyUnit: 'oxidados',
  plannerTabKanban: 'Kanban de vueltas',
  plannerTabHeatmap: 'Mapa de salud',
  plannerTabWeekly: 'Plan semanal',
  plannerTabPomodoro: 'Pomodoro y métricas',
  timerName: 'Pomodoro',
  timerUnits: 'Pomodoros',
  flashcardsName: 'Flashcards',
  flashcardsShort: 'Flashcards',
  flashcardSingular: 'flashcard',
  flashcardPlural: 'flashcards',
  testsBadge: 'Motor de Tests y Simulacros',
  testsTitle: 'Tests y Simulacros',
  testsSubtitle:
    'Practica por temas, entrena simulacros cronometrados con penalización configurable, resuelve supuestos y analiza tus fallos.',
  testsTabLauncher: 'Lanzar test',
  testsTabBank: 'Banco de preguntas',
  testsTabCases: 'Supuestos prácticos',
  testsTabAnalytics: 'Analítica y evolución',
};

const SCHOOL_LABELS: StudyModeLabels = {
  subjectsSection: 'Mis Asignaturas',
  createSubjectTooltip: 'Añadir nueva asignatura',
  emptySubjects: 'Todavía no tienes asignaturas',
  createFirstSubject: 'Añadir primera asignatura',
  navSchemas: 'Mapas Mentales',
  navPlanner: 'Mi Horario',
  navTests: 'Ejercicios y Tests',
  navFlashcards: 'Tarjetas de Repaso',
  plannerBadge: 'Modo Escolar · Organización y repaso',
  plannerTitle: 'Mi Horario y Repasos',
  plannerSubtitle:
    'Organiza tus repasos, mira qué temas necesitas practicar más, planifica tu semana y usa el temporizador.',
  plannerRoundsUnit: 'repasos',
  plannerRustyUnit: 'para repasar',
  plannerTabKanban: 'Tablero de repasos',
  plannerTabHeatmap: 'Semáforo de temas',
  plannerTabWeekly: 'Horario semanal',
  plannerTabPomodoro: 'Reloj de estudio',
  timerName: 'Reloj de estudio',
  timerUnits: 'Tandas',
  flashcardsName: 'Tarjetas de repaso',
  flashcardsShort: 'Tarjetas',
  flashcardSingular: 'tarjeta',
  flashcardPlural: 'tarjetas',
  testsBadge: 'Práctica de Ejercicios y Tests',
  testsTitle: 'Ejercicios y Tests',
  testsSubtitle:
    'Practica preguntas de tus temas, repasa los fallos y comprueba todo lo que ya te sabes.',
  testsTabLauncher: 'Empezar ejercicios',
  testsTabBank: 'Mis preguntas',
  testsTabCases: 'Casos prácticos',
  testsTabAnalytics: 'Mi progreso',
};

export const STUDY_MODE_STORAGE_KEY = 'crisisstudent:study-mode';

@Injectable({ providedIn: 'root' })
export class StudyModeService {
  private readonly document = inject(DOCUMENT);

  readonly mode = signal<StudyProfileMode>(this.resolveInitialMode());
  readonly isSchoolMode = computed(() => this.mode() === 'school');
  readonly labels = computed<StudyModeLabels>(() =>
    this.isSchoolMode() ? SCHOOL_LABELS : STANDARD_LABELS,
  );

  constructor() {
    effect(() => {
      const current = this.mode();
      this.document.documentElement.classList.toggle('school-mode', current === 'school');

      try {
        localStorage.setItem(STUDY_MODE_STORAGE_KEY, current);
      } catch {
        // Ignore storage errors in restricted environments.
      }
    });
  }

  toggle(): void {
    this.mode.update((current) => (current === 'school' ? 'standard' : 'school'));
  }

  setMode(mode: StudyProfileMode): void {
    this.mode.set(mode);
  }

  private resolveInitialMode(): StudyProfileMode {
    try {
      const saved = localStorage.getItem(STUDY_MODE_STORAGE_KEY);
      if (saved === 'school' || saved === 'standard') {
        return saved;
      }
    } catch {
      // Ignore storage access errors.
    }

    return 'standard';
  }
}
