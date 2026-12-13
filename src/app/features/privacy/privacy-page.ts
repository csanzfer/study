import { Component, inject } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { RouterLink } from '@angular/router';
import { StudyModeService } from '../../core/services/study-mode.service';

interface PrivacyPillar {
  icon: string;
  title: string;
  description: string;
  accentClass: string;
}

@Component({
  selector: 'app-privacy-page',
  imports: [RouterLink, MatButtonModule, MatIconModule],
  template: `
    <section class="space-y-6">
      <header
        class="rounded-3xl border border-slate-200 bg-white p-6 shadow-xs dark:border-slate-800 dark:bg-slate-900 sm:p-8"
      >
        <div class="flex flex-wrap items-center justify-between gap-4">
          <div class="space-y-2">
            <span
              class="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300"
            >
              <mat-icon class="!h-3.5 !w-3.5 !text-[14px]">verified_user</mat-icon>
              Privacidad 100 % Local-First
            </span>
            <h1 class="text-2xl font-bold tracking-tight text-slate-900 dark:text-white sm:text-3xl">
              Privacidad y uso seguro para estudiantes y familias
            </h1>
            <p class="max-w-3xl text-sm leading-relaxed text-slate-600 dark:text-slate-400">
              CrisIsStudent está diseñada para que tus apuntes, esquemas, tarjetas y tests pertenezcan únicamente a tu
              dispositivo. No necesitas crear ninguna cuenta para estudiar y no recopilamos datos personales.
            </p>
          </div>

          <a mat-stroked-button routerLink="/dashboard" class="!rounded-xl">
            <mat-icon>arrow_back</mat-icon>
            Volver al inicio
          </a>
        </div>
      </header>

      <div class="grid grid-cols-1 gap-4 md:grid-cols-2">
        @for (pillar of pillars; track pillar.title) {
          <article
            class="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900"
          >
            <div class="flex items-start gap-3.5">
              <div
                class="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl"
                [class]="pillar.accentClass"
              >
                <mat-icon>{{ pillar.icon }}</mat-icon>
              </div>
              <div class="space-y-1.5">
                <h2 class="text-base font-bold text-slate-900 dark:text-white">
                  {{ pillar.title }}
                </h2>
                <p class="text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                  {{ pillar.description }}
                </p>
              </div>
            </div>
          </article>
        }
      </div>

      <article
        class="rounded-2xl border border-cyan-200 bg-cyan-50/60 p-6 dark:border-cyan-900/60 dark:bg-cyan-950/30"
      >
        <div class="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div class="space-y-1.5">
            <div class="flex items-center gap-2 text-sm font-bold text-cyan-900 dark:text-cyan-200">
              <mat-icon class="!h-5 !w-5 !text-[20px]">school</mat-icon>
              <span>Modo Escolar y uso por menores</span>
            </div>
            <p class="text-sm leading-relaxed text-cyan-800 dark:text-cyan-300">
              Si esta aplicación la utiliza un menor en casa o en el colegio, puedes activar el
              <strong>Modo Escolar</strong> para simplificar el vocabulario y las opciones de test. Esta preferencia
              también se guarda únicamente en este dispositivo.
            </p>
          </div>

          <button
            mat-flat-button
            type="button"
            (click)="studyMode.toggle()"
            class="shrink-0 !rounded-xl"
            [class.!bg-emerald-600]="studyMode.isSchoolMode()"
            [class.!bg-cyan-600]="!studyMode.isSchoolMode()"
            [class.!text-white]="true"
          >
            <mat-icon>school</mat-icon>
            {{ studyMode.isSchoolMode() ? 'Modo Escolar activo' : 'Activar Modo Escolar' }}
          </button>
        </div>
      </article>

      <article
        class="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs dark:border-slate-800 dark:bg-slate-900"
      >
        <h2 class="text-base font-bold text-slate-900 dark:text-white">
          Consejos importantes para ordenadores compartidos (casa o colegio)
        </h2>
        <ul class="mt-3 list-disc space-y-2 pl-5 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
          <li>
            <strong>Perfiles separados:</strong> Como los datos se guardan en el navegador (IndexedDB), si varias
            personas usan el mismo ordenador conviene utilizar perfiles de navegador distintos para que cada estudiante
            tenga su propio espacio.
          </li>
          <li>
            <strong>Copias de seguridad (.json):</strong> Puedes exportar en cualquier momento un archivo
            <code>.json</code> desde el botón <strong>Backup</strong> de la barra superior y guardarlo en una carpeta o
            pendrive para no perder tus apuntes si se borra el navegador.
          </li>
          <li>
            <strong>Sincronización en la nube opcional:</strong> La aplicación funciona al 100 % sin nube. Solo si un
            adulto o tutor decide iniciar sesión en una instancia con sincronización configurada se enviarán copias
            cifradas en tránsito a esa base de datos.
          </li>
        </ul>
      </article>
    </section>
  `,
})
export class PrivacyPage {
  protected readonly studyMode = inject(StudyModeService);

  protected readonly pillars: PrivacyPillar[] = [
    {
      icon: 'devices',
      title: 'Tus datos no salen de tu dispositivo',
      description:
        'Asignaturas, apuntes, mapas mentales, preguntas de test, flashcards y preferencias (tema y Modo Escolar) se almacenan localmente en IndexedDB y localStorage de tu navegador.',
      accentClass: 'bg-cyan-50 text-cyan-600 dark:bg-cyan-950/60 dark:text-cyan-400',
    },
    {
      icon: 'block',
      title: 'Sin anuncios, sin rastreadores ni fuentes externas',
      description:
        'No incluimos publicidad, cookies de seguimiento, analítica de terceros ni llamadas a servidores externos de tipografías. Las fuentes y los iconos están empaquetados dentro de la propia aplicación.',
      accentClass: 'bg-emerald-50 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-400',
    },
    {
      icon: 'save',
      title: 'Control total con backups portables',
      description:
        'Puedes exportar e importar todo tu espacio de estudio en un archivo .json sin depender de ningún servicio externo, y borrar tus datos limpiando el almacenamiento del navegador.',
      accentClass: 'bg-indigo-50 text-indigo-600 dark:bg-indigo-950/60 dark:text-indigo-400',
    },
    {
      icon: 'offline_pin',
      title: 'Funciona sin conexión a internet',
      description:
        'Una vez cargada o instalada como aplicación (PWA), puedes estudiar, crear esquemas, hacer tests y repasar flashcards completamente offline.',
      accentClass: 'bg-amber-50 text-amber-600 dark:bg-amber-950/60 dark:text-amber-400',
    },
  ];
}
