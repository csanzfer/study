import { Component, computed, effect, inject, linkedSignal, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { map } from 'rxjs';
import { CaseStudy, ExamMode, StudyBlockId } from '../../../core/models/study.models';
import { StudyModeService } from '../../../core/services/study-mode.service';
import { StudyStoreService } from '../../../core/services/study-store.service';
import { CaseStudiesPanel } from '../case-studies-panel/case-studies-panel';
import { QuestionBank } from '../question-bank/question-bank';
import { TestRunnerService } from '../services/test-runner.service';
import { TestAnalytics } from '../test-analytics/test-analytics';
import { TestLauncher } from '../test-launcher/test-launcher';
import { TopicPerformance } from '../utils/test-analytics.util';

export type TestsTab = 'launcher' | 'bank' | 'cases' | 'analytics';

const VALID_TABS = new Set<TestsTab>(['launcher', 'bank', 'cases', 'analytics']);
const VALID_MODES = new Set<ExamMode>(['practice', 'simulation', 'mistakes', 'case_study']);

interface TestsTabMeta {
  id: TestsTab;
  label: string;
  icon: string;
}

@Component({
  selector: 'app-tests-page',
  imports: [
    RouterLink,
    MatButtonModule,
    MatIconModule,
    TestLauncher,
    QuestionBank,
    CaseStudiesPanel,
    TestAnalytics,
  ],
  templateUrl: './tests-page.html',
})
export class TestsPage {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  protected readonly store = inject(StudyStoreService);
  protected readonly runner = inject(TestRunnerService);
  protected readonly studyMode = inject(StudyModeService);

  protected readonly tabs = computed<TestsTabMeta[]>(() => {
    const labels = this.studyMode.labels();
    const showCases = !this.studyMode.isSchoolMode() || this.store.caseStudies().length > 0;
    const allTabs: TestsTabMeta[] = [
      { id: 'launcher', label: labels.testsTabLauncher, icon: 'play_circle' },
      { id: 'bank', label: labels.testsTabBank, icon: 'library_books' },
      { id: 'cases', label: labels.testsTabCases, icon: 'article' },
      { id: 'analytics', label: labels.testsTabAnalytics, icon: 'insights' },
    ];
    return showCases ? allTabs : allTabs.filter((tab) => tab.id !== 'cases');
  });

  private readonly queryParams = toSignal(
    this.route.queryParamMap.pipe(
      map((params) => ({
        tab: params.get('tab'),
        mode: params.get('mode'),
        blockId: params.get('blockId'),
        topicId: params.get('topicId'),
      })),
    ),
    { initialValue: { tab: null, mode: null, blockId: null, topicId: null } },
  );

  protected readonly activeTab = linkedSignal<TestsTab[], TestsTab>({
    source: () => this.tabs().map((t) => t.id),
    computation: (visibleIds, previous) => {
      const current = previous?.value ?? 'launcher';
      return visibleIds.includes(current) ? current : 'launcher';
    },
  });
  protected readonly launcherMode = signal<ExamMode | null>(null);
  protected readonly launcherBlockId = signal<StudyBlockId | null>(null);
  protected readonly launcherTopicId = signal<string | null>(null);

  constructor() {
    effect(() => {
      const q = this.queryParams();
      if (
        q.tab &&
        VALID_TABS.has(q.tab as TestsTab) &&
        this.tabs().some((tab) => tab.id === q.tab)
      ) {
        this.activeTab.set(q.tab as TestsTab);
      }
      if (q.mode && VALID_MODES.has(q.mode as ExamMode)) {
        this.launcherMode.set(q.mode as ExamMode);
      }
      if (q.blockId && this.store.getBlockById(q.blockId)) {
        this.launcherBlockId.set(q.blockId);
      }
      if (q.topicId) {
        this.launcherTopicId.set(q.topicId);
      }
    });
  }

  protected selectTab(tab: TestsTab): void {
    this.activeTab.set(tab);
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { tab, mode: null, blockId: null, topicId: null },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  protected onLaunchCaseStudy(cs: CaseStudy): void {
    const questions = this.store.getQuestionsForCaseStudy(cs.id);
    if (questions.length === 0) return;

    this.runner.startSession(questions, {
      title: `Supuesto: ${cs.title}`,
      mode: 'case_study',
      penaltyRatio: this.studyMode.isSchoolMode() ? 0 : 1 / 3,
      immediateFeedback: false,
      timeLimitSec: null,
      caseStudy: cs,
    });
    void this.router.navigate(['/tests/session']);
  }

  protected onPracticeWeakTopic(topicPerf: TopicPerformance): void {
    this.launcherMode.set('practice');
    this.launcherBlockId.set(topicPerf.blockId);
    this.launcherTopicId.set(topicPerf.topicId);
    this.selectTab('launcher');
  }

  protected onLaunchMistakesFromAnalytics(): void {
    this.launcherMode.set('mistakes');
    this.launcherBlockId.set(null);
    this.launcherTopicId.set(null);
    this.selectTab('launcher');
  }
}
