import { DatePipe } from '@angular/common';
import { Component, DestroyRef, computed, effect, inject, signal, viewChild } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import { MatSnackBar, MatSnackBarModule } from '@angular/material/snack-bar';
import { MatTooltipModule } from '@angular/material/tooltip';
import { ActivatedRoute, CanDeactivateFn, Router, RouterLink } from '@angular/router';
import { marked } from 'marked';
import { firstValueFrom, map } from 'rxjs';
import {
  CreateFlashcardInput,
  CreateQuestionInput,
  TOPIC_STATUS_LABELS,
  TOPIC_STATUS_LIST,
  StudyBlockId,
  TopicStatus,
  UpdateTopicPatch,
} from '../../../core/models/study.models';
import { PomodoroService } from '../../../core/services/pomodoro.service';
import { StudyModeService } from '../../../core/services/study-mode.service';
import { StudyStoreService } from '../../../core/services/study-store.service';
import {
  ConfirmDialog,
  ConfirmDialogData,
} from '../../../shared/components/confirm-dialog/confirm-dialog';
import { OutlineDepth, tiptapJsonToOutlineMarkdown } from '../../../shared/utils/tiptap-outline.util';
import { SummaryLength, SummaryStyle } from '../../../shared/utils/tiptap-summary.util';
import { MarkmapViewer } from '../../schemas/components/markmap-viewer/markmap-viewer';
import { NoteEditor, NoteEditorChange } from '../editor/note-editor';
import {
  NoteImportDialog,
  NoteImportDialogData,
  NoteImportDialogResult,
} from '../import-dialog/note-import-dialog';
import { NoteImportService } from '../services/note-import.service';
import { TopicExportService } from '../services/topic-export.service';
import {
  SummaryEnginePreference,
  SummaryEngineUsed,
  SummaryProgress,
  TopicSummaryService,
} from '../services/topic-summary.service';
import {
  FlashcardEditorDialog,
  FlashcardEditorDialogData,
} from '../../flashcards/flashcard-editor-dialog/flashcard-editor-dialog';
import {
  TopicQuestionGeneratorDialog,
  TopicQuestionGeneratorDialogData,
} from '../../tests/topic-question-generator-dialog/topic-question-generator-dialog';

export type TopicViewMode = 'note' | 'schema' | 'summary' | 'split';
export type SchemaSourceMode = 'auto' | 'custom';
export type SaveState = 'saved' | 'unsaved' | 'saving';

const AUTOSAVE_DEBOUNCE_MS = 800;

@Component({
  selector: 'app-topic-detail',
  imports: [
    DatePipe,
    FormsModule,
    RouterLink,
    MatButtonModule,
    MatDialogModule,
    MatIconModule,
    MatMenuModule,
    MatSnackBarModule,
    MatTooltipModule,
    MarkmapViewer,
    NoteEditor,
  ],
  templateUrl: './topic-detail.html',
})
export class TopicDetail {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly dialog = inject(MatDialog);
  private readonly snackBar = inject(MatSnackBar);
  private readonly destroyRef = inject(DestroyRef);
  private readonly importService = inject(NoteImportService);
  private readonly exportService = inject(TopicExportService);
  private readonly summaryService = inject(TopicSummaryService);
  private readonly noteEditor = viewChild(NoteEditor);
  protected readonly store = inject(StudyStoreService);
  protected readonly studyMode = inject(StudyModeService);
  private readonly pomodoro = inject(PomodoroService);

  protected readonly statusLabels = TOPIC_STATUS_LABELS;
  protected readonly statusList = TOPIC_STATUS_LIST;

  protected readonly viewMode = signal<TopicViewMode>('note');
  protected readonly schemaSource = signal<SchemaSourceMode>('auto');
  protected readonly outlineDepth = signal<OutlineDepth>('full');
  protected readonly titleDraft = signal('');
  protected readonly newTagInput = signal('');
  protected readonly saveState = signal<SaveState>('saved');
  protected readonly liveContentJson = signal<unknown>(null);
  protected readonly livePlainText = signal('');
  protected readonly customOutlineDraft = signal('');
  protected readonly summaryDraft = signal('');
  protected readonly summaryEditMode = signal(false);
  protected readonly summaryLength = signal<SummaryLength>('medium');
  protected readonly summaryStyle = signal<SummaryStyle>('key-points');
  protected readonly summaryEngine = signal<SummaryEnginePreference>('auto');
  private readonly summaryGeneratingTopicId = signal<string | null>(null);
  protected readonly summaryProgress = signal<SummaryProgress | null>(null);
  protected readonly summaryLastEngineUsed = signal<SummaryEngineUsed | null>(null);
  protected readonly summaryFallbackNotice = signal<string | null>(null);
  protected readonly chromeAiAvailability = this.summaryService.chromeAiAvailability;

  private syncedTopicId = '';
  private syncedTitle = '';
  private pendingSaveTimer: ReturnType<typeof setTimeout> | null = null;
  private pendingChange: { topicId: string; patch: UpdateTopicPatch } | null = null;
  private activeSavePromise: Promise<void> | null = null;

  private readonly params = toSignal(
    this.route.paramMap.pipe(
      map((paramMap) => ({
        blockId: paramMap.get('blockId') ?? '',
        topicId: paramMap.get('topicId') ?? '',
      })),
    ),
    { initialValue: { blockId: '', topicId: '' } },
  );

  protected readonly blockId = computed(() => this.params().blockId);
  protected readonly topicId = computed(() => this.params().topicId);

  protected readonly topic = computed(() => this.store.getTopicById(this.topicId()));
  protected readonly block = computed(() =>
    this.store.getBlockById(this.topic()?.blockId ?? this.blockId()),
  );
  protected readonly outline = computed(() =>
    tiptapJsonToOutlineMarkdown(this.liveContentJson(), {
      depth: this.outlineDepth(),
      rootTitle: this.topic()?.title ?? '',
    }),
  );
  protected readonly activeSchemaMarkdown = computed(() =>
    this.schemaSource() === 'custom' ? this.customOutlineDraft() : this.outline().markdown,
  );
  protected readonly summaryGenerating = computed(() => {
    const id = this.topic()?.id;
    return Boolean(id && this.summaryGeneratingTopicId() === id);
  });
  protected readonly summaryPreviewHtml = computed(() => {
    const md = this.summaryDraft().trim();
    if (!md) {
      return '';
    }
    return marked.parse(md, { async: false, gfm: true, breaks: true }) as string;
  });
  protected readonly isSummaryOutdated = computed(() => {
    const current = this.topic();
    if (!current || !this.summaryDraft().trim() || !current.summaryUpdatedAt) {
      return false;
    }
    const updatedMs = Date.parse(current.updatedAt);
    const summaryMs = Date.parse(current.summaryUpdatedAt);
    return Number.isFinite(updatedMs) && Number.isFinite(summaryMs) && updatedMs - summaryMs > 2000;
  });

  constructor() {
    effect(() => {
      const current = this.topic();
      if (current) {
        const isNewTopic = this.syncedTopicId !== current.id;
        if (isNewTopic) {
          if (this.pendingChange && this.pendingChange.topicId !== current.id) {
            void this.flushPendingSave();
          }
          this.syncedTopicId = current.id;
          this.syncedTitle = current.title;
          this.titleDraft.set(current.title);
          this.liveContentJson.set(current.contentJson ?? null);
          this.livePlainText.set(current.plainText ?? '');
          const savedCustom = current.customOutlineMd ?? '';
          this.customOutlineDraft.set(savedCustom);
          this.schemaSource.set(savedCustom.trim().length > 0 ? 'custom' : 'auto');
          this.summaryDraft.set(current.summaryMd ?? '');
          this.summaryEditMode.set(false);
          this.summaryLastEngineUsed.set(null);
          this.summaryFallbackNotice.set(null);
          this.summaryProgress.set(null);
        } else {
          if (current.title !== this.syncedTitle) {
            this.syncedTitle = current.title;
            this.titleDraft.set(current.title);
          }
          if (!this.pendingChange) {
            this.liveContentJson.set(current.contentJson ?? null);
            this.livePlainText.set(current.plainText ?? '');
            this.customOutlineDraft.set(current.customOutlineMd ?? '');
            this.summaryDraft.set(current.summaryMd ?? '');
          }
        }
      } else {
        this.syncedTopicId = '';
        this.syncedTitle = '';
        this.liveContentJson.set(null);
        this.livePlainText.set('');
        this.customOutlineDraft.set('');
        this.summaryDraft.set('');
      }
    });

    this.destroyRef.onDestroy(() => {
      void this.flushPendingSave();
    });
  }

  protected onEditorContentChange(change: NoteEditorChange): void {
    const current = this.topic();
    if (!current) {
      return;
    }

    this.liveContentJson.set(change.contentJson);
    this.livePlainText.set(change.plainText);
    this.queueAutosave(current.id, {
      contentJson: change.contentJson,
      plainText: change.plainText,
    });
  }

  protected onCustomOutlineChange(value: string): void {
    const current = this.topic();
    if (!current) {
      return;
    }

    this.customOutlineDraft.set(value);
    this.queueAutosave(current.id, {
      customOutlineMd: value,
    });
  }

  protected copyAutoOutlineToCustom(): void {
    const generated = this.outline().markdown;
    if (!generated.trim()) {
      this.snackBar.open('El apunte aún no tiene estructura que copiar.', 'Cerrar', { duration: 2200 });
      return;
    }

    this.schemaSource.set('custom');
    this.onCustomOutlineChange(generated);
    this.snackBar.open('Estructura del apunte copiada al esquema propio.', 'Cerrar', {
      duration: 2200,
    });
  }

  protected onCustomOutlineKeydown(event: KeyboardEvent): void {
    if (event.key !== 'Tab') {
      return;
    }

    const textarea = event.target as HTMLTextAreaElement | null;
    if (!textarea) {
      return;
    }

    event.preventDefault();
    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;
    const current = this.customOutlineDraft();
    const updated = `${current.slice(0, start)}  ${current.slice(end)}`;
    this.onCustomOutlineChange(updated);

    requestAnimationFrame(() => {
      textarea.selectionStart = start + 2;
      textarea.selectionEnd = start + 2;
    });
  }

  private queueAutosave(topicId: string, patch: UpdateTopicPatch): void {
    if (this.pendingChange && this.pendingChange.topicId !== topicId) {
      void this.flushPendingSave();
    }

    if (this.pendingChange && this.pendingChange.topicId === topicId) {
      this.pendingChange = {
        topicId,
        patch: { ...this.pendingChange.patch, ...patch },
      };
    } else {
      this.pendingChange = { topicId, patch };
    }

    this.saveState.set('unsaved');

    if (this.pendingSaveTimer !== null) {
      clearTimeout(this.pendingSaveTimer);
    }

    this.pendingSaveTimer = setTimeout(() => {
      this.pendingSaveTimer = null;
      void this.flushPendingSave();
    }, AUTOSAVE_DEBOUNCE_MS);
  }

  async flushPendingSave(): Promise<void> {
    if (this.pendingSaveTimer !== null) {
      clearTimeout(this.pendingSaveTimer);
      this.pendingSaveTimer = null;
    }

    if (!this.pendingChange) {
      if (this.activeSavePromise) {
        await this.activeSavePromise;
      }
      return;
    }

    const { topicId, patch } = this.pendingChange;
    this.pendingChange = null;
    this.saveState.set('saving');

    const saveTask = this.store
      .updateTopic(topicId, patch)
      .then(() => {
        if (!this.pendingChange) {
          this.saveState.set('saved');
        }
      })
      .catch(() => {
        if (!this.pendingChange) {
          this.pendingChange = { topicId, patch };
        } else if (this.pendingChange.topicId === topicId) {
          this.pendingChange = {
            topicId,
            patch: { ...patch, ...this.pendingChange.patch },
          };
        }
        this.saveState.set('unsaved');
        this.snackBar.open(
          'No se pudieron guardar los cambios en IndexedDB. Vuelve a intentarlo.',
          'Cerrar',
          { duration: 3500 },
        );
      });

    this.activeSavePromise = saveTask;
    try {
      await saveTask;
    } finally {
      if (this.activeSavePromise === saveTask) {
        this.activeSavePromise = null;
      }
    }
  }

  protected async saveTitle(): Promise<void> {
    const current = this.topic();
    if (!current) {
      return;
    }

    const trimmed = this.titleDraft().trim();
    if (!trimmed) {
      this.titleDraft.set(current.title);
      return;
    }

    if (trimmed === current.title) {
      return;
    }

    await this.store.updateTopic(current.id, { title: trimmed });
    this.snackBar.open('Título guardado.', 'Cerrar', { duration: 1800 });
  }

  protected async onStatusChange(status: TopicStatus): Promise<void> {
    const current = this.topic();
    if (!current || current.status === status) {
      return;
    }

    const result = await this.store.moveTopicStatus(current.id, status);
    if (result?.roundIncremented) {
      this.snackBar.open(
        `Tema dominado · Vuelta #${result.topic.roundCount} registrada.`,
        'Cerrar',
        { duration: 3000 },
      );
    }
  }

  protected async logExtraRound(): Promise<void> {
    const current = this.topic();
    if (!current) {
      return;
    }

    const updated = await this.store.logTopicReview(current.id, true);
    if (updated) {
      this.snackBar.open(`Vuelta #${updated.roundCount} registrada hoy.`, 'Cerrar', {
        duration: 2400,
      });
    }
  }

  protected startPomodoroForCurrentTopic(): void {
    const current = this.topic();
    if (!current) {
      return;
    }

    const timerName = this.studyMode.labels().timerName;
    let message: string;
    if (this.pomodoro.phase() === 'focus' && this.pomodoro.status() === 'running') {
      if (this.pomodoro.selectedTopicId() === current.id) {
        message = `${timerName} ya está activo para "${current.title}".`;
      } else {
        this.pomodoro.selectTopic(current.id);
        message = `${timerName} vinculado ahora a "${current.title}".`;
      }
    } else {
      if (this.pomodoro.phase() !== 'focus') {
        this.pomodoro.setPhase('focus');
      }
      this.pomodoro.start(current.id);
      message = `${timerName} iniciado para "${current.title}".`;
    }

    this.snackBar.open(message, 'Ver panel', {
      duration: 3000,
    }).onAction().subscribe(() => {
      void this.router.navigate(['/planner'], { queryParams: { tab: 'pomodoro' } });
    });
  }

  protected async addTag(): Promise<void> {
    const current = this.topic();
    const raw = this.newTagInput().trim();
    if (!current || !raw) {
      return;
    }

    const incoming = raw
      .split(',')
      .map((tag) => tag.trim())
      .filter(Boolean);

    if (incoming.length === 0) {
      return;
    }

    const merged = Array.from(new Set([...current.tags, ...incoming]));
    this.newTagInput.set('');
    await this.store.updateTopic(current.id, { tags: merged });
  }

  protected async removeTag(tagToRemove: string): Promise<void> {
    const current = this.topic();
    if (!current) {
      return;
    }

    const nextTags = current.tags.filter((tag) => tag !== tagToRemove);
    await this.store.updateTopic(current.id, { tags: nextTags });
  }

  protected setViewMode(mode: TopicViewMode): void {
    this.viewMode.set(mode);
    if (mode === 'summary' && !this.summaryService.availabilityChecked()) {
      void this.summaryService.checkChromeAiAvailability();
    }
  }

  protected onSummaryDraftChange(value: string): void {
    const current = this.topic();
    if (!current) {
      return;
    }

    this.summaryDraft.set(value);
    this.queueAutosave(current.id, {
      summaryMd: value,
    });
  }

  protected async generateTopicSummary(): Promise<void> {
    const current = this.topic();
    if (!current || this.summaryGenerating()) {
      return;
    }

    const targetTopicId = current.id;
    await this.flushPendingSave();

    this.summaryGeneratingTopicId.set(targetTopicId);
    this.summaryFallbackNotice.set(null);
    this.summaryProgress.set({
      stage: 'checking',
      message: 'Preparando resumen…',
    });

    try {
      const result = await this.summaryService.generateSummary({
        title: current.title,
        contentJson: this.liveContentJson(),
        plainText: this.livePlainText(),
        length: this.summaryLength(),
        style: this.summaryStyle(),
        engine: this.summaryEngine(),
        onProgress: (progress) => {
          if (this.topic()?.id === targetTopicId) {
            this.summaryProgress.set(progress);
          }
        },
      });

      if (!result.markdown.trim()) {
        if (this.topic()?.id === targetTopicId) {
          this.snackBar.open(
            'El apunte aún no tiene contenido suficiente para generar un resumen.',
            'Cerrar',
            { duration: 2800 },
          );
        }
        return;
      }

      await this.store.updateTopic(targetTopicId, {
        summaryMd: result.markdown,
      });

      if (this.topic()?.id === targetTopicId) {
        this.summaryDraft.set(result.markdown);
        this.summaryLastEngineUsed.set(result.engineUsed);
        this.summaryFallbackNotice.set(result.fallbackReason ?? null);
        this.summaryEditMode.set(false);
        this.saveState.set('saved');
      }

      const engineLabel =
        result.engineUsed === 'chrome-ai' ? 'IA local de Chrome' : 'motor extractivo local';
      this.snackBar.open(`Resumen generado con ${engineLabel}.`, 'Cerrar', { duration: 2600 });
    } finally {
      if (this.summaryGeneratingTopicId() === targetTopicId) {
        this.summaryGeneratingTopicId.set(null);
      }
      if (this.topic()?.id === targetTopicId) {
        this.summaryProgress.set(null);
      }
    }
  }

  protected async copySummaryToClipboard(): Promise<void> {
    const text = this.summaryDraft().trim();
    if (!text) {
      return;
    }
    try {
      await navigator.clipboard.writeText(text);
      this.snackBar.open('Resumen copiado al portapapeles.', 'Cerrar', { duration: 2000 });
    } catch {
      this.snackBar.open('No se pudo copiar al portapapeles.', 'Cerrar', { duration: 2400 });
    }
  }

  protected async clearSummary(): Promise<void> {
    const current = this.topic();
    if (!current) {
      return;
    }
    await this.flushPendingSave();
    this.summaryDraft.set('');
    this.summaryLastEngineUsed.set(null);
    this.summaryFallbackNotice.set(null);
    this.summaryEditMode.set(false);
    await this.store.updateTopic(current.id, {
      summaryMd: '',
      summaryUpdatedAt: '',
    });
    this.saveState.set('saved');
    this.snackBar.open('Resumen borrado.', 'Cerrar', { duration: 1800 });
  }

  protected setSchemaSource(source: SchemaSourceMode): void {
    this.schemaSource.set(source);
  }

  protected setOutlineDepth(depth: OutlineDepth): void {
    this.outlineDepth.set(depth);
  }

  protected async openImportDialog(): Promise<void> {
    const current = this.topic();
    if (!current) {
      return;
    }

    await this.flushPendingSave();

    const dialogRef = this.dialog.open<
      NoteImportDialog,
      NoteImportDialogData,
      NoteImportDialogResult
    >(NoteImportDialog, {
      width: '680px',
      maxWidth: '95vw',
      data: {
        mode: 'insert-into-topic',
        topicTitle: current.title,
      },
    });

    const result = await firstValueFrom(dialogRef.afterClosed());
    if (!result || result.mode !== 'insert-into-topic') {
      return;
    }

    const latest = this.topic() ?? current;
    const next =
      result.insertMode === 'append'
        ? this.importService.mergeTipTapDocuments(latest.contentJson, result.item.contentJson)
        : {
          contentJson: result.item.contentJson,
          plainText: result.item.plainText,
        };

    await this.store.updateTopic(latest.id, {
      contentJson: next.contentJson,
      plainText: next.plainText,
    });

    this.liveContentJson.set(next.contentJson);
    this.livePlainText.set(next.plainText);
    this.noteEditor()?.setExternalContent(next.contentJson);
    this.saveState.set('saved');
    this.snackBar.open(
      result.insertMode === 'replace'
        ? 'Contenido del tema reemplazado.'
        : 'Contenido añadido al final del tema.',
      'Cerrar',
      { duration: 2500 },
    );
  }

  protected async openGenerateQuestionsDialog(): Promise<void> {
    const current = this.topic();
    if (!current) {
      return;
    }

    await this.flushPendingSave();

    const ref = this.dialog.open<
      TopicQuestionGeneratorDialog,
      TopicQuestionGeneratorDialogData,
      CreateQuestionInput[]
    >(TopicQuestionGeneratorDialog, {
      width: '860px',
      maxWidth: '96vw',
      data: {
        topicId: current.id,
        blockId: current.blockId,
      },
    });

    const generated = await firstValueFrom(ref.afterClosed());
    if (!generated || generated.length === 0) {
      return;
    }

    await this.store.bulkCreateQuestions(generated);
    this.snackBar.open(
      `${generated.length} preguntas generadas para "${current.title}".`,
      'Cerrar',
      { duration: 3500 },
    );
  }

  protected async openCreateFlashcardDialog(selectedText = ''): Promise<void> {
    const current = this.topic();
    if (!current) {
      return;
    }

    const ref = this.dialog.open<
      FlashcardEditorDialog,
      FlashcardEditorDialogData,
      CreateFlashcardInput
    >(FlashcardEditorDialog, {
      width: '620px',
      maxWidth: '95vw',
      data: {
        blockId: current.blockId,
        topicId: current.id,
        selectedText,
        initialTags: current.tags,
      },
    });

    const input = await firstValueFrom(ref.afterClosed());
    if (!input) {
      return;
    }

    await this.store.createFlashcard(input);
    this.snackBar
      .open(`Flashcard creada y vinculada a "${current.title}".`, 'Repasar', {
        duration: 3200,
      })
      .onAction()
      .subscribe(() => {
        void this.router.navigate(['/flashcards'], {
          queryParams: { tab: 'review', blockId: current.blockId, topicId: current.id },
        });
      });
  }

  protected async deleteTopic(): Promise<void> {
    const current = this.topic();
    if (!current) {
      return;
    }

    const dialogRef = this.dialog.open<ConfirmDialog, ConfirmDialogData, boolean>(ConfirmDialog, {
      data: {
        title: 'Eliminar tema',
        message: `¿Seguro que quieres eliminar "${current.title}"? Se perderán sus apuntes y su esquema local.`,
        confirmLabel: 'Eliminar',
        cancelLabel: 'Cancelar',
        danger: true,
      },
    });

    const confirmed = await firstValueFrom(dialogRef.afterClosed());
    if (!confirmed) {
      return;
    }

    // Cancel any pending autosave for the topic being deleted
    if (this.pendingSaveTimer !== null) {
      clearTimeout(this.pendingSaveTimer);
      this.pendingSaveTimer = null;
    }
    this.pendingChange = null;
    this.saveState.set('saved');

    await this.store.deleteTopic(current.id);
    this.snackBar.open(`Tema "${current.title}" eliminado.`, 'Cerrar', { duration: 2500 });
    await this.router.navigate(['/blocks', this.blockId()]);
  }

  protected async exportTopicMarkdown(): Promise<void> {
    const current = this.topic();
    if (!current) {
      return;
    }

    await this.flushPendingSave();
    const latest = this.topic() ?? current;
    const filename = this.exportService.downloadTopicMarkdown(latest, this.block());
    this.snackBar.open(`Apunte exportado como ${filename}.`, 'Cerrar', { duration: 2800 });
  }

  protected async copyTopicMarkdown(): Promise<void> {
    const current = this.topic();
    if (!current) {
      return;
    }

    await this.flushPendingSave();
    const latest = this.topic() ?? current;
    try {
      const copied = await this.exportService.copyTopicMarkdown(latest, this.block());
      this.snackBar.open(
        copied
          ? 'Apunte copiado en formato Markdown.'
          : 'El portapapeles no está disponible en este navegador.',
        'Cerrar',
        { duration: 2500 },
      );
    } catch {
      this.snackBar.open('No se pudo copiar al portapapeles.', 'Cerrar', { duration: 2500 });
    }
  }

  protected async printTopicPdf(): Promise<void> {
    const current = this.topic();
    if (!current) {
      return;
    }

    await this.flushPendingSave();
    const latest = this.topic() ?? current;
    this.exportService.printTopicPdf(latest, this.block());
  }
}

export const topicDetailCanDeactivateGuard: CanDeactivateFn<TopicDetail> = async (component) => {
  await component.flushPendingSave();
  return true;
};
