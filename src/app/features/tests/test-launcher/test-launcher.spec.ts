import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { CaseStudy, ExamMode } from '../../../core/models/study.models';
import { STUDY_MODE_STORAGE_KEY, StudyModeService } from '../../../core/services/study-mode.service';
import { StudyStoreService } from '../../../core/services/study-store.service';
import { TestLauncher } from './test-launcher';

interface TestLauncherInternals {
  modes: () => Array<{ id: ExamMode; title: string }>;
  selectedMode: { (): ExamMode; set: (value: ExamMode) => void };
  penaltyRatio: { (): number; set: (value: number) => void };
}

describe('TestLauncher (School Mode)', () => {
  let caseStudiesSignal: ReturnType<typeof signal<CaseStudy[]>>;

  beforeEach(async () => {
    localStorage.removeItem(STUDY_MODE_STORAGE_KEY);
    caseStudiesSignal = signal<CaseStudy[]>([]);

    const mockStore = {
      blocks: signal([]),
      topics: signal([]),
      questions: signal([]),
      caseStudies: caseStudiesSignal,
      questionCountByBlock: signal<Record<string, number>>({}),
      questionCountByTopic: signal<Record<string, number>>({}),
      totalQuestions: signal(0),
      getTopicById: () => undefined,
      getBlockById: () => undefined,
      getTopicsByBlock: () => [],
      getQuestionsForCaseStudy: () => [],
    };

    await TestBed.configureTestingModule({
      imports: [TestLauncher],
      providers: [
        provideRouter([]),
        { provide: StudyStoreService, useValue: mockStore },
      ],
    }).compileComponents();
  });

  afterEach(() => {
    localStorage.removeItem(STUDY_MODE_STORAGE_KEY);
  });

  it('defaults penaltyRatio to 0 and hides case_study in School Mode when no case studies exist', () => {
    localStorage.setItem(STUDY_MODE_STORAGE_KEY, 'school');
    const fixture = TestBed.createComponent(TestLauncher);
    fixture.detectChanges();

    const instance = fixture.componentInstance as unknown as TestLauncherInternals;
    expect(instance.penaltyRatio()).toBe(0);
    expect(instance.modes().map((m) => m.id)).not.toContain('case_study');
  });

  it('preserves manual penaltyRatio changes when switching test modes and falls back from case_study when entering School Mode', () => {
    const fixture = TestBed.createComponent(TestLauncher);
    const studyMode = TestBed.inject(StudyModeService);
    fixture.detectChanges();

    const instance = fixture.componentInstance as unknown as TestLauncherInternals;
    expect(instance.penaltyRatio()).toBeCloseTo(1 / 3);
    expect(instance.modes().map((m) => m.id)).toContain('case_study');

    instance.selectedMode.set('case_study');
    studyMode.setMode('school');
    fixture.detectChanges();

    expect(instance.penaltyRatio()).toBe(0);
    expect(instance.selectedMode()).toBe('practice');

    // User manually changes penalty and switches mode: choice must be preserved
    instance.penaltyRatio.set(0.25);
    instance.selectedMode.set('simulation');
    fixture.detectChanges();

    expect(instance.penaltyRatio()).toBe(0.25);
  });

  it('keeps case_study visible in School Mode if case studies already exist', () => {
    caseStudiesSignal.set([
      {
        id: 'cs-1',
        title: 'Caso existente',
        blockId: 'b-1',
        statement: 'Enunciado',
        tags: [],
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
    ]);
    localStorage.setItem(STUDY_MODE_STORAGE_KEY, 'school');

    const fixture = TestBed.createComponent(TestLauncher);
    fixture.detectChanges();

    const instance = fixture.componentInstance as unknown as TestLauncherInternals;
    expect(instance.modes().map((m) => m.id)).toContain('case_study');
  });
});
