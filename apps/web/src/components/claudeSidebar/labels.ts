// Both FR and EN catalogs live here; copy is authored in both languages by design.
/* oxlint-disable t3code/no-untranslated-copy */
import type { UiLanguage } from "../../i18n/localeSwitch";

export interface ClaudeSidebarLabels {
  readonly newThread: string;
  readonly recent: string;
  readonly projects: string;
  readonly discussions: string;
  readonly rename: string;
  readonly pin: string;
  readonly unpin: string;
  readonly open: string;
  readonly save: string;
  readonly cancel: string;
  readonly addProject: string;
  readonly emptyRecent: string;
  readonly emptyProjects: string;
  readonly emptyDiscussions: string;
  readonly language: string;
  readonly dragHint: string;
}

const LABELS: Readonly<Record<UiLanguage, ClaudeSidebarLabels>> = {
  fr: {
    newThread: "Nouveau",
    recent: "Récents",
    projects: "Projets",
    discussions: "Discussions",
    rename: "Renommer",
    pin: "Épingler",
    unpin: "Désépingler",
    open: "Ouvrir",
    save: "Enregistrer",
    cancel: "Annuler",
    addProject: "Ajouter un projet",
    emptyRecent: "Aucun élément récent",
    emptyProjects: "Aucun projet",
    emptyDiscussions: "Aucune discussion",
    language: "Langue",
    dragHint: "Glisser pour réorganiser",
  },
  en: {
    newThread: "New",
    recent: "Recent",
    projects: "Projects",
    discussions: "Discussions",
    rename: "Rename",
    pin: "Pin",
    unpin: "Unpin",
    open: "Open",
    save: "Save",
    cancel: "Cancel",
    addProject: "Add project",
    emptyRecent: "No recent items",
    emptyProjects: "No projects",
    emptyDiscussions: "No discussions",
    language: "Language",
    dragHint: "Drag to reorder",
  },
};

export function claudeSidebarLabels(language: UiLanguage): ClaudeSidebarLabels {
  return LABELS[language];
}
