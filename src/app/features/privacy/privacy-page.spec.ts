import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { STUDY_MODE_STORAGE_KEY, StudyModeService } from '../../core/services/study-mode.service';
import { PrivacyPage } from './privacy-page';

describe('PrivacyPage', () => {
  beforeEach(async () => {
    localStorage.removeItem(STUDY_MODE_STORAGE_KEY);
    await TestBed.configureTestingModule({
      imports: [PrivacyPage],
      providers: [provideRouter([])],
    }).compileComponents();
  });

  afterEach(() => {
    localStorage.removeItem(STUDY_MODE_STORAGE_KEY);
  });

  it('renders local-first privacy guarantees for families and students', () => {
    const fixture = TestBed.createComponent(PrivacyPage);
    fixture.detectChanges();

    const text = fixture.nativeElement.textContent as string;
    expect(text).toContain('Privacidad y uso seguro para estudiantes y familias');
    expect(text).toContain('Tus datos no salen de tu dispositivo');
    expect(text).toContain('Sin anuncios, sin rastreadores ni fuentes externas');
  });

  it('allows toggling School Mode directly from the privacy page', () => {
    const fixture = TestBed.createComponent(PrivacyPage);
    const studyMode = TestBed.inject(StudyModeService);
    fixture.detectChanges();

    expect(studyMode.isSchoolMode()).toBe(false);
    const toggleBtn = fixture.nativeElement.querySelector('button') as HTMLButtonElement;
    toggleBtn.click();
    fixture.detectChanges();

    expect(studyMode.isSchoolMode()).toBe(true);
    expect(toggleBtn.textContent).toContain('Modo Escolar activo');
  });
});
